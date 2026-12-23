import { NextResponse } from 'next/server';
import connectDB from '../../../../../lib/mongodb';
import User from '../../../../../models/User';
import Problem from '../../../../../models/Problem';
import Submission, { LevelSubmission } from '../../../../../models/Submission';
import { verifyAuth } from '../../../../../lib/auth';
import { getLevelTimeUsed, getLevelEffectiveStatus } from '../../../../../lib/levelSubmissionTime';
import { summarizeLevel } from '../../../../../lib/submissionResult';
import { getExistingUserIds } from '../../../../../lib/studentDataCleanup';

export async function GET(request) {
  try {
    // Verify admin auth
    const authResult = await verifyAuth(request, true);
    if (!authResult.isValid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();

    // Get query parameters
    const { searchParams } = new URL(request.url);
    // Without an explicit limit every record is returned: the admin table filters and
    // exports in the browser, so a silent cap would drop rows from the Excel file.
    const page = Math.max(parseInt(searchParams.get('page'), 10) || 1, 1);
    const limit = Math.max(parseInt(searchParams.get('limit'), 10) || 0, 0);
    const skip = (page - 1) * limit;

    // Build filter
    const filter = {};
    const userId = searchParams.get('userId');
    const level = searchParams.get('level');
    const category = searchParams.get('category');
    const language = searchParams.get('language');
    const status = searchParams.get('status');

    if (userId) {
      filter.user = userId;
    } else {
      // Restrict to accounts that still exist so leftovers from deleted users
      // stay out of the rows, the totals and the exports alike.
      filter.user = { $in: await getExistingUserIds() };
    }
    if (level) filter.level = level;
    if (category) filter.category = category;
    if (language) filter.programmingLanguage = language;
    if (status) filter.status = status;

    // Get total count
    const total = await LevelSubmission.countDocuments(filter);

    // Get level submissions with populated data
    const levelSubmissions = await LevelSubmission.find(filter)
      .populate({
        path: 'user',
        select: 'username email firstName lastName'
      })
      .populate({
        path: 'problemSubmissions.problem',
        select: 'title difficulty points'
      })
      .populate({
        path: 'problemSubmissions.submission',
        select: 'status passFailStatus score executionTime testCasesPassed totalTestCases'
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const currentTime = new Date();
    const attemptNumbers = await getAttemptNumbers(levelSubmissions);
    const enrichedLevelSubmissions = levelSubmissions.map((ls) => ({
      ...ls,
      ...summarizeLevel(ls),
      attemptNumber: attemptNumbers.get(String(ls._id)) || 1,
      status: getLevelEffectiveStatus(ls, currentTime),
      timeUsed: getLevelTimeUsed(ls, currentTime),
    }));

    // Calculate statistics
    const stats = {
      total,
      inProgress: await LevelSubmission.countDocuments({ ...filter, status: 'in_progress' }),
      completed: await LevelSubmission.countDocuments({ ...filter, status: 'completed' }),
      submitted: await LevelSubmission.countDocuments({ ...filter, status: 'submitted' }),
      timeExpired: await LevelSubmission.countDocuments({ ...filter, status: 'time_expired' })
    };

    return NextResponse.json({
      levelSubmissions: enrichedLevelSubmissions,
      stats,
      pagination: {
        page,
        limit,
        total,
        totalPages: limit ? Math.ceil(total / limit) : 1
      }
    });

  } catch (error) {
    console.error('Admin level submissions fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch level submissions' },
      { status: 500 }
    );
  }
}

// Numbers each student's sittings of the same level: 1 for the first, 2 for the next...
async function getAttemptNumbers(levelSubmissions) {
  const userIds = [...new Set(levelSubmissions.map((ls) => String(ls.user?._id)))];
  const sittings = await LevelSubmission.find({ user: { $in: userIds } })
    .select('user level category programmingLanguage')
    .sort({ createdAt: 1 })
    .lean();

  const counts = new Map();
  const numbers = new Map();
  sittings.forEach((s) => {
    const key = JSON.stringify([s.user, s.programmingLanguage, s.category, s.level]);
    counts.set(key, (counts.get(key) || 0) + 1);
    numbers.set(String(s._id), counts.get(key));
  });
  return numbers;
}

// DELETE endpoint to delete a level submission
export async function DELETE(request) {
  try {
    // Verify admin auth
    const authResult = await verifyAuth(request, true);
    if (!authResult.isValid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const levelSubmissionId = searchParams.get('id');

    if (!levelSubmissionId) {
      return NextResponse.json({ error: 'Submission ID required' }, { status: 400 });
    }

    await connectDB();

    const levelSubmission = await LevelSubmission.findById(levelSubmissionId);
    
    if (!levelSubmission) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
    }

    // The answers belong to this attempt, so they go with it. Answers first: if this
    // fails part-way the attempt is still listed and the delete can be retried.
    await Submission.deleteMany({ levelSubmission: levelSubmission._id });
    await levelSubmission.deleteOne();

    return NextResponse.json({ 
      message: 'Level submission deleted successfully',
      deletedSubmission: levelSubmission 
    });

  } catch (error) {
    console.error('Delete level submission error:', error);
    return NextResponse.json(
      { error: 'Failed to delete level submission' },
      { status: 500 }
    );
  }
}