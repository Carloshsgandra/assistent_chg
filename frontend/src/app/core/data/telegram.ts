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
  backupWeekly: boolean;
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

  settings(notifyDaily: boolean, dailyHour: number, backupWeekly?: boolean): Observable<TelegramStatus> {
    return this.http.put<TelegramStatus>('/api/telegram/settings', { notifyDaily, dailyHour, backupWeekly });
  }

  /** Manda agora, para o chat vinculado, um arquivo JSON com todos os dados. */
  backupNow(): Observable<{ sent: boolean }> {
    return this.http.post<{ sent: boolean }>('/api/telegram/backup', {});
  }

  unlink(): Observable<void> {
    return this.http.delete<void>('/api/telegram/link');
  }
}
