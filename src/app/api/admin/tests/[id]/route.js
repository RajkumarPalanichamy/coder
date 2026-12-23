import { NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import Test from '@/models/Test';
import { getUserFromRequest, requireAdmin, verifyAuth } from '@/lib/auth';
import { resolveCanonicalCollection } from '@/lib/collections';

export async function GET(req, { params }) {
  const authResult = await verifyAuth(req, true);
  if (!authResult.isValid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await dbConnect();
  const { id } = await params;
  const test = await Test.findById(id);
  if (!test) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(test);
}

export async function PUT(req, { params }) {
  await dbConnect();
  const user = await getUserFromRequest(req);
  
  try {
    requireAdmin(user);
  } catch (error) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }
  
  const { id } = await params;
  const { title, description, collection, mcqs, language, category, duration, availableFrom, availableTo } = await req.json();
  // Reuse an existing collection's casing to avoid case-variant duplicates.
  const finalCollection = await resolveCanonicalCollection(Test, collection);
  const test = await Test.findByIdAndUpdate(
    id,
    { title, description, collection: finalCollection, mcqs, language, category, duration, availableFrom, availableTo },
    { new: true }
  );
  if (!test) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(test);
}

export async function DELETE(req, { params }) {
  await dbConnect();
  const user = await getUserFromRequest(req);
  
  try {
    requireAdmin(user);
  } catch (error) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }
  
  const { id } = await params;
  const test = await Test.findByIdAndDelete(id);
  if (!test) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ success: true });
} 