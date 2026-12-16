import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { Session } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThemePreference, ThemeService } from '../../core/theme/theme.service';
import { ToastService } from '../../core/ui/toast.service';
import { shortDateTime, supportedTimezones } from '../../core/ui/time';
import { AccountService } from '../../core/users/account.service';
import { PushSettingsComponent } from './push-settings.component';
import { SystemStatusComponent } from './system-status.component';
import { TelegramSettingsComponent } from './telegram-settings.component';
import { WidgetSettingsComponent } from './widget-settings.component';

@Component({
  selector: 'app-settings',
  imports: [ReactiveFormsModule, TelegramSettingsComponent, PushSettingsComponent, SystemStatusComponent, WidgetSettingsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export class SettingsComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly account = inject(AccountService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly theme = inject(ThemeService);

  protected readonly user = this.auth.user;
  protected readonly timezones = supportedTimezones();

  // Perfil
  protected readonly profileForm = this.fb.group({
    name: [this.user()?.name ?? '', [Validators.required, Validators.maxLength(120)]],
    timezone: [this.user()?.timezone ?? 'America/Sao_Paulo', Validators.required],
  });
  protected readonly savingProfile = signal(false);
  protected readonly profileError = signal<string | null>(null);

  // Senha
  protected readonly passwordForm = this.fb.group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(72)]],
  });
  protected readonly savingPassword = signal(false);
  protected readonly passwordError = signal<string | null>(null);

  // Sessões
  protected readonly sessions = signal<Session[] | null>(null);
  protected readonly sessionsError = signal<string | null>(null);
  protected readonly endingSessions = signal(false);

  // Privacidade
  protected readonly exporting = signal(false);
  protected readonly confirmingDelete = signal(false);
  protected readonly deleteForm = this.fb.group({ password: ['', Validators.required] });
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  protected readonly themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'Sistema' },
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Escuro' },
  ];

  protected readonly formatDate = computed(() => {
    const tz = this.user()?.timezone ?? 'America/Sao_Paulo';
    return (iso: string) => shortDateTime(iso, tz);
  });

  ngOnInit(): void {
    this.loadSessions();
  }

  protected saveProfile(): void {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    this.savingProfile.set(true);
    this.profileError.set(null);
    const value = this.profileForm.getRawValue();
    this.account.updateProfile({ name: value.name.trim(), timezone: value.timezone }).subscribe({
      next: () => {
        this.savingProfile.set(false);
        this.profileForm.markAsPristine();
        this.toast.success('Perfil atualizado.');
      },
      error: (err: unknown) => {
        this.savingProfile.set(false);
        this.profileError.set(toApiError(err).message);
      },
    });
  }

  protected changePassword(): void {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.savingPassword.set(true);
    this.passwordError.set(null);
    this.account.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.savingPassword.set(false);
        this.passwordForm.reset();
        this.toast.success('Senha alterada. As outras sessões foram encerradas.');
        this.loadSessions();
      },
      error: (err: unknown) => {
        this.savingPassword.set(false);
        this.passwordError.set(toApiError(err).message);
      },
    });
  }

  protected loadSessions(): void {
    this.sessionsError.set(null);
    this.account.sessions().subscribe({
      next: (list) => this.sessions.set(list),
      error: (err: unknown) => this.sessionsError.set(toApiError(err).message),
    });
  }

  protected logoutEverywhere(): void {
    if (!confirm('Encerrar todas as sessões, inclusive esta? Você precisará entrar novamente.')) {
      return;
    }
    this.endingSessions.set(true);
    this.account.logoutEverywhere().subscribe({
      next: () => {
        this.toast.success('Todas as sessões foram encerradas.');
        this.auth.endSession();
      },
      error: (err: unknown) => {
        this.endingSessions.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected exportData(): void {
    this.exporting.set(true);
    this.account.exportData().subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `assistente-cg-dados-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.exporting.set(false);
        this.toast.success('Exportação concluída.');
      },
      error: (err: unknown) => {
        this.exporting.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected cancelDelete(): void {
    this.confirmingDelete.set(false);
    this.deleteForm.reset();
    this.deleteError.set(null);
  }

  protected deleteAccount(): void {
    if (this.deleteForm.invalid) {
      this.deleteForm.markAllAsTouched();
      return;
    }
    this.deleting.set(true);
    this.deleteError.set(null);
    this.account.deleteAccount(this.deleteForm.getRawValue().password).subscribe({
      next: () => {
        this.toast.success('Conta e dados excluídos.');
        this.auth.endSession();
      },
      error: (err: unknown) => {
        this.deleting.set(false);
        this.deleteError.set(toApiError(err).message);
      },
    });
  }

  protected describeAgent(ua?: string): string {
    if (!ua) return 'Dispositivo desconhecido';
    const browser = /Firefox\//.test(ua)
      ? 'Firefox'
      : /Edg\//.test(ua)
        ? 'Edge'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Navegador';
    const os = /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS/.test(ua)
            ? 'macOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : '';
    return os ? `${browser} · ${os}` : browser;
  }
}
