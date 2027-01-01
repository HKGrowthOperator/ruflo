/** Abläufe gegen eine echte, frisch befüllte SQLite-Datenbank. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db';
import type { AnswerPayload } from '@/lib/domain/scoring';
import type { Question } from '@/lib/domain/types';
import { submitAttempt } from '@/lib/services/attempts';
import { completeDiagnosisQuestion, diagnosisState, isDiagnosed, isOpenDiagnosisQuestion } from '@/lib/services/diagnosis';
import { extendTodayPlan, getOrCreateTodayPlan, isOpenPlanItem, pickQuestionForItem } from '@/lib/services/plan';
import { displayChoices, loadQuestion, toPublicQuestion } from '@/lib/services/questions';
import { createSimulation, saveSimAnswer, submitSimulation } from '@/lib/services/simulations';
import { readinessFor } from '@/lib/services/stats';
import { handleStripeEvent } from '@/lib/services/stripeEvents';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefungscoach-'));
process.env.DATABASE_PATH = path.join(dir, 'test.db');
delete process.env.ANTHROPIC_API_KEY;

const seed = (env: Record<string, string> = {}, dbPath = process.env.DATABASE_PATH!) =>
  execFileSync('npx', ['tsx', 'scripts/seed.ts'], {
    env: { ...process.env, ADMIN_PASSWORD: '', ...env, DATABASE_PATH: dbPath } as NodeJS.ProcessEnv,
    stdio: 'pipe',
  }).toString();

beforeAll(() => void seed(), 60_000);
afterAll(() => {
  getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
});

let counter = 0;
let user: number;
beforeEach(() => {
  user = newUser();
});

function newUser(): number {
  const db = getDb();
  const id = Number(
    db.prepare(`INSERT INTO users (email, password_hash, display_name) VALUES (?, 'x', 'Test')`).run(`t${++counter}@test.local`).lastInsertRowid,
  );
  db.prepare(
    `INSERT INTO learner_profiles (user_id, lehrjahr, exam_date, minutes_weekday, minutes_weekend, self_assessment, mode, onboarded_at)
     VALUES (?, 3, date('now', '+60 days'), 60, 60, 3, 'aufbau', datetime('now'))`,
  ).run(id);
  return id;
}

/** Vollständig richtige Antwort auf eine Frage. */
function solve(q: Question): AnswerPayload {
  if (q.choices.length) return { kind: 'choice', selected: q.choices.filter((c) => c.correct).map((c) => c.id) };
  if (q.numberAnswer) return { kind: 'number', value: q.numberAnswer.value, unit: q.numberAnswer.unit };
  if (q.orderingSolution?.length) return { kind: 'ordering', order: q.orderingSolution };
  if (q.matchingPairs?.length) return { kind: 'matching', pairs: q.matchingPairs };
  return { kind: 'text', text: q.modelAnswer };
}

async function runDiagnosis(answer: (q: Question) => AnswerPayload) {
  for (const id of diagnosisState(user).openQuestionIds) {
    const q = loadQuestion(id)!;
    await submitAttempt({
      userId: user, questionId: id, context: 'diagnose', answer: answer(q), helpLevel: 0, confidence: 'sicher', timeTakenSeconds: 30,
    });
    completeDiagnosisQuestion(user, id);
  }
}

describe('Diagnose', () => {
  it('bleibt nach Unterbrechung gleich und endet erst mit der letzten Frage', () => {
    const first = diagnosisState(user);
    expect(first.total).toBeGreaterThan(20);
    completeDiagnosisQuestion(user, first.openQuestionIds[0]!);
    const second = diagnosisState(user);
    expect(second.openQuestionIds).toEqual(first.openQuestionIds.slice(1));
    expect(second.total).toBe(first.total);
    expect(isOpenDiagnosisQuestion(user, first.openQuestionIds[0]!)).toBe(false);
    expect(isDiagnosed(user)).toBe(false);
    second.openQuestionIds.forEach((id) => completeDiagnosisQuestion(user, id));
    expect(isDiagnosed(user)).toBe(true);
    expect(diagnosisState(user).completed).toBe(true);
  });

  it('gute und schlechte Ergebnisse führen zu klar verschiedenen Prognosen', async () => {
    await runDiagnosis(solve);
    const good = readinessFor(user).expectedScore;
    user = newUser();
    await runDiagnosis(() => ({ kind: 'text', text: '' }));
    const bad = readinessFor(user).expectedScore;
    expect(good).toBeGreaterThan(bad + 20);
    expect(bad).toBeLessThan(50);
  });
});

