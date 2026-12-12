import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { SystemApi, SystemStatus } from '../../core/data/system';
import { shortDateTime } from '../../core/ui/time';

/** Saúde do sistema: o que roda sozinho, quando rodou e se algo precisa de atenção. */
@Component({
  selector: 'app-system-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel body">
      @if (error()) {
        <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
      } @else if (!status()) {
        <div class="skeleton" style="height: 80px"></div>
      } @else {
        @let s = status()!;
        <p class="verdict" [class.warn]="problems().length > 0">
          @if (problems().length) { {{ problems().length === 1 ? 'Um ponto precisa' : problems().length + ' pontos precisam' }} de atenção. }
          @else { Tudo funcionando. Nada para fazer. }
        </p>
        @if (problems().length) {
          <ul class="problems">@for (p of problems(); track p) { <li>{{ p }}</li> }</ul>
        }
        <dl class="facts">
          <div><dt>Assistente com IA</dt>
            <dd>@if (s.ai.configured) { {{ s.ai.provider }} · {{ s.ai.model }}
                @if (s.ai.autoSwitched) { <span class="muted">(trocado sozinho; o configurado era {{ s.ai.configuredModel }})</span> } }
              @else { <span class="muted">desligado</span> }</dd></div>
          <div><dt>Rotinas automáticas</dt>
            <dd>{{ s.cron.lastRunAt ? 'última execução ' + when(s.cron.lastRunAt) : 'ainda não rodaram' }}</dd></div>
          <div><dt>Espaço do banco</dt>
            <dd>{{ s.storage.dbBytes === null ? '—' : mb(s.storage.dbBytes) + ' de ' + mb(s.storage.dbLimitBytes) + ' (' + pct() + '%)' }}
              · {{ s.storage.images }} {{ s.storage.images === 1 ? 'imagem' : 'imagens' }}</dd></div>
          <div><dt>Notificações / Telegram</dt>
            <dd>{{ s.push.configured ? 'ativas' : 'desligadas' }} / {{ s.telegram.configured ? 'ativo' : 'desligado' }}</dd></div>
        </dl>
        @if (s.jobs.length) {
          <ul class="rows">
            @for (j of s.jobs; track j.job) {
              <li><span class="dot" [class.bad]="!j.ok" aria-hidden="true"></span>
                <span class="grow">{{ j.label }}</span>
                <span class="meta">@if (j.ok) { ok {{ when(j.lastOkAt) }} } @else { falhou {{ j.failures }}× · {{ when(j.lastErrorAt) }} }</span></li>
            }
          </ul>
        }
        <p class="small muted">Se algo falhar três vezes seguidas, a primeira conta criada recebe um aviso no celular e no Telegram.</p>
      }
    </div>
  `,
  styles: `
    .verdict { font-weight: 600; margin-bottom: var(--space-3); }
    .verdict.warn { color: var(--danger, #c0392b); }
    .problems { margin: 0 0 var(--space-3); padding-left: 20px; display: grid; gap: 4px; }
    .facts { display: grid; gap: var(--space-2); margin: 0 0 var(--space-3); }
    .facts div { display: grid; grid-template-columns: minmax(140px, 200px) 1fr; gap: var(--space-3); }
    .facts dt { color: var(--text-3); font-size: 13px; }
    .facts dd { margin: 0; overflow-wrap: anywhere; }
    @media (max-width: 520px) { .facts div { grid-template-columns: 1fr; gap: 2px; } }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--success, #24785a); flex: none; }
    .dot.bad { background: var(--danger, #c0392b); }
    .rows li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    .muted { color: var(--text-3); }
  `,
})
export class SystemStatusComponent implements OnInit {
  private readonly api = inject(SystemApi);
  private readonly auth = inject(AuthService);

  protected readonly status = signal<SystemStatus | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly pct = computed(() => {
    const s = this.status()?.storage;
    return s?.dbBytes == null ? 0 : Math.round((s.dbBytes / s.dbLimitBytes) * 100);
  });
  protected readonly problems = computed(() => {
    const s = this.status();
    if (!s) return [];
    const out: string[] = [];
    if (!s.ai.configured) out.push('O assistente com IA está desligado (falta a chave GROQ_API_KEY no servidor).');
    if (!s.cron.healthy) out.push('As rotinas automáticas não rodam há mais de 30 minutos.');
    for (const j of s.jobs) if (!j.ok) out.push(`"${j.label}" falhou ${j.failures} vez(es) seguida(s).`);
    if (this.pct() >= 80) out.push('O banco está com mais de 80% do espaço usado: apague imagens ou conversas antigas.');
    return out;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.status().subscribe({ next: (s) => this.status.set(s), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected when(iso: string | null): string {
    return iso ? shortDateTime(iso, this.auth.user()?.timezone ?? 'America/Sao_Paulo') : '—';
  }

  protected mb(bytes: number): string {
    return bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;
  }
}
