import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface PushSettings {
  eventLeadMinutes: number;
  daily: boolean;
  dailyHour: number;
  evening: boolean;
  eveningHour: number;
}
export interface PushDevice {
  id: string;
  label?: string | null;
  createdAt: string;
  lastOkAt?: string | null;
  endpoint: string;
}
export interface PushConfig {
  configured: boolean;
  publicKey?: string | null;
  devices: PushDevice[];
  settings: PushSettings;
}

@Injectable({ providedIn: 'root' })
export class PushApi {
  private readonly http = inject(HttpClient);

  config(): Observable<PushConfig> {
    return this.http.get<PushConfig>('/api/push/config');
  }
  subscribe(sub: PushSubscriptionJSON, label: string): Observable<PushConfig> {
    return this.http.post<PushConfig>('/api/push/subscriptions', { ...sub, label });
  }
  unsubscribe(endpoint: string): Observable<void> {
    return this.http.post<void>('/api/push/unsubscribe', { endpoint });
  }
  removeDevice(id: string): Observable<void> {
    return this.http.delete<void>(`/api/push/subscriptions/${id}`);
  }
  saveSettings(s: PushSettings): Observable<PushSettings> {
    return this.http.put<PushSettings>('/api/push/settings', s);
  }
  test(): Observable<{ sent: number; failed: number }> {
    return this.http.post<{ sent: number; failed: number }>('/api/push/test', null);
  }
}
