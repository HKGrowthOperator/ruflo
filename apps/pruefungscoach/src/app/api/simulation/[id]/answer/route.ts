import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseBody, withUser, zAnswerPayload } from '@/lib/api-helpers';
import { saveSimAnswer } from '@/lib/services/simulations';

const schema = z.object({
  questionId: z.string().max(60),
  answer: zAnswerPayload.nullable(),
  flagged: z.boolean().default(false),
});

/** Autosave während der Simulation (§20) — keine Bewertung vor Abgabe. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  if (body instanceof NextResponse) return body;
  return withUser(async (user) => {
    saveSimAnswer(user.id, Number(id), body.questionId, body.answer, body.flagged);
    return { ok: true };
  });
}
