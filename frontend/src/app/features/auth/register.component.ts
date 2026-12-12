import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { LogoComponent } from '../../shared/logo.component';
import { browserTimezone } from '../../core/ui/time';

type Field = 'name' | 'email' | 'password';

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, LogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-layout.scss',
  template: `
    <aside class="statement" aria-hidden="true">
      <span class="brand"><app-logo [size]="34" /> Assistente CG</span>
      <blockquote>Planejar é barato. Executar, revisar e corrigir é o que muda a vida.</blockquote>
      <span class="foot">Seus dados ficam no seu servidor.</span>
    </aside>

    <main class="form-side">
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="rise">
        <h1>Criar conta</h1>
        <p class="lead">Leva menos de um minuto.</p>

        @if (error()) {
          <p class="form-alert" role="alert">{{ error() }}</p>
        }

        <div class="field">
          <label for="name">Nome</label>
          <input id="name" formControlName="name" autocomplete="name" autofocus
            [attr.aria-invalid]="!!fieldError('name')" aria-describedby="name-error" />
          @if (fieldError('name'); as msg) { <span class="error" id="name-error">{{ msg }}</span> }
        </div>

        <div class="field">
          <label for="email">E-mail</label>
          <input id="email" type="email" formControlName="email" autocomplete="email"
            [attr.aria-invalid]="!!fieldError('email')" aria-describedby="email-error" />
          @if (fieldError('email'); as msg) { <span class="error" id="email-error">{{ msg }}</span> }
        </div>

        <div class="field">
          <label for="password">Senha</label>
          <input id="password" type="password" formControlName="password" autocomplete="new-password"
            [attr.aria-invalid]="!!fieldError('password')" aria-describedby="password-hint password-error" />
          <span class="hint" id="password-hint">Mínimo de 10 caracteres. Uma frase longa é mais forte que símbolos.</span>
          @if (fieldError('password'); as msg) { <span class="error" id="password-error">{{ msg }}</span> }
        </div>

        <p class="hint muted">Fuso horário detectado: <strong>{{ timezone }}</strong> (alterável depois).</p>

        <button class="btn primary block" type="submit" [disabled]="loading()">
          @if (loading()) { <span class="spinner" aria-hidden="true"></span> }
          Criar conta
        </button>

        <p class="alt">Já tem conta? <a routerLink="/entrar">Entrar</a></p>
      </form>
    </main>
  `,
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly timezone = browserTimezone();
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly serverErrors = signal<Record<string, string>>({});

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(72)]],
  });

  protected fieldError(name: Field): string | null {
    const control = this.form.controls[name];
    const server = this.serverErrors()[name];
    if (server) return server;
    if (!control.invalid || !(control.touched || control.dirty)) return null;
    if (control.hasError('required')) return 'Campo obrigatório.';
    if (control.hasError('email')) return 'E-mail inválido.';
    if (control.hasError('minlength')) return 'A senha deve ter pelo menos 10 caracteres.';
    if (control.hasError('maxlength')) return 'Texto longo demais.';
    return 'Valor inválido.';
  }

  protected submit(): void {
    this.serverErrors.set({});
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.auth.register({ ...this.form.getRawValue(), timezone: this.timezone }).subscribe({
      next: () => void this.router.navigateByUrl('/'),
      error: (err: unknown) => {
        const apiError = toApiError(err);
        this.serverErrors.set(apiError.fieldErrors);
        this.error.set(apiError.message);
        this.loading.set(false);
      },
    });
  }
}