describe('Fragen', () => {
  it('Musterlösungen ergeben bei jeder Frage volle Punkte', async () => {
    const ids = (getDb().prepare(`SELECT id FROM questions WHERE status = 'freigegeben'`).all() as { id: string }[]).map((r) => r.id);
    const { gradeAnswer } = await import('@/lib/services/attempts');
    const failing: string[] = [];
    for (const id of ids) {
      const q = loadQuestion(id)!;
      const { outcome } = await gradeAnswer(q, solve(q));
      if (outcome.pointsAwarded < q.points) failing.push(`${id}: ${outcome.pointsAwarded}/${q.points}`);
    }
    expect(ids.length).toBeGreaterThan(250);
    expect(failing).toEqual([]);
  });

  it('gibt keine Lösung heraus und zeigt Antworten im Feedback in gleicher Reihenfolge', async () => {
    const { id } = getDb().prepare(`SELECT id FROM questions WHERE qtype = 'single_choice' LIMIT 1`).get() as { id: string };
    const q = loadQuestion(id)!;
    const pub = toPublicQuestion(q, user);
    expect(JSON.stringify(pub)).not.toMatch(/"correct"|modelAnswer|explanation/);
    const fb = await submitAttempt({
      userId: user, questionId: id, context: 'session', answer: solve(q), helpLevel: 0, confidence: null, timeTakenSeconds: 10,
    });
    expect(fb.choiceExplanations.map((c) => c.id)).toEqual(pub.choices.map((c) => c.id));
    expect(displayChoices(q, user).map((c) => c.id)).toEqual(pub.choices.map((c) => c.id));
  });
});

describe('Lernplan', () => {
  it('fremde Planeinträge lassen sich nicht abhaken', async () => {
    const plan = getOrCreateTodayPlan(user)!;
    const item = plan.items[0]!;
    const pick = pickQuestionForItem(user, item.id)!;
    expect(isOpenPlanItem(user, item.id, pick.questionId)).toBe(true);
    const other = newUser();
    expect(isOpenPlanItem(other, item.id, pick.questionId)).toBe(false);
    await submitAttempt({
      userId: other, questionId: pick.questionId, context: 'session', answer: { kind: 'text', text: '' },
      helpLevel: 0, confidence: null, timeTakenSeconds: 5, planItemId: item.id,
    });
    expect(getOrCreateTodayPlan(user)!.doneCount).toBe(0);
  });

  it('lässt sich nach dem Tagesziel verlängern', () => {
    const plan = getOrCreateTodayPlan(user)!;
    expect(extendTodayPlan(user)).toBe(plan.items.length);
    getDb().prepare(`UPDATE study_plan_items SET status = 'done' WHERE plan_id = ?`).run(plan.planId);
    const added = extendTodayPlan(user);
    expect(added).toBeGreaterThan(0);
    expect(getOrCreateTodayPlan(user)!.items.length).toBe(plan.items.length + added);
  });
});

