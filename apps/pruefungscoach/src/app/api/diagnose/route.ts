import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-helpers';
import { diagnosisState } from '@/lib/services/diagnosis';
import { loadQuestion, toPublicQuestion } from '@/lib/services/questions';

/** Liefert den Stand der Diagnose und die noch offenen Fragen (ohne Lösungen). */
export async function GET(): Promise<NextResponse> {
  return withUser(async (user) => {
    const { total, done, completed, openQuestionIds } = diagnosisState(user.id);
    const questions = openQuestionIds
      .map((id) => loadQuestion(id))
      .filter((q) => q !== null)
      .map((q) => toPublicQuestion(q, user.id));
    return { total, done, completed, questions };
  });
}
