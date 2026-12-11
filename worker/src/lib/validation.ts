import { ApiError, isUuid } from './http';
import { isValidDate, isValidMonth } from './dates';
import { toCents } from './money';

/**
 * Validação de corpo JSON com as mesmas mensagens da API Java. Junta todos os erros por campo (o primeiro
 * de cada campo) e, no fim, responde 400 VALIDATION_ERROR.
 */
export class Validator {
  readonly errors: Record<string, string> = {};

  private constructor(private readonly body: Record<string, unknown>, private readonly prefix = '') {}

  static of(raw: unknown): Validator {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw ApiError.badRequest('MALFORMED_JSON', 'Corpo da requisição inválido.');
    }
    return new Validator(raw as Record<string, unknown>);
  }

  /** Corpo opcional (ex.: pagar sem corpo). */
  static optional(raw: unknown): Validator {
    return raw === null || raw === undefined ? new Validator({}) : Validator.of(raw);
  }

  fail(field: string, message: string): void {
    const key = this.prefix + field;
    if (!(key in this.errors)) this.errors[key] = message;
  }

  raw(field: string): unknown {
    return this.body[field];
  }

  /** Texto; required = mensagem do @NotBlank. Devolve o texto como veio (sem trim) ou null. */
  text(field: string, opts: { required?: string; max?: number; maxMsg?: string; min?: number; minMsg?: string } = {}):
    string | null {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (opts.required) this.fail(field, opts.required);
      return null;
    }
    if (typeof v !== 'string') {
      this.fail(field, 'Valor inválido.');
      return null;
    }
    if (opts.required && v.trim() === '') {
      this.fail(field, opts.required);
      return null;
    }
    if (opts.max !== undefined && v.length > opts.max) {
      this.fail(field, opts.maxMsg ?? `Máximo de ${opts.max} caracteres.`);
      return null;
    }
    if (opts.min !== undefined && v.length < opts.min) {
      this.fail(field, opts.minMsg ?? `Mínimo de ${opts.min} caracteres.`);
      return null;
    }
    return v;
  }

  bool(field: string): boolean {
    const v = this.body[field];
    if (v === null || v === undefined) return false;
    if (typeof v !== 'boolean') {
      this.fail(field, 'Valor inválido.');
      return false;
    }
    return v;
  }

  /** Valor em reais para centavos. min em centavos (DecimalMin); max opcional em centavos. */
  money(field: string, opts: { required?: string; min?: number; minMsg?: string; digitsMsg?: string;
    allowNegative?: boolean } = {}): number | null {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (opts.required) this.fail(field, opts.required);
      return null;
    }
    const cents = toCents(v);
    if (cents === null) {
      this.fail(field, opts.digitsMsg ?? 'Valor inválido (até 12 dígitos e 2 casas).');
      return null;
    }
    if (opts.min !== undefined && cents < opts.min) {
      this.fail(field, opts.minMsg ?? 'O valor deve ser positivo.');
      return null;
    }
    return cents;
  }

  date(field: string, required?: string): string | null {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (required) this.fail(field, required);
      return null;
    }
    if (!isValidDate(v)) {
      this.fail(field, 'Data inválida.');
      return null;
    }
    return v;
  }

  month(field: string, required?: string): string | null {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (required) this.fail(field, required);
      return null;
    }
    if (!isValidMonth(v)) {
      this.fail(field, 'Mês inválido.');
      return null;
    }
    return v;
  }

  uuid(field: string, required?: string): string | null {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (required) this.fail(field, required);
      return null;
    }
    if (typeof v !== 'string' || !isUuid(v)) {
      this.fail(field, 'Identificador inválido.');
      return null;
    }
    return v.toLowerCase();
  }

  int(field: string, opts: { required?: string; min?: number; max?: number; msg?: string } = {}): number | null {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (opts.required) this.fail(field, opts.required);
      return null;
    }
    if (typeof v !== 'number' || !Number.isInteger(v)) {
      this.fail(field, opts.msg ?? 'Número inválido.');
      return null;
    }
    if ((opts.min !== undefined && v < opts.min) || (opts.max !== undefined && v > opts.max)) {
      this.fail(field, opts.msg ?? 'Número inválido.');
      return null;
    }
    return v;
  }

  oneOf<T extends string>(field: string, values: readonly T[], required?: string): T | null {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (required) this.fail(field, required);
      return null;
    }
    if (typeof v !== 'string' || !values.includes(v as T)) {
      this.fail(field, required ?? 'Valor inválido.');
      return null;
    }
    return v as T;
  }

  /** Lista de objetos validados um a um (erros como "limits[0].amount"). */
  list<T>(field: string, opts: { required?: string; max?: number; maxMsg?: string; notEmpty?: string },
    each: (item: Validator) => T): T[] {
    const v = this.body[field];
    if (v === null || v === undefined) {
      if (opts.required) this.fail(field, opts.required);
      return [];
    }
    if (!Array.isArray(v)) {
      this.fail(field, 'Valor inválido.');
      return [];
    }
    if (opts.notEmpty && v.length === 0) {
      this.fail(field, opts.notEmpty);
      return [];
    }
    if (opts.max !== undefined && v.length > opts.max) {
      this.fail(field, opts.maxMsg ?? `Máximo de ${opts.max} itens.`);
      return [];
    }
    return v.map((item, i) => {
      const child = new Validator(
        item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : {},
        `${this.prefix}${field}[${i}].`,
      );
      const result = each(child);
      for (const [k, m] of Object.entries(child.errors)) {
        if (!(k in this.errors)) this.errors[k] = m;
      }
      return result;
    });
  }

  done(): void {
    if (Object.keys(this.errors).length > 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', this.errors);
    }
  }
}

/** Remove espaços das pontas; texto vazio vira null. */
export function clean(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const t = value.trim();
  return t === '' ? null : t;
}
