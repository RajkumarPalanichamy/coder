import { NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import MCQ from '@/models/MCQ';
import { getUserFromRequest, requireAdmin } from '@/lib/auth';

// Also used by the student practice page, so any signed-in user may read the list
export async function GET(req) {
  if (!getUserFromRequest(req)) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  await dbConnect();
  const { searchParams } = new URL(req.url);
  const language = searchParams.get('language');
  const filter = language ? { language } : {};
  const mcqs = await MCQ.find(filter);
  return NextResponse.json(mcqs);
}

export async function POST(req) {
  await dbConnect();
  const user = await getUserFromRequest(req);
  
  try {
    requireAdmin(user);
  } catch (error) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }
  
  const { question, options, correctOption, language, test } = await req.json();
  if (!question || !options || correctOption === undefined || !test) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
  }
  const mcq = await MCQ.create({
    question,
    options,
    correctOption,
    language,
    createdBy: user.userId, // Use userId instead of _id
    test,
  });
  return NextResponse.json(mcq);
} 