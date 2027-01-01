/** Deterministisches Mischen: gleiche Reihenfolge bei gleichem Seed. */
export function seededShuffle<T>(arr: readonly T[], seedStr: string): T[] {
  let h = 2166136261;
  for (const ch of seedStr) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const random = (): number => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Wie seededShuffle, liefert aber nie die Ausgangsreihenfolge (sonst wäre die Lösung vorgegeben). */
export function seededShuffleDifferent<T>(arr: readonly T[], seedStr: string): T[] {
  const a = seededShuffle(arr, seedStr);
  if (a.length > 1 && a.every((x, i) => x === arr[i])) a.push(a.shift()!);
  return a;
}
