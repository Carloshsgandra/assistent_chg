const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlShort = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** R$ 1.234,56 */
export function money(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : brl.format(value);
}

/** R$ 1.235 (sem centavos, para gráficos e destaques) */
export function moneyShort(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : brlShort.format(value);
}

/** "2026-12" → "dezembro de 2026" */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const text = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "2026-12" → "dez" */
export function monthShort(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, 1)))
    .replace('.', '');
}

export function addMonthsYm(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
