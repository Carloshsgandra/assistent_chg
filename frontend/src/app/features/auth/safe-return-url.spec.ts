import { safeReturnUrl } from './login.component';

describe('safeReturnUrl', () => {
  it('aceita caminhos internos', () => {
    expect(safeReturnUrl('/configuracoes')).toBe('/configuracoes');
  });

  it('rejeita URLs externas e protocol-relative', () => {
    expect(safeReturnUrl('https://malicioso.com')).toBe('/');
    expect(safeReturnUrl('//malicioso.com')).toBe('/');
    expect(safeReturnUrl('/\\malicioso.com')).toBe('/');
    expect(safeReturnUrl(undefined)).toBe('/');
  });
});