describe('Simulation', () => {
  const itemsOf = (simId: number) =>
    getDb().prepare('SELECT question_id, answer_json FROM simulation_items WHERE sim_id = ? ORDER BY position').all(simId) as {
      question_id: string; answer_json: string | null;
    }[];

  it('volle Punktzahl bei richtigen Antworten', async () => {
    const simId = createSimulation(user, 'mini');
    for (const it of itemsOf(simId)) saveSimAnswer(user, simId, it.question_id, solve(loadQuestion(it.question_id)!), false);
    const ev = await submitSimulation(user, simId);
    expect(ev.percent).toBe(100);
    expect(ev.repairPlan).toEqual([]);
  });

  it('doppelte Abgabe zählt einmal, leere Aufgaben haben einen eigenen Grund, Reparatur steht vorne im Plan', async () => {
    const simId = createSimulation(user, 'mini');
    const items = itemsOf(simId);
    saveSimAnswer(user, simId, items[0]!.question_id, { kind: 'text', text: ' ' }, true);
    expect(itemsOf(simId)[0]!.answer_json).toBeNull();
    const [a, b] = await Promise.all([submitSimulation(user, simId), submitSimulation(user, simId)]);
    expect(a).toEqual(b);
    const { n } = getDb().prepare('SELECT COUNT(*) AS n FROM attempts WHERE user_id = ?').get(user) as { n: number };
    expect(n).toBe(items.length);
    expect(a.percent).toBe(0);
    expect(a.byErrorCode.map((e) => e.code)).toEqual(['F10']);
    const plan = getOrCreateTodayPlan(user)!;
    expect(plan.items.slice(0, a.repairPlan.length).map((i) => i.competencyId)).toEqual(a.repairPlan.map((r) => r.competencyId));
    expect(() => saveSimAnswer(user, simId, items[0]!.question_id, null, false)).toThrow(/abgegeben/);
  });

  it('nach Ablauf wird nichts mehr gespeichert und die Zeit ist der Grund', async () => {
    const simId = createSimulation(user, 'mini');
    getDb().prepare(`UPDATE simulations SET started_at = datetime('now', '-3 hours') WHERE id = ?`).run(simId);
    expect(() => saveSimAnswer(user, simId, itemsOf(simId)[0]!.question_id, { kind: 'text', text: 'spät' }, false)).toThrow(/abgelaufen/);
    expect((await submitSimulation(user, simId)).byErrorCode.map((e) => e.code)).toEqual(['F15']);
  });

  it('fremde Simulationen bleiben unerreichbar', async () => {
    const simId = createSimulation(user, 'mini');
    await expect(submitSimulation(newUser(), simId)).rejects.toThrow(/nicht gefunden/);
  });
});

describe('Stripe', () => {
  const event = (id: string, type: string, payment_status: string, userId: number) =>
    ({ id, type, data: { object: { id: `cs_${id}`, payment_status, metadata: { userId: String(userId) } } } }) as unknown as Stripe.Event;
  const plan = (id: number) =>
    (getDb().prepare('SELECT plan FROM entitlements WHERE user_id = ?').get(id) as { plan: string } | undefined)?.plan;

  it('schaltet bei sofortiger und bei späterer Zahlung frei, jedes Event nur einmal', () => {
    expect(handleStripeEvent(event('e1', 'checkout.session.completed', 'unpaid', user))).toBe(true);
    expect(plan(user)).not.toBe('paid');
    expect(handleStripeEvent(event('e2', 'checkout.session.async_payment_succeeded', 'paid', user))).toBe(true);
    expect(plan(user)).toBe('paid');
    expect(handleStripeEvent(event('e2', 'checkout.session.async_payment_succeeded', 'paid', user))).toBe(false);
  });

  it('merkt sich ein Event nicht, wenn die Freischaltung scheitert', () => {
    expect(() => handleStripeEvent(event('e3', 'checkout.session.completed', 'paid', 999_999))).toThrow();
    expect(getDb().prepare(`SELECT 1 FROM stripe_events WHERE id = 'e3'`).get()).toBeUndefined();
  });
});

describe('Seed', () => {
  it('überschreibt im Admin bearbeitete Fragen nicht', () => {
    const db = getDb();
    const { id } = db.prepare('SELECT id FROM questions LIMIT 1').get() as { id: string };
    const before = (db.prepare('SELECT prompt FROM questions WHERE id = ?').get(id) as { prompt: string }).prompt;
    db.prepare(`UPDATE questions SET prompt = 'Bearbeitet', admin_edited = 1 WHERE id = ?`).run(id);
    seed();
    expect((db.prepare('SELECT prompt FROM questions WHERE id = ?').get(id) as { prompt: string }).prompt).toBe('Bearbeitet');
    db.prepare('UPDATE questions SET prompt = ?, admin_edited = 0 WHERE id = ?').run(before, id);
  }, 60_000);

  it('legt in Produktion ohne ADMIN_PASSWORD keine bekannten Konten an', async () => {
    const dbPath = path.join(dir, 'prod.db');
    seed({ NODE_ENV: 'production' }, dbPath);
    const { default: Database } = await import('better-sqlite3');
    const prod = new Database(dbPath, { readonly: true });
    expect(prod.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });
    prod.close();
  }, 60_000);
});
