/** Browser-Abruf mit verständlicher Fehlermeldung; der Status hängt am Fehler. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? 'GET',
      ...(init?.body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(init.body),
      }),
    });
  } catch {
    throw new ApiError('Keine Verbindung zum Server. Bitte versuche es gleich noch einmal.', 0);
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || data === null) throw new ApiError(data?.error ?? 'Das hat nicht geklappt. Bitte versuche es noch einmal.', res.status);
  return data;
}
