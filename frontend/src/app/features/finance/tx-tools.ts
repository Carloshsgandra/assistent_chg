import { Tx } from '../../core/data/finance';

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Busca sem diferenciar acentos nem maiúsculas. */
export function filterTx(list: Tx[], query: string): Tx[] {
  const q = normalize(query.trim());
  if (!q) return list;
  return list.filter((t) => normalize(`${t.description} ${t.categoryName ?? ''} ${t.notes ?? ''}`).includes(q));
}

/** CSV no formato do Excel em português (; e vírgula decimal), protegido contra injeção de fórmula. */
export function toCsv(list: Tx[]): string {
  const text = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const num = (v?: number) => (v == null ? '' : v.toFixed(2).replace('.', ','));
  const rows = list.map((t) =>
    [
      t.kind === 'INCOME' ? 'Receita' : 'Despesa',
      text(t.description),
      num(t.amount),
      t.dueDate,
      num(t.paidAmount),
      t.paidDate ?? '',
      text(t.categoryName ?? ''),
      text(t.notes ?? ''),
    ].join(';'),
  );
  return '﻿' + ['Tipo;Descrição;Valor;Vencimento;Valor pago;Pago em;Categoria;Notas', ...rows].join('\r\n');
}
