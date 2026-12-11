/** Diferença em relação ao período anterior, em texto curto. */
export function versusPrevious(now: number, before: number): string {
  if (now === before) return 'igual ao anterior';
  return `${now > before ? '+' : ''}${now - before} vs. anterior`;
}
