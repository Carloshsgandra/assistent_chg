import { HttpErrorResponse } from '@angular/common/http';

import { toApiError } from './api-error';

describe('toApiError', () => {
  it('lê detail, code e errors de um problem+json', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: { detail: 'Dados inválidos.', code: 'VALIDATION_ERROR', errors: { email: 'E-mail inválido.' } },
    });
    expect(toApiError(err)).toEqual({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Dados inválidos.',
      fieldErrors: { email: 'E-mail inválido.' },
    });
  });

  it('identifica falha de rede', () => {
    expect(toApiError(new HttpErrorResponse({ status: 0 })).code).toBe('NETWORK_ERROR');
  });

  it('usa mensagem padrão quando o corpo não tem detail', () => {
    const result = toApiError(new HttpErrorResponse({ status: 503, error: null }));
    expect(result.code).toBe('HTTP_503');
    expect(result.message).toContain('servidor');
  });
});
