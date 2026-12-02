import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Problem from '@/models/Problem';
import { compareLevels } from '@/lib/levels';

export async function GET(request) {
  try {
    await connectDB();
    
    const { searchParams } = new URL(request.url);
    const rawLanguage = searchParams.get('language');
    const rawCategory = searchParams.get('category');

    if (!rawLanguage || !rawCategory) {
      return NextResponse.json(
        { error: 'Language and category parameters are required' },
        { status: 400 }
      );
    }

    // Decode URL-encoded parameters to handle special characters
    const language = decodeURIComponent(rawLanguage);
    const category = decodeURIComponent(rawCategory);

    // Get all unique difficulty levels for the specified language and category
    const levels = await Problem.distinct('difficulty', { 
      programmingLanguage: language,
      category: category,
      isActive: true 
    });
    
    // Get problem count for each level
    const levelsWithCounts = await Promise.all(
      levels.map(async (level) => {
        const count = await Problem.countDocuments({ 
          programmingLanguage: language, 
          category: category,
          difficulty: level,
          isActive: true 
        });
        return { level, count };
      })
    );

    // Sort levels: numeric levels (level1, level2, ...) first, then custom levels
    const sortedLevels = levelsWithCounts.sort((a, b) => compareLevels(a.level, b.level));

    return NextResponse.json({ levels: sortedLevels });
  } catch (error) {
    console.error('Error fetching problem levels:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}