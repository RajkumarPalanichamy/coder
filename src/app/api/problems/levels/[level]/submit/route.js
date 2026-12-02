import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Problem from '@/models/Problem';
import { isValidLevel, decodeLevelParam } from '@/lib/levels';
import Submission, { LevelSubmission } from '@/models/Submission';
import { getUserFromRequest } from '@/lib/auth';
import { normalizeSubmissionLanguage, normalizeSubmissionCode } from '@/lib/submissionNormalize';

export async function POST(request, { params }) {
  try {
    await connectDB();
    
    // Get user info from headers (set by middleware)
    let userId = request.headers.get('user-id');
    const userRole = request.headers.get('user-role');
    const userEmail = request.headers.get('user-email');
    
    // If headers are not set by middleware, try to get user from token directly
    if (!userId) {
      const user = getUserFromRequest(request);
      
      if (!user) {
        return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
      }
      
      userId = user.userId;
    }

    const level = decodeLevelParam((await params).level);
    const body = await request.json();
    const { language, category, problemSubmissions, autoSubmitted } = body;

    // Validate level
    if (!isValidLevel(level)) {
      return NextResponse.json(
        { error: 'Invalid level' },
        { status: 400 }
      );
    }

    // Validate required fields
    if (!language || !category || !problemSubmissions || !Array.isArray(problemSubmissions)) {
      return NextResponse.json(
        { error: 'Language, category, and problemSubmissions are required' },
        { status: 400 }
      );
    }

    // Get all problems for this level to validate submissions
    const problemsQuery = {
      programmingLanguage: language,
      category: category,
      difficulty: level,
      isActive: true
    };
    
    const problems = await Problem.find(problemsQuery).select('_id title problemTimeAllowed points');

    if (problems.length === 0) {
      return NextResponse.json(
        { error: 'No problems found for this level' },
        { status: 404 }
      );
    }

    // Calculate total time from individual problem timings (convert minutes to seconds)
    const totalTimeMinutes = problems.reduce((sum, problem) => sum + (problem.problemTimeAllowed || 0), 0);
    const timeAllowedSeconds = totalTimeMinutes * 60;

    // Check if user already has a level submission for this combination
    // 'time_expired' is included so an auto-submit can still finalise the session
    // that the per-question endpoint flagged as expired, instead of orphaning the
    // answers already recorded against it.
    const existingLevelSubmission = await LevelSubmission.findOne({
      user: userId,
      level,
      category,
      programmingLanguage: language,
      status: { $in: ['in_progress', 'time_expired', 'completed', 'submitted'] }
    }).sort({ createdAt: -1 });

    let levelSubmission;

    if (existingLevelSubmission) {
      // Only a finalised attempt blocks a resubmit. A session that is still
      // in_progress may already hold per-question submits made during the test -
      // those get merged below rather than rejected.
      if (['submitted', 'completed'].includes(existingLevelSubmission.status)) {
        return NextResponse.json(
          {
            error: '⚠️ You already have a submission for this level!\n\nPlease check your submissions page to view your results.',
            code: 'ALREADY_SUBMITTED'
          },
          { status: 400 }
        );
      }

      levelSubmission = existingLevelSubmission;
    } else {

      // Create new level submission record
      levelSubmission = new LevelSubmission({
        user: userId,
        level,
        category,
        programmingLanguage: language,
        status: 'in_progress',
        startTime: new Date(),
        timeAllowed: timeAllowedSeconds,
        totalProblems: problems.length,
        problemSubmissions: [] // Start with empty array
      });
    }

    // Process each problem submission
    const submissionResults = [];

    for (let i = 0; i < problemSubmissions.length; i++) {
      const problemSubmission = problemSubmissions[i];
      const { problemId, code, submissionLanguage } = problemSubmission;

      // Validate problem exists in this level
      const problem = problems.find(p => p._id.toString() === problemId);
      if (!problem) {
        continue; // Skip invalid problems
      }

      const order = i + 1;
      const resolvedCode = normalizeSubmissionCode(code);
      const resolvedLanguage = normalizeSubmissionLanguage(submissionLanguage || language);
      const passFailStatus = ['passed', 'failed'].includes(problemSubmission.status)
        ? problemSubmission.status
        : 'not_attempted';

      try {
        // A question submitted individually during the test already has a record -
        // update it in place so the final submit never duplicates or discards it.
        const existingEntry = levelSubmission.problemSubmissions.find(
          ps => ps.problem.toString() === problemId
        );

        let submission = existingEntry
          ? await Submission.findById(existingEntry.submission)
          : null;

        if (submission) {
          submission.code = resolvedCode;
          submission.language = resolvedLanguage;
          submission.passFailStatus = passFailStatus;
          submission.submittedAt = new Date();
          await submission.save();
        } else {
          submission = new Submission({
            user: userId,
            problem: problemId,
            code: resolvedCode,
            language: resolvedLanguage,
            isLevelSubmission: true,
            levelSubmission: levelSubmission._id,
            levelInfo: {
              level,
              category,
              programmingLanguage: language,
              submissionOrder: existingEntry ? existingEntry.order : order
            },
            status: 'pending', // Keep original status for program execution
            // Add pass/fail status from frontend for user tracking
            passFailStatus
          });

          await submission.save();

          if (existingEntry) {
            existingEntry.submission = submission._id;
          } else {
            levelSubmission.problemSubmissions.push({
              problem: problemId,
              submission: submission._id,
              order
            });
          }
        }

        submissionResults.push({
          problemId,
          submissionId: submission._id,
          status: 'submitted',
          order
        });

      } catch (error) {
        console.error(`Error creating submission for problem ${problemId}:`, error);
        submissionResults.push({
          problemId,
          status: 'failed',
          error: error.message,
          order
        });
      }
    }

    // Update level submission with problem submissions
    await levelSubmission.save();

    // Finalise the attempt even if individual records failed to save - the sitting
    // is over either way, and leaving it in_progress would strand the student with
    // no result and no way to resubmit.
    levelSubmission.status = 'submitted';
    levelSubmission.submitTime = new Date();
    levelSubmission.calculateTimeUsed();

    // Re-enable submission summary update for pass/fail calculation
    await levelSubmission.updateSubmissionSummary();

    const failedResults = submissionResults.filter(r => r.status === 'failed');
    if (failedResults.length > 0) {
      console.error(
        `Level submit ${levelSubmission._id}: ${failedResults.length} problem submission(s) failed to save`,
        failedResults
      );
    }

    // Remove final scoring data fetch
    // const finalLevelSubmission = await LevelSubmission.findById(levelSubmission._id)
    //   .populate('problemSubmissions.submission')
    //   .populate('problemSubmissions.problem');

    // const finalTotalScore = finalLevelSubmission?.totalScore || 0;
    // const finalCompletedProblems = finalLevelSubmission?.completedProblems || 0;

    return NextResponse.json({
      success: true,
      levelSubmissionId: levelSubmission._id,
      level,
      language,
      category,
      totalProblems: problems.length,
      submittedProblems: submissionResults.filter(r => r.status === 'submitted').length,
      failedProblems: failedResults.length,
      autoSubmitted: !!autoSubmitted,
      timeAllowed: timeAllowedSeconds,
      // Remove totalPoints reference
      // totalPoints: levelSubmission.totalPoints,
      // Remove scoring fields
      // totalScore: finalTotalScore,
      // completedProblems: finalCompletedProblems,
      submissions: submissionResults,
      message: `Successfully submitted ${submissionResults.filter(r => r.status === 'submitted').length} out of ${problemSubmissions.length} problems for ${level}`
    });

  } catch (error) {
    console.error('Error creating level submission:', error);
    console.error('Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });
    return NextResponse.json(
      { error: 'Internal server error', details: error.message },
      { status: 500 }
    );
  }
}

// GET endpoint to check submission status
export async function GET(request, { params }) {
  try {
    await connectDB();
    
    // Get user info from headers (set by middleware)
    let userId = request.headers.get('user-id');
    
    // If headers are not set by middleware, try to get user from token directly
    if (!userId) {
      const user = getUserFromRequest(request);
      if (!user) {
        return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
      }
      userId = user.userId;
    }

    const level = decodeLevelParam((await params).level);
    const { searchParams } = new URL(request.url);
    const language = searchParams.get('language');
    const category = searchParams.get('category');

    if (!language || !category) {
      return NextResponse.json(
        { error: 'Language and category parameters are required' },
        { status: 400 }
      );
    }

    // Find the level submission
    const levelSubmission = await LevelSubmission.findOne({
      user: userId,
      level,
      category: decodeURIComponent(category),
      programmingLanguage: decodeURIComponent(language)
    })
    .populate({
      path: 'problemSubmissions.problem',
      select: 'title difficulty points'
    })
    .populate({
      path: 'problemSubmissions.submission',
      select: 'status passFailStatus executionTime testCasesPassed totalTestCases errorMessage submittedAt language code'
    })
    .sort({ createdAt: -1 })
    .limit(1);

    if (!levelSubmission) {
      return NextResponse.json({
        exists: false,
        message: 'No submission found for this level'
      });
    }

    // Calculate time used
    levelSubmission.calculateTimeUsed();

    // Update submission summary
    await levelSubmission.updateSubmissionSummary();

    return NextResponse.json({
      exists: true,
      levelSubmission: {
        _id: levelSubmission._id,
        level: levelSubmission.level,
        category: levelSubmission.category,
        programmingLanguage: levelSubmission.programmingLanguage,
        status: levelSubmission.status,
        startTime: levelSubmission.startTime,
        submitTime: levelSubmission.submitTime,
        timeAllowed: levelSubmission.timeAllowed,
        timeUsed: levelSubmission.timeUsed,
        totalProblems: levelSubmission.totalProblems,
        completedProblems: levelSubmission.completedProblems,
        // Remove pass/fail summary counting
        // passFailSummary: levelSubmission.passFailSummary,
        isCompleted: levelSubmission.isCompleted,
        submissionSummary: levelSubmission.submissionSummary,
        problemSubmissions: levelSubmission.problemSubmissions,
        createdAt: levelSubmission.createdAt,
        updatedAt: levelSubmission.updatedAt
      }
    });

  } catch (error) {
    console.error('Error fetching level submission:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}