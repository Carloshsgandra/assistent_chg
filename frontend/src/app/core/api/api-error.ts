import { HttpErrorResponse } from '@angular/common/http';

/** Erro normalizado a partir de respostas RFC 9457 (problem+json) da API. */
export interface ApiError {
  status: number;
  code: string;
  message: string;
  fieldErrors: Record<string, string>;
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return {
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Não foi possível conectar ao servidor. Verifique sua conexão.',
        fieldErrors: {},
      };
    }
    const body = (error.error ?? {}) as Record<string, unknown>;
    const detail = typeof body['detail'] === 'string' ? body['detail'] : null;
    const code = typeof body['code'] === 'string' ? body['code'] : `HTTP_${error.status}`;
    const errors = body['errors'];
    return {
      status: error.status,
      code,
      message: detail ?? fallbackMessage(error.status),
      fieldErrors:
        errors && typeof errors === 'object' ? (errors as Record<string, string>) : {},
    };
  }
  return { status: -1, code: 'UNKNOWN', message: 'Erro inesperado.', fieldErrors: {} };
}

function fallbackMessage(status: number): string {
  if (status === 401) return 'Sua sessão expirou. Entre novamente.';
  if (status === 403) return 'Você não tem permissão para esta ação.';
  if (status === 404) return 'Recurso não encontrado.';
  if (status >= 500) return 'Erro no servidor. Tente novamente em instantes.';
  return 'Não foi possível concluir a ação.';
}
