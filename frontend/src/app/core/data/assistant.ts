import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

// ---------- Assistente com IA ----------
export interface AssistantStatus {
  configured: boolean;
  model?: string | null;
  provider: string | null;
  /** O provedor atual aceita imagens anexadas. */
  images?: boolean;
  maxMessagesPerHour: number;
}
export type MessageRole = 'USER' | 'ASSISTANT';
export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  toolsUsed: string[];
  createdAt: string;
}
export type ActionKind = 'CREATE_TASK' | 'PLAN_TASK' | 'SAVE_MEMORY';
export type ActionStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'FAILED';
export interface AssistantAction {
  id: string;
  conversationId?: string | null;
  kind: ActionKind;
  summary: string;
  status: ActionStatus;
  result?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}
export interface ChatReply {
  conversationId: string;
  reply: ChatMessage;
  actions: AssistantAction[];
  truncated: boolean;
  refused: boolean;
}
export interface ConversationSummary {
  id: string;
  title: string;
  lastMessageAt: string;
}
export interface ConversationDetail {
  id: string;
  title: string;
  messages: ChatMessage[];
  actions: AssistantAction[];
}
export type MemoryCategory = 'PREFERENCE' | 'FACT' | 'ROUTINE' | 'CONTEXT' | 'OTHER';
export const MEMORY_CATEGORIES: { value: MemoryCategory; label: string }[] = [
  { value: 'PREFERENCE', label: 'Preferência' },
  { value: 'FACT', label: 'Fato' },
  { value: 'ROUTINE', label: 'Rotina' },
  { value: 'CONTEXT', label: 'Contexto' },
  { value: 'OTHER', label: 'Outro' },
];
export interface AssistantMemory {
  id: string;
  category: MemoryCategory;
  content: string;
  source: 'USER' | 'ASSISTANT';
  createdAt: string;
}
export const ACTION_STATUS: { value: ActionStatus; label: string }[] = [
  { value: 'PENDING', label: 'Aguardando você' },
  { value: 'CONFIRMED', label: 'Confirmada' },
  { value: 'REJECTED', label: 'Recusada' },
  { value: 'FAILED', label: 'Falhou' },
];
/** Nomes amigáveis das ferramentas consultadas (exibidos abaixo da resposta). */
export const TOOL_LABELS: Record<string, string> = {
  get_today: 'painel de hoje',
  list_tasks: 'tarefas',
  get_agenda: 'agenda',
  get_finance_month: 'finanças',
  get_studies: 'estudos',
  get_career: 'carreira',
  get_health: 'saúde',
  get_journal: 'diário',
  list_goals: 'objetivos',
  list_habits: 'hábitos',
  list_decisions: 'decisões',
  get_review: 'revisão',
  get_trends: 'tendências',
  get_patterns: 'padrões',
  list_memories: 'memória',
  propose_task: 'proposta de tarefa',
  propose_plan_task: 'proposta de planejamento',
  propose_memory: 'proposta de memória',
};

@Injectable({ providedIn: 'root' })
export class AssistantApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/assistant';

  status(): Observable<AssistantStatus> {
    return this.http.get<AssistantStatus>(`${this.base}/status`);
  }
  /** image: data URL (JPEG/PNG/WebP/GIF) já reduzida no navegador. */
  chat(message: string, conversationId: string | null, image: string | null = null): Observable<ChatReply> {
    return this.http.post<ChatReply>(`${this.base}/chat`, image ? { message, conversationId, image } : { message, conversationId });
  }
  conversations(): Observable<ConversationSummary[]> {
    return this.http.get<ConversationSummary[]>(`${this.base}/conversations`);
  }
  conversation(id: string): Observable<ConversationDetail> {
    return this.http.get<ConversationDetail>(`${this.base}/conversations/${id}`);
  }
  deleteConversation(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/conversations/${id}`);
  }
  actions(status?: ActionStatus): Observable<AssistantAction[]> {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.http.get<AssistantAction[]>(`${this.base}/actions`, { params });
  }
  confirm(id: string): Observable<AssistantAction> {
    return this.http.post<AssistantAction>(`${this.base}/actions/${id}/confirm`, {});
  }
  reject(id: string): Observable<AssistantAction> {
    return this.http.post<AssistantAction>(`${this.base}/actions/${id}/reject`, {});
  }
  memories(): Observable<AssistantMemory[]> {
    return this.http.get<AssistantMemory[]>(`${this.base}/memories`);
  }
  createMemory(input: { category: MemoryCategory; content: string }): Observable<AssistantMemory> {
    return this.http.post<AssistantMemory>(`${this.base}/memories`, input);
  }
  updateMemory(id: string, input: { category: MemoryCategory; content: string }): Observable<AssistantMemory> {
    return this.http.put<AssistantMemory>(`${this.base}/memories/${id}`, input);
  }
  deleteMemory(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/memories/${id}`);
  }
}

// ---------- Revisão ----------
export type ReviewPeriod = 'WEEK' | 'MONTH';
export interface Review {
  period: ReviewPeriod;
  from: string;
  to: string;
  inProgress: boolean;
  tasks: { completed: number; completedTitles: string[]; created: number; overdueNow: number; openNow: number };
  habits: { name: string; scheduled: number; done: number; percent?: number | null }[];
  agenda: { events: number; eventMinutes: number };
  money: {
    incomeReceived: number;
    expensesPaid: number;
    incomeMonthTotal?: number | null;
    expensesMonthTotal?: number | null;
    overdueBills: number;
  };
  studies: { sessions: number; minutes: number; subjects: string[] };
  health: { workouts: number; workoutMinutes: number; nightsLogged?: number | null; avgSleepHours?: number | null };
  mood: { entries: number; avgMood?: number | null; avgEnergy?: number | null };
  decisions: { decided: number; reviewed: number; reviewDueNow: number };
  goals: { active: number; withoutPlan: number; pastDeadline: number };
  previous: { from: string; to: string; tasksCompleted: number; studyMinutes: number; workouts: number; expensesPaid: number };
  attention: string[];
}

@Injectable({ providedIn: 'root' })
export class ReviewApi {
  private readonly http = inject(HttpClient);

  get(period: ReviewPeriod, date: string): Observable<Review> {
    return this.http.get<Review>('/api/reviews', { params: new HttpParams().set('period', period).set('date', date) });
  }
}
