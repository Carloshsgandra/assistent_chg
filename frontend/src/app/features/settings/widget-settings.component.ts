import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { FinanceApi, ShortcutKey } from '../../core/data/finance';
import { ToastService } from '../../core/ui/toast.service';
import { shortDateTime } from '../../core/ui/time';

/** Chaves e instalação do widget do iPhone (app Scriptable). */
@Component({
  selector: 'app-widget-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel body">
      @if (error()) {
        <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
      }
      <ol>
        <li>Instale o app gratuito <strong>Scriptable</strong> na App Store.</li>
        <li>Toque em <em>Copiar script</em>, abra o Scriptable, toque em <strong>+</strong>, cole e dê o nome <strong>Assistente CG</strong>.</li>
        <li>Toque em <em>Gerar chave</em>, copie a chave, rode o script (▶) e cole quando ele pedir.</li>
        <li>Na Tela de Início, adicione um widget do Scriptable (médio) e escolha o script <strong>Assistente CG</strong>.</li>
      </ol>

      <div class="actions">
        <button type="button" class="btn secondary" (click)="copy(script()!)" [disabled]="!script()">Copiar script</button>
        <button type="button" class="btn primary" (click)="create()" [disabled]="busy()">Gerar chave</button>
      </div>

      @if (newKey(); as key) {
        <p>Copie agora: a chave não será mostrada de novo.</p>
        <p class="code">{{ key }}</p>
        <button type="button" class="btn secondary sm" (click)="copy(key)">Copiar chave</button>
      }
      @if (manual(); as text) {
        <p>A cópia automática foi bloqueada. Selecione e copie:</p>
        <textarea readonly rows="4" [value]="text" (focus)="$any($event.target).select()"></textarea>
      }

      <ul>
        @for (k of keys(); track k.id) {
          <li>
            <span><strong>{{ k.name }}</strong> <small class="muted">criada {{ when(k.createdAt) }} · {{ k.lastUsedAt ? 'usada ' + when(k.lastUsedAt) : 'nunca usada' }}</small></span>
            <button type="button" class="btn ghost sm" (click)="revoke(k)">Revogar</button>
          </li>
        }
      </ul>
      <p class="muted"><small>A chave só lança gastos e entradas e lê os totais do mês. Se perder o celular, revogue aqui: trocar a senha não a revoga.</small></p>
    </div>
  `,
  styles: `
    ol { padding-left: 20px; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-bottom: var(--space-3); }
    .code { font-family: var(--font-mono, monospace); font-weight: 700; overflow-wrap: anywhere; user-select: all; }
    textarea { width: 100%; }
    ul { list-style: none; padding: 0; }
    li { margin-bottom: var(--space-2); }
    ul li { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); }
  `,
})
export class WidgetSettingsComponent {
  private readonly api = inject(FinanceApi);
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  protected readonly keys = signal<ShortcutKey[]>([]);
  protected readonly newKey = signal<string | null>(null);
  protected readonly manual = signal<string | null>(null);
  protected readonly script = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly when = (iso: string) => shortDateTime(iso, this.auth.user()?.timezone ?? 'America/Sao_Paulo');

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.shortcutKeys().subscribe({
      next: (k) => this.keys.set(k),
      error: (e: unknown) => this.error.set(toApiError(e).message),
    });
    // Carregado antes do toque: o Safari só permite copiar durante o gesto do usuário.
    this.http.get('/widget/assistente-cg.js', { responseType: 'text' }).subscribe({
      next: (s) => this.script.set(s.replace('__BASE_URL__', location.origin)),
      error: () => this.error.set('Não foi possível carregar o script do widget.'),
    });
  }

  protected copy(text: string): void {
    this.manual.set(null);
    const fallback = () => this.manual.set(text);
    if (!navigator.clipboard) return fallback();
    navigator.clipboard.writeText(text).then(() => this.toast.success('Copiado.'), fallback);
  }

  protected create(): void {
    this.busy.set(true);
    this.api.createShortcutKey('iPhone').subscribe({
      next: (k) => {
        this.busy.set(false);
        this.newKey.set(k.key);
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(e).message);
      },
    });
  }

  protected revoke(key: ShortcutKey): void {
    if (!confirm(`Revogar a chave “${key.name}”? O widget que a usa para de funcionar.`)) return;
    this.api.revokeShortcutKey(key.id).subscribe({
      next: () => {
        this.newKey.set(null);
        this.load();
      },
      error: (e: unknown) => this.toast.error(toApiError(e).message),
    });
  }
}
