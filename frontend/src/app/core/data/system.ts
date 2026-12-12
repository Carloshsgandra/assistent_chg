import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface SystemJob {
  job: string;
  label: string;
  lastRunAt: string | null;
  lastOkAt: string | null;
  lastErrorAt: string | null;
  failures: number;
  ok: boolean;
}

export interface SystemStatus {
  ai: {
    configured: boolean;
    provider: string | null;
    model: string | null;
    visionModel: string | null;
    configuredModel: string | null;
    autoSwitched: boolean;
    checkedAt: string | null;
  };
  push: { configured: boolean };
  telegram: { configured: boolean };
  cron: { lastRunAt: string | null; healthy: boolean };
  jobs: SystemJob[];
  storage: { dbBytes: number | null; dbLimitBytes: number; images: number; imagesBytes: number };
}

@Injectable({ providedIn: 'root' })
export class SystemApi {
  private readonly http = inject(HttpClient);

  status(): Observable<SystemStatus> {
    return this.http.get<SystemStatus>('/api/system/status');
  }
}
