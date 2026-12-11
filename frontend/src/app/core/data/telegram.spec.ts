import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TelegramApi } from './telegram';

describe('TelegramApi', () => {
  it('usa os endpoints de status, pareamento, preferências e desvínculo', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(TelegramApi);
    const backend = TestBed.inject(HttpTestingController);

    api.status().subscribe();
    backend.expectOne({ method: 'GET', url: '/api/telegram/status' }).flush({});
    api.pairingCode().subscribe();
    backend.expectOne({ method: 'POST', url: '/api/telegram/pairing-code' }).flush({});
    api.settings(false, 7).subscribe();
    const put = backend.expectOne({ method: 'PUT', url: '/api/telegram/settings' });
    expect(put.request.body).toEqual({ notifyDaily: false, dailyHour: 7 });
    put.flush({});
    api.unlink().subscribe();
    backend.expectOne({ method: 'DELETE', url: '/api/telegram/link' }).flush(null);
    backend.verify();
  });
});
