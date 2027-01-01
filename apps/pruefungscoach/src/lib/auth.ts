import { cookies } from 'next/headers';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getDb } from './db';

const SESSION_COOKIE = 'pc_session';
const SESSION_DAYS = 30;

export interface SessionUser {
  id: number;
  email: string;
  displayName: string;
  role: 'learner' | 'admin';
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export async function createSession(userId: number): Promise<void> {
  const db = getDb();
  const id = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  db.prepare('INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(id, userId, expires.toISOString());
  db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(new Date().toISOString());
  const jar = await cookies();
  jar.set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    expires,
    path: '/',
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (id) {
    getDb().prepare('DELETE FROM auth_sessions WHERE id = ?').run(id);
    jar.delete(SESSION_COOKIE);
  }
}

/** Beendet alle anderen Sitzungen des Nutzers (nach Passwortänderung). */
export async function destroyOtherSessions(userId: number): Promise<void> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  getDb().prepare('DELETE FROM auth_sessions WHERE user_id = ? AND id != ?').run(userId, id);
}

export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.display_name AS displayName, u.role
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`,
    )
    .get(id, new Date().toISOString()) as SessionUser | undefined;
  return row ?? null;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return user;
}
