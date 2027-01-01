/**
 * Prüfungsreife & Punkteprognose (Masterbrief §21) — deterministisch.
 */
import { MAIN_AREA_WEIGHTS, type MainArea, type ReadinessStatus } from './types';

/** Bestehensgrenze der IHK-Prüfung in Prozent. */
export const PASS_PERCENT = 50;

export interface AreaState {
  area: MainArea;
  /** erwarteter Punkteanteil 0–1 aus tatsächlich erzielten Punkten (performanceEstimate) */
  performance: number;
  coverage: number; // Anteil getesteter Kompetenzen 0–1
  avgStability: number;
}

export interface ReadinessInput {
  areas: AreaState[];
  /** geprüfte Kernkompetenzen (criticality=1) mit Leistung < 40 % */
  weakCoreCompetencies: number;
  /** noch nie geprüfte Kernkompetenzen — kein Risiko-Beleg, aber auch keine Prüfungsreife */
  untestedCoreCompetencies: number;
  diagnosed: boolean;
  passedSimulations: number;
  lastSimulationWithoutHelp: boolean;
  planlesen: number;
  rechnen: number;
  konstruktionen: number;
  bauphysik: number;
}

export interface ReadinessResult {
  status: ReadinessStatus;
  /** erwarteter Punktebereich in Prozent [low, high] */
  scoreRange: [number, number];
  expectedScore: number;
  coverage: number;
  /** Prognosesicherheit 0–1 (steigt mit Abdeckung und Stabilität) */
  prognosisConfidence: number;
}

/**
 * Erwarteter Punkteanteil aus den bisherigen Ergebnissen. Wenige Belege werden
 * zur Vorannahme (Selbsteinschätzung) gezogen, damit eine einzelne Aufgabe
 * weder 0 % noch 100 % ergibt.
 */
export function performanceEstimate(qualities: number[], prior: number, priorWeight = 2): number {
  const sum = qualities.reduce((s, q) => s + q, 0);
  return (sum + prior * priorWeight) / (qualities.length + priorWeight);
}

/** Selbsteinschätzung 1–5 → vorsichtige Vorannahme 25–45 %. */
export function priorFromSelfAssessment(selfAssessment: number): number {
  return 0.2 + 0.05 * Math.min(5, Math.max(1, selfAssessment));
}

export function computeReadiness(input: ReadinessInput): ReadinessResult {
  let weighted = 0;
  let coverageWeighted = 0;
  let stabilityWeighted = 0;
  let totalWeight = 0;
  for (const a of input.areas) {
    const w = MAIN_AREA_WEIGHTS[a.area];
    totalWeight += w;
    weighted += w * a.performance;
    coverageWeighted += w * a.coverage;
    stabilityWeighted += w * a.avgStability;
  }
  const performance = totalWeight > 0 ? weighted / totalWeight : 0;
  const coverage = totalWeight > 0 ? coverageWeighted / totalWeight : 0;
  const stability = totalWeight > 0 ? stabilityWeighted / totalWeight : 0;

  // Punkteprognose aus erzielten Punkten, ungetestete Bereiche drücken
  // die Untergrenze (Unsicherheit), Stabilität verengt das Band.
  const expected = Math.round(performance * 100);
  const uncertainty = Math.round(25 * (1 - coverage) + 12 * (1 - stability));
  const low = Math.max(0, expected - uncertainty);
  const high = Math.min(100, expected + Math.round(uncertainty * 0.6));
  const prognosisConfidence = Math.round((0.6 * coverage + 0.4 * stability) * 100) / 100;

  let status: ReadinessStatus;
  if (!input.diagnosed) status = 'nicht_diagnostiziert';
  else if (expected < 35 || input.weakCoreCompetencies > 5) status = 'hohes_risiko';
  else if (expected < 50) status = 'grundlagen';
  else if (
    expected >= 60 &&
    input.weakCoreCompetencies === 0 &&
    input.untestedCoreCompetencies === 0 &&
    input.planlesen >= 0.55 &&
    input.rechnen >= 0.65 &&
    input.konstruktionen >= 0.55 &&
    input.bauphysik >= 0.55 &&
    coverage >= 0.8 &&
    input.passedSimulations >= 2 &&
    input.lastSimulationWithoutHelp
  ) {
    status = stability >= 0.6 ? 'stabil_pruefungsreif' : 'pruefungsreif';
  } else if (expected >= 60 && input.weakCoreCompetencies === 0) status = 'wahrscheinlich_bestehensfaehig';
  else status = 'bedingt_bestehensfaehig';

  return { status, scoreRange: [low, high], expectedScore: expected, coverage, prognosisConfidence };
}

export const READINESS_LABELS: Record<ReadinessStatus, string> = {
  nicht_diagnostiziert: 'Noch nicht diagnostiziert',
  hohes_risiko: 'Hohes Risiko',
  grundlagen: 'Grundlagenphase',
  bedingt_bestehensfaehig: 'Bedingt bestehensfähig',
  wahrscheinlich_bestehensfaehig: 'Wahrscheinlich bestehensfähig',
  pruefungsreif: 'Prüfungsreif',
  stabil_pruefungsreif: 'Stabil prüfungsreif',
};
