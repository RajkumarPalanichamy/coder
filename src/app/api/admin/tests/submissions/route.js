import { NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth';
import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import Test from '@/models/Test';
import StudentTestSubmission from '@/models/StudentTestSubmission';
import { dropOrphanedDocs } from '@/lib/studentDataCleanup';

export async function GET(request) {
  try {
    const authResult = await verifyAuth(request, true);
    if (!authResult.isValid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();
    const submissions = await StudentTestSubmission.find({})
      .populate('student', 'firstName lastName email username')
      .populate('test', 'title')
      .sort({ createdAt: -1 })
      .lean();
    // Leftovers from deleted accounts must never appear in listings or exports.
    return NextResponse.json({ submissions: dropOrphanedDocs(submissions, 'student') });
  } catch (error) {
    console.error('Error fetching all test submissions:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
} 