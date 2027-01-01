'use client';

/**
 * Prüfungsmodus (§20): Timer, Aufgabenübersicht, Markieren, Autosave,
 * keine Hilfen, keine Sofortbewertung, Abgabe am Ende.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import { isAnswered } from '@/lib/domain/scoring';
import { TaskCard, type AnswerPayloadDto, type PublicQuestionDto } from '@/components/TaskCard';

interface SimState {
  simId: number;
  kind: string;
  submitted: boolean;
  timeLimitS: number;
  remainingS: number;
  items: {
    position: number;
    flagged: boolean;
    answered: boolean;
    answer: AnswerPayloadDto | null;
    question: PublicQuestionDto | null;
  }[];
}

export default function SimulationRunnerPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [sim, setSim] = useState<SimState | null>(null);
  const [pos, setPos] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerPayloadDto>>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});

  const answersRef = useRef(answers);
  const flagsRef = useRef(flags);
  const deadlineRef = useRef(0);
  const dirtyRef = useRef(new Set<string>());
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const submittingRef = useRef(false);

  const load = useCallback(() => {
    setLoadError(null);
    api<SimState>(`/api/simulation/${params.id}`)
      .then((s) => {
        if (s.submitted) {
          router.replace(`/simulation/${params.id}/auswertung`);
          return;
        }
        for (const it of s.items) {
          if (!it.question) continue;
          if (it.answer) answersRef.current = { ...answersRef.current, [it.question.id]: it.answer };
          flagsRef.current = { ...flagsRef.current, [it.question.id]: it.flagged };
        }
        setAnswers(answersRef.current);
        setFlags(flagsRef.current);
        deadlineRef.current = Date.now() + s.remainingS * 1000;
        setRemaining(s.remainingS);
        setSim(s);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [params.id, router]);

  useEffect(load, [load]);

  /** Speichert alle geänderten Aufgaben nacheinander, damit keine ältere Antwort eine neuere überholt. */
  const flush = useCallback((): Promise<void> => {
    clearTimeout(timerRef.current);
    const run = queueRef.current.then(async () => {
      for (const questionId of [...dirtyRef.current]) {
        dirtyRef.current.delete(questionId);
        try {
          await api(`/api/simulation/${params.id}/answer`, {
            method: 'POST',
            body: {
              questionId,
              answer: answersRef.current[questionId] ?? null,
              flagged: flagsRef.current[questionId] ?? false,
            },
          });
          setError(null);
        } catch (e) {
          dirtyRef.current.add(questionId);
          throw e;
        }
      }
    });
    queueRef.current = run.catch(() => undefined);
    return run;
  }, [params.id]);

  const scheduleSave = useCallback(
    (questionId: string) => {
      dirtyRef.current.add(questionId);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        flush().catch((e: Error) => setError(`Noch nicht gespeichert: ${e.message}`));
      }, 400);
    },
    [flush],
  );

  // Beim Verlassen der Seite Ausstehendes noch wegschicken
  useEffect(() => () => void flush().catch(() => undefined), [flush]);

  const submitAll = useCallback(
    async (timeUp: boolean) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setConfirming(false);
      setError(null);
      try {
        // Ist die Zeit um, wird auch ohne die letzte Speicherung abgegeben
        await flush().catch((e: Error) => {
          if (!timeUp) throw e;
        });
        await api(`/api/simulation/${params.id}/submit`, { method: 'POST' });
        router.push(`/simulation/${params.id}/auswertung`);
      } catch (e) {
        setError(`Abgabe hat nicht geklappt: ${(e as Error).message}`);
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [flush, params.id, router],
  );

  // Countdown gegen feste Endzeit (läuft auch nach Standby richtig); bei 0 automatische Abgabe
  useEffect(() => {
    if (!sim) return;
    const t = setInterval(() => {
      const left = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) {
        clearInterval(t);
        void submitAll(true);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [sim, submitAll]);

  if (loadError) {
    return (
      <div className="card space-y-2 text-sm">
        <p className="text-red-700">{loadError}</p>
        <button className="btn-secondary" onClick={load}>Noch einmal versuchen</button>
      </div>
    );
  }
  if (!sim) return <p className="text-sm text-ink-500">Simulation wird geladen…</p>;

  const goTo = (p: number) => {
    setPos(Math.max(0, Math.min(sim.items.length - 1, p)));
    setConfirming(false);
  };

  const item = sim.items[pos];
  if (!item?.question) return <p className="text-sm text-red-700">Aufgabe fehlt.</p>;
  const q = item.question;

  const mm = Math.floor(remaining / 60);
  const ss = String(remaining % 60).padStart(2, '0');
  const answeredCount = sim.items.filter((it) => it.question && isAnswered(answers[it.question.id] ?? null)).length;
  const openCount = sim.items.length - answeredCount;

  return (
    <div className="space-y-4">
      <div className="card flex items-center justify-between py-3">
        <span className={`text-lg font-bold tabular-nums ${remaining < 300 ? 'text-red-600' : ''}`}>
          {mm}:{ss}
        </span>
        <span className="text-sm text-ink-600">{answeredCount} / {sim.items.length} beantwortet</span>
        <button className="btn-primary" onClick={() => setConfirming(true)} disabled={submitting}>
          {submitting ? 'Wird bewertet…' : 'Abgeben'}
        </button>
      </div>

      {confirming && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-300 bg-amber-50 py-3 text-sm">
          <span>
            {openCount > 0
              ? `${openCount} ${openCount === 1 ? 'Aufgabe ist' : 'Aufgaben sind'} noch offen. Trotzdem abgeben?`
              : 'Alle Aufgaben sind beantwortet. Jetzt abgeben?'}
          </span>
          <span className="flex gap-2">
            <button className="btn-secondary" onClick={() => setConfirming(false)}>Weiter bearbeiten</button>
            <button className="btn-primary" onClick={() => void submitAll(false)}>Ja, abgeben</button>
          </span>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {/* Aufgabenübersicht */}
      <div className="flex flex-wrap gap-1.5">
        {sim.items.map((it, i) => {
          const qid = it.question?.id;
          const answered = qid ? isAnswered(answers[qid] ?? null) : false;
          const flagged = qid ? flags[qid] : false;
          return (
            <button
              key={i}
              onClick={() => goTo(i)}
              aria-label={`Aufgabe ${i + 1}${answered ? ', beantwortet' : ''}${flagged ? ', markiert' : ''}`}
              aria-current={i === pos}
              className={`h-9 w-9 rounded-lg border text-sm font-semibold ${
                i === pos
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : flagged
                    ? 'border-amber-400 bg-amber-50 text-amber-800'
                    : answered
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-ink-200 bg-white text-ink-600'
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      <TaskCard
        key={q.id}
        question={q}
        allowHelp={false}
        askConfidence={false}
        initialAnswer={answers[q.id] ?? null}
        submitLabel={pos === sim.items.length - 1 ? 'Speichern' : 'Speichern & weiter'}
        onDraftChange={(a) => {
          answersRef.current = { ...answersRef.current, [q.id]: a };
          setAnswers(answersRef.current);
          scheduleSave(q.id);
        }}
        onSubmit={async () => {
          // Prüfungsmodus: keine Sofortbewertung, nur sichern und weiter
          await flush();
          return null;
        }}
        onNext={() => goTo(pos + 1)}
      />

      <div className="flex justify-between">
        <button className="btn-secondary" onClick={() => goTo(pos - 1)} disabled={pos === 0}>
          Zurück
        </button>
        <button
          className="btn-secondary"
          onClick={() => {
            flagsRef.current = { ...flagsRef.current, [q.id]: !flagsRef.current[q.id] };
            setFlags(flagsRef.current);
            scheduleSave(q.id);
          }}
        >
          {flags[q.id] ? 'Markierung entfernen' : 'Markieren'}
        </button>
        <button
          className="btn-secondary"
          onClick={() => goTo(pos + 1)}
          disabled={pos === sim.items.length - 1}
        >
          Weiter
        </button>
      </div>
    </div>
  );
}
