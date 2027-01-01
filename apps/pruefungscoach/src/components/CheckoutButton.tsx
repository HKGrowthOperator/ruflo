'use client';

import { useState } from 'react';
import { api } from '@/lib/client-api';

export function CheckoutButton({ label }: { label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="w-full">
      <button
        className="btn-primary w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const { url } = await api<{ url: string }>('/api/checkout', { method: 'POST' });
            window.location.href = url;
          } catch (e) {
            setBusy(false);
            setError((e as Error).message);
          }
        }}
      >
        {busy ? 'Weiter zu Stripe…' : label}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
