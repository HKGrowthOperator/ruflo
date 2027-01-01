/**
 * Eingangsdiagnose-Service (§17): stellt den Schnelltest zusammen und
 * markiert das Profil nach Abschluss als diagnostiziert.
 */
import { getDb } from '../db';
import { assembleDiagnosis, type DiagnosisCandidate } from '../domain/diagnosis';
import type { MainArea, QuestionType } from '../domain/types';

function buildDiagnosisSet(userId: number): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT q.id, c.main_area, q.qtype, q.exam_relevance, q.difficulty, q.time_seconds,
              qc.competency_id AS primary_competency
       FROM questions q
       JOIN question_competencies qc ON qc.question_id = q.id AND qc.is_primary = 1
       JOIN competencies c ON c.id = qc.competency_id
       WHERE q.status = 'freigegeben'
         AND q.qtype IN ('single_choice','multiple_choice','matching','number_unit','short_text')
         AND q.id NOT IN (SELECT question_id FROM attempts WHERE user_id = ?)`,
    )
    .all(userId) as {
    id: string; main_area: MainArea; qtype: QuestionType; exam_relevance: number;
    difficulty: number; time_seconds: number; primary_competency: string;
  }[];

  const candidates: DiagnosisCandidate[] = rows.map((r) => ({
    id: r.id,
    mainArea: r.main_area,
    qtype: r.qtype,
    examRelevance: r.exam_relevance,
    difficulty: r.difficulty,
    timeSeconds: r.time_seconds,
    primaryCompetencyId: r.primary_competency,
  }));

  return assembleDiagnosis(candidates, 28).map((c) => c.id);
}

export interface DiagnosisState {
  total: number;
  done: number;
  completed: boolean;
  /** noch offene Fragen in fester Reihenfolge */
  openQuestionIds: string[];
}

/**
 * Die Eingangsdiagnose wird einmal zusammengestellt und bleibt dann fest:
 * Abbrechen oder Neuladen setzt an derselben Stelle fort.
 */
export function diagnosisState(userId: number): DiagnosisState {
  const db = getDb();
  const load = () =>
    db
      .prepare(
        `SELECT d.question_id, d.answered_at FROM diagnosis_items d
         JOIN questions q ON q.id = d.question_id
         WHERE d.user_id = ? AND (d.answered_at IS NOT NULL OR q.status = 'freigegeben')
         ORDER BY d.position`,
      )
      .all(userId) as { question_id: string; answered_at: string | null }[];

  let items = load();
  if (items.length === 0 && !isDiagnosed(userId)) {
    const ins = db.prepare('INSERT OR IGNORE INTO diagnosis_items (user_id, question_id, position) VALUES (?, ?, ?)');
    db.transaction(() => buildDiagnosisSet(userId).forEach((id, i) => ins.run(userId, id, i)))();
    items = load();
  }
  const open = items.filter((i) => !i.answered_at).map((i) => i.question_id);
  const completed = isDiagnosed(userId) || (items.length > 0 && open.length === 0);
  return { total: items.length, done: items.length - open.length, completed, openQuestionIds: completed ? [] : open };
}

/** Gehört die Frage zur laufenden Diagnose und ist sie noch offen? */
export function isOpenDiagnosisQuestion(userId: number, questionId: string): boolean {
  return diagnosisState(userId).openQuestionIds.includes(questionId);
}

/** Hakt eine Diagnosefrage ab; nach der letzten gilt das Profil als diagnostiziert. */
export function completeDiagnosisQuestion(userId: number, questionId: string): void {
  getDb()
    .prepare(`UPDATE diagnosis_items SET answered_at = datetime('now') WHERE user_id = ? AND question_id = ?`)
    .run(userId, questionId);
  if (diagnosisState(userId).completed) markDiagnosed(userId);
}

function markDiagnosed(userId: number): void {
  getDb().prepare(`UPDATE learner_profiles SET diagnosed_at = datetime('now') WHERE user_id = ? AND diagnosed_at IS NULL`).run(userId);
}

export function isDiagnosed(userId: number): boolean {
  const row = getDb().prepare('SELECT diagnosed_at FROM learner_profiles WHERE user_id = ?').get(userId) as
    | { diagnosed_at: string | null }
    | undefined;
  return Boolean(row?.diagnosed_at);
}
