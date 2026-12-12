import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { PushApi, PushConfig, PushDevice, PushSettings } from '../../core/data/push';
import { ToastService } from '../../core/ui/toast.service';
import { shortDateTime } from '../../core/ui/time';

type Support = 'ok' | 'ios-browser' | 'unsupported' | 'insecure';

/** Notificações push neste aparelho. No iPhone só funcionam com o app aberto pela Tela de Início (iOS 16.4+). */
@Component({
  selector: 'app-push-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel body">
      @if (error()) {
        <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
      } @else if (!config()) {
        <div class="skeleton" style="height: 60px"></div>
      } @else {
        @let c = config()!;
        @if (!c.configured) {
          <p class="muted">As notificações ainda não foram ligadas no servidor (faltam as chaves VAPID).</p>
        } @else {
          @switch (support) {
            @case ('ios-browser') {
              <div class="howto">
                <p><strong>No iPhone, as notificações precisam do app na Tela de Início.</strong></p>
                <ol>
                  <li>Abra este site no Safari.</li>
                  <li>Toque em Compartilhar e depois em <em>Adicionar à Tela de Início</em>.</li>
                  <li>Abra o Assistente CG pelo ícone novo e volte a esta tela para ativar.</li>
                </ol>
                <p class="small muted">Precisa do iOS 16.4 ou mais novo.</p>
              </div>
            }
            @case ('unsupported') { <p class="muted">Este navegador não aceita notificações push.</p> }
            @case ('insecure') { <p class="muted">Notificações só funcionam com o site em https.</p> }
            @default {
              @if (permission() === 'denied') {
                <p class="form-alert">As notificações foram bloqueadas para este site. Libere nos ajustes do aparelho
                  (no iPhone: Ajustes › Notificações › Assistente CG) e tente de novo.</p>
              }
              <div class="row">
                @if (thisDevice()) {
                  <span class="chip ok">Ativas neste aparelho</span>
                  <button type="button" class="btn ghost" (click)="test()" [disabled]="busy()">Enviar teste</button>
                  <button type="button" class="btn ghost" (click)="disable()" [disabled]="busy()">Desativar aqui</button>
                } @else {
                  <button type="button" class="btn primary" (click)="enable()" [disabled]="busy() || permission() === 'denied'">
                    Ativar notificações neste aparelho</button>
                }
              </div>
            }
          }

          <div class="prefs">
            <label class="field">Lembrete de compromisso
              <select [value]="c.settings.eventLeadMinutes" (change)="setLead($event)" [disabled]="busy()">
                @for (o of leads; track o.value) { <option [value]="o.value" [selected]="o.value === c.settings.eventLeadMinutes">{{ o.label }}</option> }
              </select>
            </label>
            <label class="check"><input type="checkbox" [checked]="c.settings.daily" (change)="setDaily($event)" [disabled]="busy()" />
              Resumo do dia</label>
            <label class="hour">às
              <select [value]="c.settings.dailyHour" (change)="setHour($event)" [disabled]="busy() || !c.settings.daily" aria-label="Hora do resumo">
                @for (h of hours; track h) { <option [value]="h" [selected]="h === c.settings.dailyHour">{{ h }}h</option> }
              </select>
            </label>
            <label class="check"><input type="checkbox" [checked]="c.settings.evening" (change)="setEvening($event)" [disabled]="busy()" />
              Fechamento do dia</label>
            <label class="hour">às
              <select [value]="c.settings.eveningHour" (change)="setEveningHour($event)" [disabled]="busy() || !c.settings.evening" aria-label="Hora do fechamento do dia">
                @for (h of hours; track h) { <option [value]="h" [selected]="h === c.settings.eveningHour">{{ h }}h</option> }
              </select>
            </label>
          </div>
          <p class="small muted">Fechamento do dia: lembra os hábitos que faltam, convida a escrever no diário e, aos domingos,
            a revisar a semana. Se estiver tudo feito, não chega nada.</p>
          <p class="small muted">O lembrete conta o tempo de deslocamento: com 30 min de ida e aviso de 15 min, ele chega 45 min antes.</p>

          @if (c.devices.length) {
            <h3 class="sub">Aparelhos</h3>
            <ul class="rows">
              @for (d of c.devices; track d.id) {
                <li><span class="grow">{{ d.label || 'Aparelho' }}@if (d.endpoint === endpoint()) { <span class="muted"> (este)</span> }</span>
                  <span class="meta">desde {{ when(d.createdAt) }}</span>
                  <button type="button" class="btn ghost sm" (click)="remove(d)" [attr.aria-label]="'Remover ' + (d.label || 'aparelho')">×</button></li>
              }
            </ul>
          }
        }
      }
    </div>
  `,
  styles: `
    .row { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-bottom: var(--space-4); }
    .chip.ok { background: var(--accent-soft); color: var(--accent); }
    .prefs { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: flex-end; }
    .prefs .field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--text-2); select { width: auto; } }
    .check { display: flex; gap: 8px; align-items: center; min-height: 40px; }
    .hour { display: flex; gap: 6px; align-items: center; min-height: 40px; select { width: auto; } }
    .howto ol { margin: var(--space-2) 0; padding-left: 20px; display: grid; gap: 4px; }
    .sub { font-size: 14px; font-weight: 600; margin: var(--space-4) 0 var(--space-2); }
    .small { margin-top: var(--space-2); }
  `,
})
export class PushSettingsComponent implements OnInit {
  private readonly api = inject(PushApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  protected readonly leads = [
    { value: 0, label: 'Desligado' }, { value: 5, label: '5 min antes' }, { value: 10, label: '10 min antes' },
    { value: 15, label: '15 min antes' }, { value: 30, label: '30 min antes' }, { value: 60, label: '1 hora antes' },
    { value: 120, label: '2 horas antes' },
  ];
  protected readonly hours = Array.from({ length: 24 }, (_, i) => i);
  protected readonly support: Support = detectSupport();
  protected readonly config = signal<PushConfig | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly endpoint = signal<string | null>(null);
  protected readonly permission = signal<NotificationPermission>(
    typeof Notification === 'undefined' ? 'default' : Notification.permission);
  protected readonly thisDevice = computed(() => {
    const e = this.endpoint();
    return !!e && !!this.config()?.devices.some((d) => d.endpoint === e);
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.config().subscribe({ next: (c) => this.config.set(c), error: (e: unknown) => this.error.set(toApiError(e).message) });
    void this.currentSubscription().then((s) => this.endpoint.set(s?.endpoint ?? null));
  }

  protected async enable(): Promise<void> {
    const key = this.config()?.publicKey;
    if (!key) return;
    this.busy.set(true);
    try {
      // Tem que vir direto do toque no botão (exigência do Safari).
      const permission = await Notification.requestPermission();
      this.permission.set(permission);
      if (permission !== 'granted') {
        this.toast.error('Sem permissão, o aparelho não recebe notificações.');
        return;
      }
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(key) });
      this.api.subscribe(sub.toJSON(), deviceLabel()).subscribe({
        next: (c) => {
          this.config.set(c);
          this.endpoint.set(sub.endpoint);
          this.toast.success('Notificações ativadas neste aparelho.');
          this.busy.set(false);
        },
        error: (e: unknown) => {
          this.toast.error(toApiError(e).message);
          this.busy.set(false);
        },
      });
      return;
    } catch {
      this.toast.error('Não consegui ativar as notificações neste aparelho.');
    }
    this.busy.set(false);
  }

  protected async disable(): Promise<void> {
    const sub = await this.currentSubscription();
    if (!sub) return;
    this.busy.set(true);
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => false);
    this.api.unsubscribe(endpoint).subscribe({
      next: () => {
        this.busy.set(false);
        this.endpoint.set(null);
        this.toast.success('Notificações desativadas neste aparelho.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(e).message);
      },
    });
  }

  protected test(): void {
    this.busy.set(true);
    this.api.test().subscribe({
      next: (r) => {
        this.busy.set(false);
        if (r.sent) this.toast.success(`Teste enviado para ${r.sent} aparelho(s).`);
        else this.toast.error('O serviço de notificações recusou o envio. Desative e ative de novo.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(e).message);
      },
    });
  }

  protected remove(d: PushDevice): void {
    if (!confirm(`Parar de enviar notificações para "${d.label || 'aparelho'}"?`)) return;
    this.api.removeDevice(d.id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.error(toApiError(e).message) });
  }

  protected setLead(e: Event): void {
    this.save({ eventLeadMinutes: Number((e.target as HTMLSelectElement).value) });
  }
  protected setDaily(e: Event): void {
    this.save({ daily: (e.target as HTMLInputElement).checked });
  }
  protected setHour(e: Event): void {
    this.save({ dailyHour: Number((e.target as HTMLSelectElement).value) });
  }
  protected setEvening(e: Event): void {
    this.save({ evening: (e.target as HTMLInputElement).checked });
  }
  protected setEveningHour(e: Event): void {
    this.save({ eveningHour: Number((e.target as HTMLSelectElement).value) });
  }

  private save(patch: Partial<PushSettings>): void {
    const c = this.config();
    if (!c) return;
    this.busy.set(true);
    this.api.saveSettings({ ...c.settings, ...patch }).subscribe({
      next: (settings) => {
        this.busy.set(false);
        this.config.set({ ...c, settings });
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(e).message);
      },
    });
  }

  private async currentSubscription(): Promise<PushSubscription | null> {
    if (this.support !== 'ok') return null;
    const reg = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => undefined);
    return (await reg?.pushManager.getSubscription().catch(() => null)) ?? null;
  }

  protected when(iso: string): string {
    return shortDateTime(iso, this.auth.user()?.timezone ?? 'America/Sao_Paulo');
  }
}

function detectSupport(): Support {
  if (!window.isSecureContext) return 'insecure';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return 'ios-browser';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return 'unsupported';
  return 'ok';
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Navegador';
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
