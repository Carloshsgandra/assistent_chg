import { describe, expect, it } from 'vitest';

import { versusPrevious } from './compare';

describe('versusPrevious', () => {
  it('mostra sinal só quando há diferença', () => {
    expect(versusPrevious(3, 3)).toBe('igual ao anterior');
    expect(versusPrevious(5, 2)).toBe('+3 vs. anterior');
    expect(versusPrevious(1, 4)).toBe('-3 vs. anterior');
  });
});
