import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { toApiError } from '../../core/api/api-error';
import {
  ACTION_STATUS,
  ActionStatus,
  AssistantAction,
  AssistantApi,
  AssistantMemory,
  AssistantStatus,
  ChatMessage,
  ConversationSummary,
  MEMORY_CATEGORIES,
  MemoryCategory,
  TOOL_LABELS,
} from '../../core/data/assistant';
import { optionLabel } from '../../core/data/labels';
import { ToastService } from '../../core/ui/toast.service';

type Tab = 'conversa' | 'acoes' | 'memoria';
const TABS: { id: Tab; label: string }[] = [
  { id: 'conversa', label: 'Conversa' },
  { id: 'acoes', label: 'Ações propostas' },
  { id: 'memoria', label: 'Memória' },
];
const SUGGESTIONS = [
  'O que é mais importante para eu fazer hoje?',
  'Monte um plano realista para minha semana com o que já está na agenda.',
  'Como foi minha semana? Separe fatos de interpretação.',
  'Como estão minhas finanças este mês?',
];

@Component({
  selector: 'app-assistant',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page wide' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Assistente</p>
        <h1 class="display">Assistente com IA</h1>
        <p class="lead">Consulta seus dados reais para responder. Não cria nem altera nada sozinho: tudo que ele propõe espera sua confirmação.</p>
      </div>
    </header>

    <nav class="tabs bar" role="tablist" aria-label="Seções do assistente">
      @for (t of tabs; track t.id) {
        <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" (click)="go(t.id)">
          {{ t.label }}@if (t.id === 'acoes' && pendingCount() > 0) { <span class="count">{{ pendingCount() }}</span> }
        </button>
      }
    </nav>

    @if (status() === null) {
      <div class="skeleton"></div>
    } @else {
      @switch (tab()) {
        @case ('conversa') {
          @if (!status()!.configured) {
            <div class="empty">
              <strong>Assistente desativado neste servidor.</strong>
              <p>Para ativar, defina no backend o segredo <code>GROQ_API_KEY</code> (gratuito, em console.groq.com) ou <code>ANTHROPIC_API_KEY</code>. A chave nunca vai para o navegador nem para o repositório. O restante do sistema funciona sem ela.</p>
            </div>
          } @else {
            <div class="chat-layout">
              <aside class="panel convs" aria-label="Conversas">
                <button type="button" class="btn primary sm" (click)="newConversation()">Nova conversa</button>
                @if (conversations().length === 0) { <p class="small muted">Nenhuma conversa ainda.</p> }
                <ul>
                  @for (c of conversations(); track c.id) {
                    <li [class.on]="c.id === conversationId()">
                      <button type="button" class="conv" (click)="open(c.id)">{{ c.title }}</button>
                      <button type="button" class="btn ghost sm icon-x" (click)="removeConversation(c)" [attr.aria-label]="'Excluir conversa ' + c.title">×</button>
                    </li>
                  }
                </ul>
              </aside>

              <section class="panel chat" aria-label="Conversa">
                <div class="messages" #scroller aria-live="polite">
                  @if (messages().length === 0) {
                    <div class="intro">
                      <p class="small muted">Sugestões:</p>
                      @for (s of suggestions; track s) {
                        <button type="button" class="btn ghost sm suggestion" (click)="useSuggestion(s)">{{ s }}</button>
                      }
                    </div>
                  }
                  @for (m of messages(); track m.id) {
                    <article class="msg" [class.user]="m.role === 'USER'">
                      @if (localImages()[m.id]; as src) { <img class="attached" [src]="src" alt="Imagem enviada" /> }
                      <p class="text">{{ m.content }}</p>
                      @if (m.toolsUsed.length) { <p class="tools">Consultou: {{ toolNames(m.toolsUsed) }}</p> }
                    </article>
                  }
                  @if (sending()) { <article class="msg pending"><p class="text muted">Consultando seus dados e pensando… isso pode levar até um minuto.</p></article> }
                </div>

                @if (conversationActions().length) {
                  <div class="inline-actions">
                    @for (a of conversationActions(); track a.id) {
                      <div class="action-row">
                        <span class="grow">{{ a.summary }}</span>
                        @if (a.status === 'PENDING') {
                          <button type="button" class="btn ghost sm" (click)="reject(a)" [disabled]="busyAction() === a.id">Recusar</button>
                          <button type="button" class="btn primary sm" (click)="confirm(a)" [disabled]="busyAction() === a.id">Confirmar</button>
                        } @else {
                          <span class="chip" [class.danger]="a.status === 'FAILED'">{{ actionStatus(a.status) }}</span>
                        }
                      </div>
                    }
                  </div>
                }

                @if (chatError()) { <p class="form-alert" role="alert">{{ chatError() }}</p> }
                @if (image(); as img) {
                  <div class="preview">
                    <img [src]="img" alt="Imagem anexada" />
                    <span class="small muted grow">Imagem anexada</span>
                    <button type="button" class="btn ghost sm" (click)="image.set(null)">Remover</button>
                  </div>
                }
                <form class="composer" [formGroup]="chatForm" (ngSubmit)="send()" novalidate>
                  @if (status()!.images) {
                    <input #picker type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="sr-only" id="as-img"
                      (change)="onPick($event)" />
                    <label for="as-img" class="btn ghost attach" title="Anexar imagem" aria-label="Anexar imagem">
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.5l-8.5 8.5a6 6 0 01-8.5-8.5l9-9a4 4 0 015.7 5.7l-9 9a2 2 0 01-2.8-2.8l8.5-8.5"/></svg>
                    </label>
                  }
                  <label for="as-msg" class="sr-only">Mensagem</label>
                  <textarea id="as-msg" formControlName="message" maxlength="4000" rows="2"
                    placeholder="Pergunte sobre sua agenda, tarefas, finanças, estudos…" (keydown.enter)="onEnter($event)"></textarea>
                  <button type="submit" class="btn primary" [disabled]="sending() || (chatForm.invalid && !image())">Enviar</button>
                </form>
                <p class="small muted notice">Os dados que o assistente consultar para responder são enviados ao provedor de IA ({{ status()!.provider }}). Limite: {{ status()!.maxMessagesPerHour }} mensagens por hora.</p>
              </section>
            </div>
          }
        }
        @case ('acoes') {
          @if (allActions() === null) {
            <div class="skeleton"></div>
          } @else if (allActions()!.length === 0) {
            <div class="empty"><strong>Nenhuma ação proposta.</strong><p>Quando o assistente sugerir criar ou planejar uma tarefa, ou lembrar algo, a proposta aparece aqui para você confirmar ou recusar.</p></div>
          } @else {
            <div class="rows panel">
              @for (a of allActions(); track a.id) {
                <div class="action-row">
                  <span class="grow">{{ a.summary }}@if (a.result) { <span class="meta"> — {{ a.result }}</span> }</span>
                  @if (a.status === 'PENDING') {
                    <button type="button" class="btn ghost sm" (click)="reject(a)" [disabled]="busyAction() === a.id">Recusar</button>
                    <button type="button" class="btn primary sm" (click)="confirm(a)" [disabled]="busyAction() === a.id">Confirmar</button>
                  } @else {
                    <span class="chip" [class.danger]="a.status === 'FAILED'">{{ actionStatus(a.status) }}</span>
                  }
                </div>
              }
            </div>
          }
        }
        @case ('memoria') {
          <section class="panel mem">
            <p class="small muted">Fatos curtos que o assistente leva em conta em toda conversa. Você vê, edita e apaga tudo. Não guarde senhas, documentos ou dados bancários.</p>
            <form class="mem-form" [formGroup]="memForm" (ngSubmit)="saveMemory()" novalidate>
              <label for="mem-cat" class="sr-only">Categoria</label>
              <select id="mem-cat" formControlName="category">@for (c of categories; track c.value) { <option [value]="c.value">{{ c.label }}</option> }</select>
              <label for="mem-content" class="sr-only">Conteúdo</label>
              <input id="mem-content" formControlName="content" maxlength="500" placeholder="Ex.: Prefiro estudar de manhã" />
              <button type="submit" class="btn primary" [disabled]="busy()">{{ editingMemory() ? 'Salvar' : 'Adicionar' }}</button>
              @if (editingMemory()) { <button type="button" class="btn ghost" (click)="cancelMemory()">Cancelar</button> }
            </form>
            @if (memError()) { <p class="form-alert" role="alert">{{ memError() }}</p> }
            @if (memories() === null) {
              <div class="skeleton"></div>
            } @else if (memories()!.length === 0) {
              <p class="small muted">Nada guardado ainda.</p>
            } @else {
              <div class="rows">
                @for (m of memories(); track m.id) {
                  <div class="action-row">
                    <span class="chip">{{ category(m.category) }}</span>
                    <span class="grow">{{ m.content }}@if (m.source === 'ASSISTANT') { <span class="meta"> · proposta pelo assistente</span> }</span>
                    <button type="button" class="btn ghost sm" (click)="editMemory(m)">Editar</button>
                    <button type="button" class="btn ghost sm danger-text" (click)="deleteMemory(m)" [disabled]="busy()">Apagar</button>
                  </div>
                }
              </div>
            }
          </section>
        }
      }
    }
  `,
  styles: `
    :host.wide { max-width: 1180px; }
    .bar { margin-bottom: var(--space-5); width: fit-content; }
    .chat-layout { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: var(--space-4); align-items: start; }
    @media (max-width: 820px) { .chat-layout { grid-template-columns: minmax(0, 1fr); } }
    .convs { padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-2);
      ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; max-height: 60vh; overflow-y: auto; }
      li { display: flex; align-items: center; border-radius: 6px; &.on { background: var(--surface-2); } }
      .conv { flex: 1; min-width: 0; text-align: left; background: none; border: 0; padding: 6px 8px; font: inherit; font-size: 13px; color: var(--text);
        cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .icon-x { min-width: 26px; } }
    .chat { padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3); min-height: 60vh; }
    .messages { flex: 1; display: flex; flex-direction: column; gap: var(--space-3); max-height: 58vh; overflow-y: auto; padding-right: 4px; }
    .intro { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
    .suggestion { text-align: left; white-space: normal; height: auto; min-height: 30px; padding: 6px 10px; line-height: 1.35; }
    .msg { max-width: 85%; align-self: flex-start; background: var(--surface-2); border-radius: 10px; padding: 10px 14px;
      .text { white-space: pre-wrap; margin: 0; line-height: 1.5; }
      .tools { margin: 6px 0 0; font-size: 12px; color: var(--text-3); }
      &.user { align-self: flex-end; background: var(--accent-soft); } }
    .inline-actions { border-top: 1px solid var(--border); padding-top: var(--space-3); display: flex; flex-direction: column; gap: 6px; }
    .action-row { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; padding: 6px 0;
      .grow { flex: 1; min-width: 200px; } .meta { color: var(--text-3); font-size: 12.5px; } }
    .rows.panel { padding: var(--space-3) var(--space-4); }
    .composer { display: flex; gap: var(--space-2); align-items: flex-end; textarea { flex: 1; min-width: 0; resize: vertical; min-height: 44px; } }
    .attach { padding-inline: 10px; cursor: pointer; }
    .preview { display: flex; align-items: center; gap: var(--space-2); img { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; } }
    .attached { display: block; max-width: min(260px, 100%); max-height: 220px; border-radius: 8px; margin-bottom: 6px; }
    .notice { margin: 0; }
    .mem { padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3); }
    .mem-form { display: flex; gap: var(--space-2); flex-wrap: wrap; input { flex: 1; min-width: 220px; } select { width: auto; } }
    .muted { color: var(--text-3); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `,
})
export class AssistantComponent {
  private readonly api = inject(AssistantApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly aba = input<string>();
  /** Pergunta sugerida vinda de outra tela (ex.: revisão). Só preenche o campo; não envia. */
  readonly pergunta = input<string>();

  protected readonly tabs = TABS;
  protected readonly suggestions = SUGGESTIONS;
  protected readonly categories = MEMORY_CATEGORIES;
  protected readonly tab = computed<Tab>(() => (TABS.some((t) => t.id === this.aba()) ? (this.aba() as Tab) : 'conversa'));

  protected readonly status = signal<AssistantStatus | null>(null);
  protected readonly conversations = signal<ConversationSummary[]>([]);
  protected readonly conversationId = signal<string | null>(null);
  protected readonly messages = signal<ChatMessage[]>([]);
  protected readonly conversationActions = signal<AssistantAction[]>([]);
  protected readonly allActions = signal<AssistantAction[] | null>(null);
  protected readonly pendingCount = signal(0);
  protected readonly memories = signal<AssistantMemory[] | null>(null);
  protected readonly sending = signal(false);
  protected readonly busy = signal(false);
  protected readonly busyAction = signal<string | null>(null);
  protected readonly chatError = signal<string | null>(null);
  protected readonly memError = signal<string | null>(null);
  protected readonly editingMemory = signal<AssistantMemory | null>(null);

  protected readonly chatForm = this.fb.group({ message: ['', [Validators.required, Validators.maxLength(4000)]] });
  /** Imagem anexada à próxima mensagem (data URL já reduzida). */
  protected readonly image = signal<string | null>(null);
  /** Miniaturas das imagens enviadas nesta sessão do navegador (o servidor guarda só a marcação). */
  protected readonly localImages = signal<Record<string, string>>({});
  protected readonly memForm = this.fb.group({
    category: ['PREFERENCE' as MemoryCategory],
    content: ['', [Validators.required, Validators.maxLength(500)]],
  });

  constructor() {
    this.api.status().subscribe({
      next: (s) => {
        this.status.set(s);
        if (s.configured) this.loadConversations();
      },
      error: (e) => this.status.set({ configured: false, provider: null, maxMessagesPerHour: 0, model: toApiError(e).message }),
    });
    this.loadActions();
    this.loadMemories();
    effect(() => {
      const q = this.pergunta();
      if (q) this.chatForm.controls.message.setValue(q.slice(0, 4000));
    });
  }

  protected go(tab: Tab): void {
    void this.router.navigate([], { queryParams: { aba: tab, pergunta: null }, queryParamsHandling: 'merge', replaceUrl: true });
    if (tab === 'acoes') this.loadActions();
  }

  protected toolNames(tools: string[]): string {
    return tools.map((t) => TOOL_LABELS[t] ?? t).join(', ');
  }
  protected actionStatus(s: ActionStatus): string {
    return optionLabel(ACTION_STATUS, s);
  }
  protected category(c: MemoryCategory): string {
    return optionLabel(MEMORY_CATEGORIES, c);
  }

  private loadConversations(): void {
    this.api.conversations().subscribe({ next: (c) => this.conversations.set(c), error: () => this.conversations.set([]) });
  }

  private loadActions(): void {
    this.api.actions().subscribe({
      next: (a) => {
        this.allActions.set(a);
        this.pendingCount.set(a.filter((x) => x.status === 'PENDING').length);
      },
      error: (e) => this.toast.error(toApiError(e).message),
    });
  }

  private loadMemories(): void {
    this.api.memories().subscribe({ next: (m) => this.memories.set(m), error: (e) => this.memError.set(toApiError(e).message) });
  }

  protected newConversation(): void {
    this.conversationId.set(null);
    this.messages.set([]);
    this.conversationActions.set([]);
    this.chatError.set(null);
  }

  protected open(id: string): void {
    this.chatError.set(null);
    this.api.conversation(id).subscribe({
      next: (c) => {
        this.conversationId.set(c.id);
        this.messages.set(c.messages);
        this.conversationActions.set(c.actions);
        this.scrollDown();
      },
      error: (e) => this.toast.error(toApiError(e).message),
    });
  }

  protected removeConversation(c: ConversationSummary): void {
    if (!confirm(`Excluir a conversa "${c.title}"? As mensagens serão apagadas.`)) return;
    this.api.deleteConversation(c.id).subscribe({
      next: () => {
        if (this.conversationId() === c.id) this.newConversation();
        this.loadConversations();
        this.toast.success('Conversa excluída.');
      },
      error: (e) => this.toast.error(toApiError(e).message),
    });
  }

  protected useSuggestion(s: string): void {
    this.chatForm.controls.message.setValue(s);
  }

  protected onEnter(event: Event): void {
    const e = event as KeyboardEvent;
    if (!e.shiftKey) {
      e.preventDefault();
      this.send();
    }
  }

  protected async onPick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      this.chatError.set('Use uma imagem JPG, PNG, WebP ou GIF.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      this.chatError.set('Imagem grande demais (máximo de 20 MB antes de reduzir).');
      return;
    }
    try {
      this.image.set(await shrinkImage(file));
      this.chatError.set(null);
    } catch {
      this.chatError.set('Não consegui ler esta imagem.');
    }
  }

  protected send(): void {
    const text = this.chatForm.controls.message.value.trim();
    const image = this.image();
    if ((!text && !image) || this.sending()) return;
    this.sending.set(true);
    this.chatError.set(null);
    const optimistic: ChatMessage = { id: 'tmp-' + Date.now(), role: 'USER', content: text || (image ? '[imagem]' : ''),
      toolsUsed: [], createdAt: new Date().toISOString() };
    this.messages.update((m) => [...m, optimistic]);
    if (image) this.localImages.update((l) => ({ ...l, [optimistic.id]: image }));
    this.chatForm.reset({ message: '' });
    this.image.set(null);
    this.scrollDown();
    this.api.chat(text, this.conversationId(), image).subscribe({
      next: (r) => {
        const isNew = this.conversationId() !== r.conversationId;
        this.conversationId.set(r.conversationId);
        this.messages.update((m) => [...m, r.reply]);
        if (r.actions.length) {
          this.conversationActions.update((a) => [...a, ...r.actions]);
          this.pendingCount.update((n) => n + r.actions.length);
          this.allActions.set(null);
          this.loadActions();
        }
        if (isNew) this.loadConversations();
        this.sending.set(false);
        this.scrollDown();
      },
      error: (e) => {
        this.messages.update((m) => m.filter((x) => x.id !== optimistic.id));
        this.chatForm.controls.message.setValue(text);
        this.image.set(image);
        this.chatError.set(toApiError(e).message);
        this.sending.set(false);
      },
    });
  }

  protected confirm(a: AssistantAction): void {
    this.resolve(a, this.api.confirm(a.id));
  }
  protected reject(a: AssistantAction): void {
    this.resolve(a, this.api.reject(a.id));
  }

  private resolve(a: AssistantAction, call: ReturnType<AssistantApi['confirm']>): void {
    this.busyAction.set(a.id);
    call.subscribe({
      next: (updated) => {
        const swap = (list: AssistantAction[]) => list.map((x) => (x.id === updated.id ? updated : x));
        this.conversationActions.update(swap);
        this.allActions.update((l) => (l ? swap(l) : l));
        this.pendingCount.update((n) => Math.max(0, n - 1));
        this.busyAction.set(null);
        if (updated.status === 'FAILED') this.toast.error(updated.result ?? 'Não foi possível executar.');
        else if (updated.status === 'CONFIRMED') {
          this.toast.success(updated.result ?? 'Ação confirmada.');
          if (updated.kind === 'SAVE_MEMORY') this.loadMemories();
        }
      },
      error: (e) => {
        this.busyAction.set(null);
        this.toast.error(toApiError(e).message);
        this.loadActions();
      },
    });
  }

  protected editMemory(m: AssistantMemory): void {
    this.editingMemory.set(m);
    this.memForm.setValue({ category: m.category, content: m.content });
  }
  protected cancelMemory(): void {
    this.editingMemory.set(null);
    this.memForm.reset({ category: 'PREFERENCE', content: '' });
    this.memError.set(null);
  }

  protected saveMemory(): void {
    const v = this.memForm.getRawValue();
    if (!v.content.trim()) {
      this.memError.set('Escreva o que deve ser lembrado.');
      return;
    }
    this.busy.set(true);
    const editing = this.editingMemory();
    const call = editing ? this.api.updateMemory(editing.id, v) : this.api.createMemory(v);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        this.cancelMemory();
        this.loadMemories();
      },
      error: (e) => {
        this.busy.set(false);
        this.memError.set(toApiError(e).message);
      },
    });
  }

  protected deleteMemory(m: AssistantMemory): void {
    if (!confirm(`Apagar "${m.content}" da memória do assistente?`)) return;
    this.busy.set(true);
    this.api.deleteMemory(m.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.loadMemories();
      },
      error: (e) => {
        this.busy.set(false);
        this.toast.error(toApiError(e).message);
      },
    });
  }

  private scrollDown(): void {
    setTimeout(() => {
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}

/**
 * Reduz a imagem no navegador antes de enviar (lado maior até 1600 px, JPEG 0,85): fica bem abaixo do limite do
 * servidor e do provedor de IA. GIF animado vira um quadro estático.
 */
async function shrinkImage(file: File, maxSide = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}
