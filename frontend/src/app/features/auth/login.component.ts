import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { LogoComponent } from '../../shared/logo.component';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, LogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-layout.scss',
  template: `
    <aside class="statement" aria-hidden="true">
      <span class="brand"><app-logo [size]="34" /> Assistente CG</span>
      <blockquote>Motivação não é progresso. O que foi feito hoje?</blockquote>
      <span class="foot">Sua central de comando pessoal.</span>
    </aside>

    <main class="form-side">
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="rise">
        <h1>Entrar</h1>
        <p class="lead">Continue de onde parou.</p>

        @if (motivo() === 'expired') {
          <p class="notice" role="status">Sua sessão expirou. Entre novamente.</p>
        }
        @if (error()) {
          <p class="form-alert" role="alert">{{ error() }}</p>
        }

        <div class="field">
          <label for="email">E-mail</label>
          <input id="email" type="email" formControlName="email" autocomplete="email" autofocus
            [attr.aria-invalid]="invalid('email')" aria-describedby="email-error" />
          @if (invalid('email')) {
            <span class="error" id="email-error">Informe um e-mail válido.</span>
          }
        </div>

        <div class="field">
          <label for="password">Senha</label>
          <input id="password" type="password" formControlName="password" autocomplete="current-password"
            [attr.aria-invalid]="invalid('password')" aria-describedby="password-error" />
          @if (invalid('password')) {
            <span class="error" id="password-error">Informe sua senha.</span>
          }
        </div>

        <button class="btn primary block" type="submit" [disabled]="loading()">
          @if (loading()) { <span class="spinner" aria-hidden="true"></span> }
          Entrar
        </button>

        @if (registrationEnabled()) {
          <p class="alt">Primeiro acesso? <a routerLink="/criar-conta">Criar conta</a></p>
        }
      </form>
    </main>
  `,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Query params ligados por withComponentInputBinding. */
  readonly voltar = input<string>();
  readonly motivo = input<string>();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly registrationEnabled = toSignal(
    this.auth.registrationEnabled().pipe(catchError(() => of(false))),
    { initialValue: false },
  );

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected invalid(name: 'email' | 'password'): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.auth.login(this.form.getRawValue()).subscribe({
      next: () => void this.router.navigateByUrl(safeReturnUrl(this.voltar())),
      error: (err: unknown) => {
        this.error.set(toApiError(err).message);
        this.loading.set(false);
      },
    });
  }
}

/** Aceita apenas caminhos internos, evitando redirecionamento aberto para outro site. */
export function safeReturnUrl(url: string | undefined): string {
  return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\') ? url : '/';
}
