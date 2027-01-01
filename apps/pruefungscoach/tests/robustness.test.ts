/** Regressionstests für kleine reine Funktionen: Zeit, Zahlen, Mischen, Bewertung. */
import { describe, expect, it } from 'vitest';
import { daysUntil } from '@/lib/domain/modes';
import { parseGermanNumber } from '@/lib/domain/number-input';
import { buildDailyPlan } from '@/lib/domain/planner';
import { gradeFreeTextDeterministic, gradeMatching, gradeNumber, isAnswered } from '@/lib/domain/scoring';
import { seededShuffle, seededShuffleDifferent } from '@/lib/domain/shuffle';
import { berlinDate, isWeekend, parseDbTime } from '@/lib/domain/time';
import type { AnswerCriterion } from '@/lib/domain/types';

describe('Zeit in Deutschland', () => {
  it('nach Mitternacht in Berlin gilt schon der neue Tag', () => {
    expect(berlinDate(new Date('2026-07-14T22:30:00Z'))).toBe('2026-07-15');
    expect(daysUntil('2026-07-15', new Date('2026-07-14T22:30:00Z'))).toBe(0);
  });
  it('zählt Kalendertage auch über die Zeitumstellung', () => {
    expect(daysUntil('2026-10-26', new Date('2026-10-24T20:00:00Z'))).toBe(2);
    expect(daysUntil('2026-10-20', new Date('2026-10-24T20:00:00Z'))).toBe(-4);
  });
  it('erkennt Wochenenden', () => {
    expect(isWeekend('2026-07-18')).toBe(true);
    expect(isWeekend('2026-07-20')).toBe(false);
  });
  it('liest SQLite-Zeiten als UTC', () => {
    expect(parseDbTime('2026-07-14 10:00:00')).toBe(Date.UTC(2026, 6, 14, 10));
    expect(parseDbTime('2026-07-14T10:00:00.000Z')).toBe(Date.UTC(2026, 6, 14, 10));
  });
});

describe('parseGermanNumber', () => {
  it.each([
    ['7,78', 7.78], ['7.78', 7.78], ['1.234,5', 1234.5], ['1.234', 1234], ['1 200', 1200], ['-3', -3], ['0.125', 0.125],
  ])('%s', (input, expected) => expect(parseGermanNumber(input)).toBe(expected));
  it.each(['', '12 m', 'abc', '1,2,3', '--4'])('"%s" ist ungültig', (input) => expect(parseGermanNumber(input)).toBeNull());
});

describe('Mischen', () => {
  const items = ['a', 'b', 'c', 'd'];
  it('ist je Seed stabil und verliert nichts', () => {
    expect(seededShuffle(items, 'x')).toEqual(seededShuffle(items, 'x'));
    expect([...seededShuffle(items, 'x')].sort()).toEqual(items);
  });
  it('zeigt Reihenfolge-Aufgaben nie schon gelöst', () => {
    for (let i = 0; i < 500; i++) expect(seededShuffleDifferent(['a', 'b'], `s${i}`)).toEqual(['b', 'a']);
  });
});

describe('Bewertung', () => {
  const question = { points: 4 };
  it.each([['m²', 'qm'], ['€', 'Euro'], ['Stück', 'Stk.'], ['m', 'lfm']])('Einheit %s = %s', (unit, typed) => {
    expect(gradeNumber(question, { value: 5, unit, tolerance: 0.1 }, 5, typed).correct).toBe(true);
  });
  it('NaN gibt keine Punkte', () => {
    expect(gradeNumber(question, { value: 5, unit: 'm', tolerance: 0.1 }, NaN, 'm').pointsAwarded).toBe(0);
  });
  it('mehrfach gesendete Zuordnungen zählen nur einmal', () => {
    const solution = [{ left: 'A', right: '1' }, { left: 'B', right: '2' }];
    const r = gradeMatching(question, solution, [{ left: 'A', right: '1' }, { left: 'A', right: '1' }]);
    expect(r.pointsAwarded).toBe(2);
  });

  const criterion = (id: string, keywords: string[]): AnswerCriterion => ({
    id, text: id, points: 2, required: true, keywords, synonyms: [], misconceptionCodes: [],
  });
  it('kurze Begriffe zählen nur als ganzes Wort', () => {
    const grade = (a: string) => gradeFreeTextDeterministic(question, [criterion('K1', ['CW'])], a).pointsAwarded;
    expect(grade('Ein CW-Profil')).toBeGreaterThan(0);
    expect(grade('abcwxyz')).toBe(0);
  });
  it('die abgeschriebene Aufgabe gibt keine Punkte', () => {
    const prompt = 'Erkläre, warum die Dampfbremse auf der warmen Seite liegt.';
    const r = gradeFreeTextDeterministic({ points: 2, prompt }, [criterion('K1', ['warmen Seite'])], prompt);
    expect(r.pointsAwarded).toBe(0);
  });
  it('leere Eingaben gelten als nicht beantwortet', () => {
    expect(isAnswered(null)).toBe(false);
    expect(isAnswered({ kind: 'text', text: '  ' })).toBe(false);
    expect(isAnswered({ kind: 'matching', pairs: [{ left: 'A', right: '' }] })).toBe(false);
    expect(isAnswered({ kind: 'number', value: 0, unit: '' })).toBe(true);
  });
});

it('0 Minuten bedeuten einen freien Tag', () => {
  expect(buildDailyPlan([], { mode: 'regulaer', minutes: 0, now: new Date() })).toEqual([]);
});
