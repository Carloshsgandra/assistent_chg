import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { TelegramApi, TelegramPairing, TelegramStatus } from '../../core/data/telegram';
import { ToastService } from '../../core/ui/toast.service';
import { shortDateTime } from '../../core/ui/time';

@Component({
  selector: 'app-telegram-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel body">
      @if (error()) {
        <p class="form-alert" role="alert">{{ error() }}</p>
      } @else if (!status()) {
        <div class="skeleton" style="height: 60px"></div>
      } @else {
        @let s = status()!;
        @if (!s.configured) {
          <p class="muted">A integração não está ativa neste servidor. Para ativar, crie um bot no &#64;BotFather e defina
            <code>TELEGRAM_BOT_TOKEN</code> no <code>.env</code> do backend.</p>
        } @else if (s.linked) {
          <p>Vinculado{{ s.username ? ' a @' + s.username : '' }} desde {{ when(s.linkedAt) }}.</p>
          <div class="row">
            <label class="check"><input type="checkbox" [checked]="s.notifyDaily" (change)="toggle($event)" [disabled]="busy()" />
              Resumo do dia no Telegram</label>
            <label class="hour">às
              <select [value]="s.dailyHour" (change)="hour($event)" [disabled]="busy() || !s.notifyDaily" aria-label="Hora do resumo">
                @for (h of hours; track h) { <option [value]="h" [selected]="h === s.dailyHour">{{ h }}h</option> }
              </select>
            </label>
          </div>
          <div class="row">
            <label class="check"><input type="checkbox" [checked]="s.backupWeekly" (change)="backup($event)" [disabled]="busy()" />
              Backup semanal neste chat (domingo, no horário do resumo)</label>
            <button type="button" class="btn ghost sm" (click)="backupNow()" [disabled]="busy()">Enviar backup agora</button>
          </div>
          <p class="small muted">O backup é um arquivo com todos os seus dados, guardado fora do servidor. Serve para
            recuperar tudo se algo der errado.</p>
          <p class="small muted">Comandos no chat: /hoje, /tarefas, /nova, /semana, /notificacoes, /sair.
            @if (s.assistantAvailable) { Texto livre vai para o assistente; propostas pedem confirmação por botão. }
            @else { O assistente com IA está desativado; só os comandos funcionam. }</p>
          <div class="actions"><button type="button" class="btn danger" (click)="unlink()" [disabled]="busy()">Desvincular</button></div>
        } @else {
          @if (pairing(); as p) {
            <p>Envie este código ao bot em até 10 minutos (expira {{ when(p.expiresAt) }}):</p>
            <p class="code" aria-label="Código de pareamento">{{ p.code }}</p>
            @if (p.deepLink) {
              <p><a [href]="p.deepLink" target="_blank" rel="noopener">Abrir o bot no Telegram</a> (o código já vai junto) ou envie
                <code>/start {{ p.code }}</code> para &#64;{{ s.botUsername }}.</p>
            } @else {
              <p>Envie <code>/start {{ p.code }}</code> ao seu bot.</p>
            }
            <div class="actions"><button type="button" class="btn ghost" (click)="load()">Já enviei</button></div>
          } @else {
            <p class="muted">Vincule um chat privado para receber o resumo do dia e usar comandos rápidos. Grupos não são aceitos.</p>
            <div class="actions"><button type="button" class="btn primary" (click)="pair()" [disabled]="busy()">Gerar código de pareamento</button></div>
          }
        }
      }
    </div>
  `,
  styles: `
    .row { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: center; margin: var(--space-3) 0; }
    .check { display: flex; gap: 8px; align-items: center; }
    .hour { display: flex; gap: 6px; align-items: center; select { width: auto; } }
    .code { font-family: var(--font-mono, monospace); font-size: 28px; letter-spacing: 4px; font-weight: 700; margin: var(--space-2) 0; }
    .muted { color: var(--text-3); }
  `,
})
export class TelegramSettingsComponent {
  private readonly api = inject(TelegramApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  protected readonly hours = Array.from({ length: 24 }, (_, i) => i);
  protected readonly status = signal<TelegramStatus | null>(null);
  protected readonly pairing = signal<TelegramPairing | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly when = (iso: string | null) => (iso ? shortDateTime(iso, this.auth.user()?.timezone ?? 'America/Sao_Paulo') : '—');

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.status().subscribe({
      next: (s) => {
        this.status.set(s);
        if (s.linked) this.pairing.set(null);
      },
      error: (e) => this.error.set(toApiError(e).message),
    });
  }

  protected pair(): void {
    this.busy.set(true);
    this.api.pairingCode().subscribe({
      next: (p) => { this.pairing.set(p); this.busy.set(false); },
      error: (e) => { this.toast.error(toApiError(e).message); this.busy.set(false); },
    });
  }

  protected toggle(ev: Event): void {
    this.save((ev.target as HTMLInputElement).checked, this.status()!.dailyHour);
  }

  protected hour(ev: Event): void {
    this.save(true, Number((ev.target as HTMLSelectElement).value));
  }

  protected backup(ev: Event): void {
    const s = this.status()!;
    this.save(s.notifyDaily, s.dailyHour, (ev.target as HTMLInputElement).checked);
  }

  protected backupNow(): void {
    this.busy.set(true);
    this.api.backupNow().subscribe({
      next: () => { this.busy.set(false); this.toast.success('Backup enviado para o Telegram.'); },
      error: (e) => { this.toast.error(toApiError(e).message); this.busy.set(false); },
    });
  }

  private save(notify: boolean, hour: number, backup?: boolean): void {
    this.busy.set(true);
    this.api.settings(notify, hour, backup).subscribe({
      next: (s) => { this.status.set(s); this.busy.set(false); this.toast.success('Preferência salva.'); },
      error: (e) => { this.toast.error(toApiError(e).message); this.busy.set(false); this.load(); },
    });
  }

  protected unlink(): void {
    if (!confirm('Desvincular o Telegram? O bot deixa de acessar seus dados até você parear de novo.')) return;
    this.busy.set(true);
    this.api.unlink().subscribe({
      next: () => { this.busy.set(false); this.pairing.set(null); this.toast.success('Telegram desvinculado.'); this.load(); },
      error: (e) => { this.toast.error(toApiError(e).message); this.busy.set(false); },
    });
  }
}
