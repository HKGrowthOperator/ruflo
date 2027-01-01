'use client';

/** Onboarding (§16): Prüfungstermin, Lernzeiten und Selbsteinschätzung; später auch zum Ändern. */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import { berlinDate } from '@/lib/domain/time';

interface Profile {
  examDate: string;
  goal: string;
  minutesWeekday: number;
  minutesWeekend: number;
  learnTime: string;
  focusBlockMinutes: number;
  selfAssessment: number;
  diagnosed: number;
}

export default function OnboardingPage() {
  const router = useRouter();
  const [examDate, setExamDate] = useState('');
  const [goal, setGoal] = useState('bestehen');
  const [minutesWeekday, setMinutesWeekday] = useState(60);
  const [minutesWeekend, setMinutesWeekend] = useState(90);
  const [learnTime, setLearnTime] = useState('abends');
  const [focusBlock, setFocusBlock] = useState(25);
  const [selfAssessment, setSelfAssessment] = useState(2);
  const [diagnosed, setDiagnosed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Schon ausgefüllt? Dann mit den gespeicherten Werten bearbeiten.
  useEffect(() => {
    api<{ profile: Profile | null }>('/api/onboarding')
      .then(({ profile }) => {
        if (!profile) return;
        setExamDate(profile.examDate);
        setGoal(profile.goal);
        setMinutesWeekday(profile.minutesWeekday);
        setMinutesWeekend(profile.minutesWeekend);
        setLearnTime(profile.learnTime);
        setFocusBlock(profile.focusBlockMinutes);
        setSelfAssessment(profile.selfAssessment);
        setDiagnosed(Boolean(profile.diagnosed));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/onboarding', {
        method: 'POST',
        body: { examDate, goal, minutesWeekday, minutesWeekend, learnTime, focusBlockMinutes: focusBlock, selfAssessment },
      });
      router.push(diagnosed ? '/dashboard' : '/diagnose');
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-1 text-2xl font-bold">Dein Lernprofil</h1>
      <p className="mb-6 text-sm text-ink-600">
        Daraus berechnet der Coach deinen Modus, deinen Tagesplan und deine Wiederholungen.
      </p>
      <form onSubmit={submit} className="card space-y-5">
        <div>
          <label className="label" htmlFor="examDate">Prüfungstermin (schriftlich) *</label>
          <input id="examDate" type="date" min={berlinDate()} className="input" value={examDate} onChange={(e) => setExamDate(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="goal">Ziel</label>
          <select id="goal" className="input" value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="bestehen">Sicher bestehen</option>
            <option value="gut_bestehen">Gut bestehen</option>
            <option value="sehr_gut">Sehr gutes Ergebnis</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="mwd">Minuten werktags</label>
            <input id="mwd" type="number" min={10} max={600} className="input" value={minutesWeekday} onChange={(e) => setMinutesWeekday(Number(e.target.value))} />
          </div>
          <div>
            <label className="label" htmlFor="mwe">Minuten am Wochenende</label>
            <input id="mwe" type="number" min={0} max={600} className="input" value={minutesWeekend} onChange={(e) => setMinutesWeekend(Number(e.target.value))} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="lt">Beste Lernzeit</label>
            <select id="lt" className="input" value={learnTime} onChange={(e) => setLearnTime(e.target.value)}>
              <option value="morgens">Morgens</option>
              <option value="mittags">Mittags</option>
              <option value="abends">Abends</option>
              <option value="wechselnd">Wechselnd</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="fb">Konzentrationsblock (min)</label>
            <input id="fb" type="number" min={10} max={90} className="input" value={focusBlock} onChange={(e) => setFocusBlock(Number(e.target.value))} />
          </div>
        </div>
        <div>
          <label className="label">Selbsteinschätzung: Wie fit fühlst du dich? *</label>
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                type="button"
                key={n}
                onClick={() => setSelfAssessment(n)}
                className={`flex-1 rounded-xl border py-2 text-sm font-semibold ${
                  selfAssessment === n ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-500'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-ink-500">1 = kaum Vorwissen · 5 = sehr fit</p>
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Wird gespeichert…' : diagnosed ? 'Speichern' : 'Weiter zur Eingangsdiagnose'}
        </button>
      </form>
    </div>
  );
}
