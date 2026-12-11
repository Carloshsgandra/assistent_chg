/** Utilitários de data que respeitam o fuso horário configurado no perfil. */

export function hourIn(timezone: string, now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: safeZone(timezone) })
    .formatToParts(now)
    .find((p) => p.type === 'hour')?.value;
  return Number(hour ?? now.getHours());
}

export function greeting(timezone: string, now: Date = new Date()): string {
  const h = hourIn(timezone, now);
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function longDate(timezone: string, now: Date = new Date()): string {
  const text = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: safeZone(timezone),
  }).format(now);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function shortDateTime(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: safeZone(timezone),
  }).format(new Date(iso));
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  } catch {
    return 'America/Sao_Paulo';
  }
}

export function supportedTimezones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  return intl.supportedValuesOf ? intl.supportedValuesOf('timeZone') : ['America/Sao_Paulo', 'UTC'];
}

function safeZone(timezone: string): string | undefined {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return timezone;
  } catch {
    return undefined;
  }
}
