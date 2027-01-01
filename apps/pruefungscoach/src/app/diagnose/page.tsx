'use client';

/** Eingangsdiagnose (§17): Schnelltest ohne Hilfen, setzt nach Abbruch an derselben Stelle fort. */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/client-api';
import { TaskCard, type AnswerPayloadDto, type FeedbackDto, type PublicQuestionDto } from '@/components/TaskCard';

interface DiagnosisDto {
  total: number;
  done: number;
  completed: boolean;
  questions: PublicQuestionDto[];
}

export default function DiagnosePage() {
  const router = useRouter();
  const [state, setState] = useState<DiagnosisDto | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<DiagnosisDto>('/api/diagnose')
      .then((data) => {
        setState(data);
        setIndex(0);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  if (error) {
    return (
      <div className="card space-y-2 text-sm">
        <p className="text-red-700">{error}</p>
        <button className="btn-secondary" onClick={load}>Noch einmal versuchen</button>
      </div>
    );
  }
  if (!state) return <p className="text-sm text-ink-500">Diagnose wird zusammengestellt…</p>;
  if (state.total === 0 && !state.completed) {
    return <div className="card text-sm">Im Moment sind keine Aufgaben verfügbar. Bitte versuche es später noch einmal.</div>;
  }

  const question = state.questions[index];
  if (!question) {
    return (
      <div className="card space-y-3 text-center">
        <h1 className="text-xl font-bold">Diagnose abgeschlossen</h1>
        <p className="text-sm text-ink-600">Dein Kompetenzprofil und dein Tagesplan sind bereit.</p>
        <button className="btn-primary" onClick={() => { router.push('/dashboard'); router.refresh(); }}>
          Zum Lernstand
        </button>
      </div>
    );
  }

  const position = state.done + index;

  async function submit(answer: AnswerPayloadDto, meta: { helpLevel: number; confidence: string | null; timeTakenSeconds: number }): Promise<FeedbackDto | null> {
    try {
      return await api<FeedbackDto>('/api/attempt', {
        method: 'POST',
        body: {
          questionId: question!.id,
          context: 'diagnose',
          answer,
          helpLevel: 0,
          confidence: meta.confidence,
          timeTakenSeconds: meta.timeTakenSeconds,
        },
      });
    } catch (e) {
      // In einem anderen Fenster schon beantwortet: Stand neu laden
      if (e instanceof ApiError && e.status === 409) load();
      throw e;
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1 flex items-center justify-between text-sm text-ink-600">
          <span className="font-semibold">Eingangsdiagnose</span>
          <span>{position + 1} / {state.total}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-ink-200">
          <div className="h-full bg-brand-500 transition-all" style={{ width: `${(position / state.total) * 100}%` }} />
        </div>
        <p className="mt-2 text-xs text-ink-500">Du kannst jederzeit unterbrechen und später hier weitermachen.</p>
      </div>
      <TaskCard
        question={question}
        allowHelp={false}
        askConfidence
        onSubmit={submit}
        onNext={() => setIndex((i) => i + 1)}
      />
    </div>
  );
}
