import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseBody, withUser, zAnswerPayload } from '@/lib/api-helpers';
import { ConflictError, PaymentRequiredError } from '@/lib/errors';
import { submitAttempt } from '@/lib/services/attempts';
import { completeDiagnosisQuestion, isOpenDiagnosisQuestion } from '@/lib/services/diagnosis';
import { hasFullAccess } from '@/lib/services/entitlements';
import { isOpenPlanItem } from '@/lib/services/plan';

const schema = z.object({
  questionId: z.string().max(60),
  context: z.enum(['diagnose', 'session', 'review']),
  answer: zAnswerPayload,
  helpLevel: z.number().int().min(0).max(5).default(0),
  confidence: z.enum(['geraten', 'eher_unsicher', 'teilweise_sicher', 'sicher', 'sehr_sicher']).nullable().default(null),
  timeTakenSeconds: z.number().int().min(0).max(7200).default(0),
  planItemId: z.number().int().optional(),
});

export async function POST(req: Request): Promise<NextResponse> {
  const body = await parseBody(req, schema);
  if (body instanceof NextResponse) return body;
  return withUser(async (user) => {
    // Kostenlos ist nur die feste Eingangsdiagnose, jede ihrer Fragen genau einmal.
    // Ohne diese Prüfung ließe sich der ganze Fragenpool samt Lösungen abrufen.
    if (body.context === 'diagnose') {
      if (!isOpenDiagnosisQuestion(user.id, body.questionId)) throw new ConflictError('Diese Aufgabe ist schon beantwortet.');
    } else {
      if (!hasFullAccess(user.id)) throw new PaymentRequiredError();
      if (body.planItemId !== undefined && !isOpenPlanItem(user.id, body.planItemId, body.questionId)) {
        throw new ConflictError('Diese Aufgabe ist schon erledigt.');
      }
    }
    const feedback = await submitAttempt({
      userId: user.id,
      questionId: body.questionId,
      context: body.context,
      answer: body.answer,
      helpLevel: body.helpLevel as 0 | 1 | 2 | 3 | 4 | 5,
      confidence: body.confidence,
      timeTakenSeconds: body.timeTakenSeconds,
      planItemId: body.planItemId,
    });
    if (body.context === 'diagnose') completeDiagnosisQuestion(user.id, body.questionId);
    return feedback;
  });
}
