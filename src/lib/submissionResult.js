/**
 * Coding answers are stored with status 'pending' and score 0; what the student's code
 * actually did is kept in `passFailStatus`. Everything admin-facing resolves the result
 * here so tables, details, stats and exports always agree - including for old records.
 */

/** Mongo condition matching answers that solved the problem. */
export const SOLVED_FILTER = {
  $or: [{ status: { $in: ['accepted', 'passed'] } }, { passFailStatus: 'passed' }],
};

export function resolveProblemStatus(submission) {
  if (!submission) return 'not_run';
  if (submission.status && submission.status !== 'pending') return submission.status;
  if (submission.passFailStatus === 'passed') return 'accepted';
  if (submission.passFailStatus === 'failed') return 'wrong_answer';
  return 'not_run';
}

export function isSolved(submission) {
  return ['accepted', 'passed'].includes(resolveProblemStatus(submission));
}

export function resolveProblemScore(submission) {
  return isSolved(submission) ? 100 : submission?.score || 0;
}

/** Problems solved and percentage score for one level attempt. */
export function summarizeLevel(levelSubmission) {
  const entries = levelSubmission?.problemSubmissions || [];
  const total = levelSubmission?.totalProblems || entries.length;
  const solved = entries.filter((entry) => isSolved(entry.submission)).length;
  return {
    solvedProblems: solved,
    score: total > 0 ? Math.min(100, Math.round((solved / total) * 100)) : 0,
  };
}
