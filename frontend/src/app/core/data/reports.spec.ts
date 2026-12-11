import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ReportsApi, readTextFile } from './reports';

describe('ReportsApi', () => {
  it('consulta relatórios e envia a importação em duas etapas', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(ReportsApi);
    const backend = TestBed.inject(HttpTestingController);

    api.trends(12).subscribe();
    backend.expectOne('/api/reports/trends?weeks=12').flush({});
    api.patterns(90).subscribe();
    backend.expectOne('/api/reports/patterns?days=90').flush({});
    api.finance(6).subscribe();
    backend.expectOne('/api/reports/finance?months=6').flush({});

    api.importPreview({ content: 'a', positiveIsExpense: true }).subscribe();
    const preview = backend.expectOne({ method: 'POST', url: '/api/finance/import/preview' });
    expect(preview.request.body).toEqual({ content: 'a', positiveIsExpense: true });
    preview.flush({});
    api.importRows({ rows: [], expenseCategoryId: null, incomeCategoryId: null }).subscribe();
    backend.expectOne({ method: 'POST', url: '/api/finance/import' }).flush({});
    backend.verify();
  });
});

describe('readTextFile', () => {
  it('lê UTF-8 e recorre a Windows-1252 quando há bytes inválidos', async () => {
    const utf8 = new File([new TextEncoder().encode('Descrição')], 'a.csv');
    expect(await readTextFile(utf8)).toBe('Descrição');
    const latin1 = new File([new Uint8Array([0x44, 0x65, 0x73, 0x63, 0x72, 0x69, 0xe7, 0xe3, 0x6f])], 'b.csv');
    expect(await readTextFile(latin1)).toBe('Descrição');
  });
});
