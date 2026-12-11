import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface TelegramStatus {
  configured: boolean;
  botUsername: string | null;
  linked: boolean;
  username: string | null;
  linkedAt: string | null;
  notifyDaily: boolean;
  dailyHour: number;
  assistantAvailable: boolean;
}

export interface TelegramPairing {
  code: string;
  expiresAt: string;
  deepLink: string | null;
}

@Injectable({ providedIn: 'root' })
export class TelegramApi {
  private readonly http = inject(HttpClient);

  status(): Observable<TelegramStatus> {
    return this.http.get<TelegramStatus>('/api/telegram/status');
  }

  pairingCode(): Observable<TelegramPairing> {
    return this.http.post<TelegramPairing>('/api/telegram/pairing-code', {});
  }

  settings(notifyDaily: boolean, dailyHour: number): Observable<TelegramStatus> {
    return this.http.put<TelegramStatus>('/api/telegram/settings', { notifyDaily, dailyHour });
  }

  unlink(): Observable<void> {
    return this.http.delete<void>('/api/telegram/link');
  }
}
