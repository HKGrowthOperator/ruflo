/** Zeit-Helfer: Kalendertage in deutscher Zeit, DB-Zeitstempel immer als UTC. */

/** Heutiges Datum (YYYY-MM-DD) in Europe/Berlin, unabhängig von der Serverzeitzone. */
export function berlinDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

export function isWeekend(dateIso: string): boolean {
  const dow = new Date(`${dateIso}T12:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

/** SQLite liefert "YYYY-MM-DD HH:MM:SS" ohne Zeitzone (UTC), JS würde das als Ortszeit lesen. */
export function parseDbTime(value: string): number {
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  return new Date(iso).getTime();
}
