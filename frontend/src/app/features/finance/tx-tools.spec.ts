import { describe, expect, it } from 'vitest';

import { Tx } from '../../core/data/finance';
import { filterTx, toCsv } from './tx-tools';

const tx: Tx = {
  id: '1', kind: 'EXPENSE', description: '=Almoço "bom"', amount: 12.5, dueDate: '2026-12-16',
  status: 'PENDING', fixed: false, categoryName: 'Alimentação',
};

describe('tx-tools', () => {
  it('busca sem acento e por categoria', () => {
    expect(filterTx([tx], 'ALMOCO')).toHaveLength(1);
    expect(filterTx([tx], 'alimentacao')).toHaveLength(1);
    expect(filterTx([tx], 'uber')).toHaveLength(0);
  });

  it('gera CSV escapado e sem fórmula', () => {
    expect(toCsv([tx])).toContain(`Despesa;"'=Almoço ""bom""";12,50;2026-12-16`);
  });
});
