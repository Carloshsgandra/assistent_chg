import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, tap } from 'rxjs';

import { AuthResponse, Session, User } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';

@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  updateProfile(data: { name: string; timezone: string }): Observable<User> {
    return this.http.patch<User>('/api/users/me', data).pipe(tap((u) => this.auth.updateUser(u)));
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http
      .post<AuthResponse>('/api/auth/password', { currentPassword, newPassword })
      .pipe(
        tap((res) => this.auth.applySession(res)),
        map(() => undefined),
      );
  }

  sessions(): Observable<Session[]> {
    return this.http.get<Session[]>('/api/auth/sessions');
  }

  logoutEverywhere(): Observable<void> {
    return this.http.post<void>('/api/auth/logout-all', null);
  }

  exportData(): Observable<Blob> {
    return this.http
      .get('/api/users/me/export', { responseType: 'blob', observe: 'response' })
      .pipe(map((res: HttpResponse<Blob>) => res.body ?? new Blob()));
  }

  deleteAccount(password: string): Observable<void> {
    return this.http.delete<void>('/api/users/me', { body: { password } });
  }
}
