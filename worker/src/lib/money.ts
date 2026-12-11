/**
 * Dinheiro em centavos inteiros (sem erro de ponto flutuante). A API recebe e devolve reais como número
 * (ex.: 1500.5), igual à API Java com BigDecimal.
 */

/** Reais (número ou texto) para centavos; null se não for um valor com até 12 dígitos inteiros e 2 decimais. */
export function toCents(value: unknown, intDigits = 12): number | null {
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    text = numberToPlain(value);
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    return null;
  }
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) return null;
  const [, sign, int, frac = ''] = m;
  const intPart = int.replace(/^0+(?=\d)/, '');
  if (intPart.length > intDigits || frac.length > 2) return null;
  const cents = Number(intPart) * 100 + Number(frac.padEnd(2, '0'));
  return sign ? -cents : cents;
}

/** Centavos para reais (número), para o JSON de saída. */
export function fromCents(cents: number): number;
export function fromCents(cents: number | null | undefined): number | null;
export function fromCents(cents: number | null | undefined): number | null {
  if (cents === null || cents === undefined) return null;
  return cents / 100;
}

function numberToPlain(n: number): string {
  // Evita notação científica (1e-7) e mantém o que o usuário digitou (1500.5 -> "1500.5").
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toFixed(20).replace(/\.?0+$/, '');
}

/** Divide arredondando para cima (como RoundingMode.UP) em centavos. */
export function divideUp(cents: number, parts: number): number {
  return Math.ceil(cents / parts);
}
