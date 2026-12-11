import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AssistantApi, ReviewApi } from './assistant';

describe('AssistantApi', () => {
  let api: AssistantApi;
  let reviews: ReviewApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(AssistantApi);
    reviews = TestBed.inject(ReviewApi);
    backend = TestBed.inject(HttpTestingController);
    TestBed.inject(HttpClient);
  });

  afterEach(() => backend.verify());

  it('envia a mensagem com a conversa atual (ou nula para nova)', () => {
    api.chat('Oi', null).subscribe();
    const req = backend.expectOne('/api/assistant/chat');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ message: 'Oi', conversationId: null });
    req.flush({});
  });

  it('confirma e recusa ações por endpoints separados', () => {
    api.confirm('a1').subscribe();
    backend.expectOne({ method: 'POST', url: '/api/assistant/actions/a1/confirm' }).flush({});
    api.reject('a2').subscribe();
    backend.expectOne({ method: 'POST', url: '/api/assistant/actions/a2/reject' }).flush({});
  });

  it('filtra ações pendentes e pede revisão por período', () => {
    api.actions('PENDING').subscribe();
    backend.expectOne('/api/assistant/actions?status=PENDING').flush([]);
    reviews.get('MONTH', '2026-12-11').subscribe();
    backend.expectOne('/api/reviews?period=MONTH&date=2026-12-11').flush({});
  });
});
