import { NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth';
import connectDB from '@/lib/mongodb';
import StudentTestSubmission from '@/models/StudentTestSubmission';

export async function DELETE(request, { params }) {
  try {
    const authResult = await verifyAuth(request, true);
    if (!authResult.isValid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();
    const { id } = await params;
    const submission = await StudentTestSubmission.findByIdAndDelete(id);
    if (!submission) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
    }
    return NextResponse.json({ message: 'Submission deleted' });
  } catch (error) {
    console.error('Error deleting test submission:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
} 