/**
 * Liest eine Zahl in deutscher Schreibweise: "1.234,5", "7,78", "7.78", "1 200".
 * Ungültige Eingaben ergeben null (nie NaN).
 */
export function parseGermanNumber(input: string): number | null {
  let s = input.trim().replace(/[\s\u00a0\u202f]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : null;
}
