import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import { getUserFromRequest } from '@/lib/auth';
import Problem from '@/models/Problem';
import Submission from '@/models/Submission';
import StudentTestSubmission from '@/models/StudentTestSubmission';
import { isSolved, resolveProblemScore, resolveProblemStatus } from '@/lib/submissionResult';

// Sum of the student's best score on each distinct problem / test. Best-per-item
// rather than sum-of-all-submissions so retrying a problem cannot inflate the
// score.
function sumOfBestScores(submissions, itemField, getScore) {
  const best = new Map();
  for (const submission of submissions) {
    const key = String(submission[itemField]);
    best.set(key, Math.max(best.get(key) || 0, getScore(submission)));
  }
  return [...best.values()].reduce((sum, score) => sum + score, 0);
}

export async function GET(request) {
  try {
    await connectDB();

    // Fall back to the header the middleware sets when the cookie is not readable.
    const user = getUserFromRequest(request);
    const userId = user?.userId || request.headers.get('user-id');

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 });
    }

    const [totalProblems, submissions, testSubmissions] = await Promise.all([
      Problem.countDocuments({ isActive: true }),
      Submission.find({ user: userId }).select('problem status passFailStatus score').lean(),
      StudentTestSubmission.find({ student: userId }).select('test score').lean()
    ]);
    const totalSubmissions = submissions.length;

    // Answers given inside a level test are stored as 'pending' with the outcome kept
    // separately, so the real result always comes from the shared helpers
    const solved = submissions.filter(isSolved);
    const solvedProblems = new Set(solved.map(sub => String(sub.problem))).size;
    const acceptedSubmissions = solved.length;
    const notRunSubmissions = submissions.filter(sub => resolveProblemStatus(sub) === 'not_run').length;
    const rejectedSubmissions = totalSubmissions - acceptedSubmissions - notRunSubmissions;

    // Calculate average score
    const totalScore = submissions.reduce((sum, sub) => sum + resolveProblemScore(sub), 0);
    const averageScore = totalSubmissions > 0 ? Math.round(totalScore / totalSubmissions) : 0;

    // Cumulative score across problems and tests
    const problemScore = sumOfBestScores(submissions, 'problem', resolveProblemScore);
    const testScore = sumOfBestScores(testSubmissions, 'test', sub => sub.score || 0);
    const cumulativeScore = Math.round(problemScore + testScore);

    return NextResponse.json({
      totalProblems,
      solvedProblems,
      totalSubmissions,
      acceptedSubmissions,
      rejectedSubmissions,
      averageScore,
      cumulativeScore,
      problemScore: Math.round(problemScore),
      testScore: Math.round(testScore)
    });

  } catch (error) {
    console.error('Error fetching user stats:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
