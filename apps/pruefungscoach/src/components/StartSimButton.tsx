'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';

export function StartSimButton({ kind }: { kind: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const { simId } = await api<{ simId: number }>('/api/simulation', { method: 'POST', body: { kind } });
      router.push(`/simulation/${simId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <button className="btn-primary w-full" disabled={busy} onClick={start}>
        {busy ? 'Wird erstellt…' : 'Starten'}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
