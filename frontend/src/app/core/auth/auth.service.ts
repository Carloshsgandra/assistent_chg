import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, shareReplay, tap } from 'rxjs';

import { AuthResponse, LoginPayload, RegisterPayload, User } from './auth.models';

/**
 * Estado de autenticação. O access token vive apenas em memória; a sessão persiste
 * via cookie HttpOnly de refresh, inacessível ao JavaScript.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly token = signal<string | null>(null);
  private readonly currentUser = signal<User | null>(null);
  private refreshInFlight: Observable<string | null> | null = null;

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this.currentUser() !== null);

  accessToken(): string | null {
    return this.token();
  }

  login(payload: LoginPayload): Observable<User> {
    return this.http
      .post<AuthResponse>('/api/auth/login', payload)
      .pipe(map((res) => this.applySession(res)));
  }

  register(payload: RegisterPayload): Observable<User> {
    return this.http
      .post<AuthResponse>('/api/auth/register', payload)
      .pipe(map((res) => this.applySession(res)));
  }

  registrationEnabled(): Observable<boolean> {
    return this.http
      .get<{ registrationEnabled: boolean }>('/api/auth/config')
      .pipe(map((c) => c.registrationEnabled));
  }

  /**
   * Troca o refresh token por um novo access token. Chamadas simultâneas compartilham
   * a mesma requisição para não disparar a detecção de reuso do servidor.
   */
  refresh(): Observable<string | null> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.http.post<AuthResponse>('/api/auth/refresh', null).pipe(
        map((res) => {
          this.applySession(res);
          return res.accessToken;
        }),
        catchError(() => {
          this.clearSession();
          return of(null);
        }),
        finalize(() => (this.refreshInFlight = null)),
        shareReplay(1),
      );
    }
    return this.refreshInFlight;
  }

  /** Restaura a sessão na inicialização do app, se houver cookie válido. */
  restoreSession(): Observable<boolean> {
    return this.refresh().pipe(map((token) => token !== null));
  }

  applySession(res: AuthResponse): User {
    this.token.set(res.accessToken);
    this.currentUser.set(res.user);
    return res.user;
  }

  updateUser(user: User): void {
    this.currentUser.set(user);
  }

  logout(): Observable<void> {
    return this.http.post<void>('/api/auth/logout', null).pipe(
      catchError(() => of(undefined)),
      tap(() => this.endSession()),
      map(() => undefined),
    );
  }

  /** Encerra a sessão local e volta para a tela de entrada. */
  endSession(reason?: 'expired'): void {
    this.clearSession();
    void this.router.navigate(['/entrar'], reason ? { queryParams: { motivo: reason } } : {});
  }

  private clearSession(): void {
    this.token.set(null);
    this.currentUser.set(null);
  }
}
