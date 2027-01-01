import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { createSession, hashPassword, verifyPassword } from '@/lib/auth';
import { jsonError, parseBody } from '@/lib/api-helpers';
import { rateLimit, rateLimitKey } from '@/lib/rate-limit';

const schema = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });

// Dummy-Hash, damit unbekannte E-Mails dieselbe Antwortzeit haben wie falsche
// Passwörter (kein Nutzer-Enumeration über Timing).
const DUMMY_HASH = hashPassword('dummy-timing-equalizer');

export async function POST(req: Request): Promise<NextResponse> {
  if (!rateLimit(req, 'login', 10, 60_000)) return jsonError('Zu viele Anmeldeversuche, bitte kurz warten.', 429);
  const body = await parseBody(req, schema);
  if (body instanceof NextResponse) return body;
  if (!rateLimitKey(`login-konto:${body.email.toLowerCase()}`, 20, 15 * 60_000)) {
    return jsonError('Zu viele Anmeldeversuche für dieses Konto, bitte in 15 Minuten erneut versuchen.', 429);
  }
  const db = getDb();
  const user = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(body.email.toLowerCase()) as
    | { id: number; password_hash: string }
    | undefined;
  const valid = verifyPassword(body.password, user?.password_hash ?? DUMMY_HASH) && Boolean(user);
  if (!user || !valid) {
    return jsonError('E-Mail oder Passwort falsch', 401);
  }
  await createSession(user.id);
  return NextResponse.json({ ok: true });
}
