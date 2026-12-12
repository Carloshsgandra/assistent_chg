import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

// ---------- Saúde ----------
export type WorkoutKind = 'STRENGTH' | 'CARDIO' | 'MOBILITY' | 'SPORT' | 'WALK' | 'OTHER';
export const WORKOUT_KINDS: { value: WorkoutKind; label: string }[] = [
  { value: 'STRENGTH', label: 'Musculação / força' },
  { value: 'CARDIO', label: 'Cardio' },
  { value: 'WALK', label: 'Caminhada' },
  { value: 'SPORT', label: 'Esporte' },
  { value: 'MOBILITY', label: 'Alongamento / mobilidade' },
  { value: 'OTHER', label: 'Outro' },
];
export interface HealthSettings {
  weeklyWorkoutTarget?: number | null;
  sleepTargetHours?: number | null;
}
export interface Workout {
  id: string;
  date: string;
  kind: WorkoutKind;
  minutes: number;
  intensity?: number | null;
  notes?: string | null;
}
export interface SleepLog {
  id: string;
  date: string;
  hours: number;
  quality?: number | null;
  notes?: string | null;
}
export interface HealthOverview {
  settings: HealthSettings;
  weekStart: string;
  workoutsThisWeek: number;
  minutesThisWeek: number;
  avgSleep7?: number | null;
  nightsLogged7: number;
  weeks: { weekStart: string; workouts: number; minutes: number; avgSleep?: number | null }[];
  recentWorkouts: Workout[];
  recentSleep: SleepLog[];
}

// ---------- Diário ----------
export type JournalKind = 'DAILY' | 'REFLECTION' | 'GRATITUDE' | 'LEARNING' | 'PROBLEM' | 'IDEA';
export const JOURNAL_KINDS: { value: JournalKind; label: string }[] = [
  { value: 'DAILY', label: 'Registro do dia' },
  { value: 'REFLECTION', label: 'Reflexão' },
  { value: 'GRATITUDE', label: 'Gratidão' },
  { value: 'LEARNING', label: 'Aprendizado' },
  { value: 'PROBLEM', label: 'Problema' },
  { value: 'IDEA', label: 'Ideia' },
];
export const MOODS = ['', 'Muito mal', 'Mal', 'Neutro', 'Bem', 'Muito bem'];
export interface JournalEntry {
  id: string;
  date: string;
  kind: JournalKind;
  title?: string | null;
  content: string;
  mood?: number | null;
  energy?: number | null;
}
export type JournalInput = Omit<JournalEntry, 'id'>;
export interface JournalInsights {
  entries30: number;
  avgMood30?: number | null;
  avgEnergy30?: number | null;
  days: { date: string; mood?: number | null; energy?: number | null }[];
}

// ---------- Decisões ----------
export type DecisionStatus = 'OPEN' | 'DECIDED' | 'REVIEWED';
export const DECISION_STATUS: { value: DecisionStatus; label: string }[] = [
  { value: 'OPEN', label: 'Em aberto' },
  { value: 'DECIDED', label: 'Decidida' },
  { value: 'REVIEWED', label: 'Revisada' },
];
export interface Decision {
  id: string;
  title: string;
  context?: string | null;
  problem?: string | null;
  alternatives?: string | null;
  decision?: string | null;
  justification?: string | null;
  status: DecisionStatus;
  decidedOn?: string | null;
  reviewDate?: string | null;
  outcome?: string | null;
  lessons?: string | null;
  goalId?: string | null;
  reviewDue: boolean;
}
export type DecisionInput = Omit<Decision, 'id' | 'reviewDue'>;

@Injectable({ providedIn: 'root' })
export class HealthApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/health';

  overview(): Observable<HealthOverview> {
    return this.http.get<HealthOverview>(`${this.base}/overview`);
  }
  saveSettings(s: HealthSettings): Observable<HealthSettings> {
    return this.http.put<HealthSettings>(`${this.base}/settings`, s);
  }
  workouts(from: string, to: string): Observable<Workout[]> {
    return this.http.get<Workout[]>(`${this.base}/workouts`, { params: new HttpParams().set('from', from).set('to', to) });
  }
  createWorkout(input: Omit<Workout, 'id'>): Observable<Workout> {
    return this.http.post<Workout>(`${this.base}/workouts`, input);
  }
  deleteWorkout(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/workouts/${id}`);
  }
  saveSleep(input: Omit<SleepLog, 'id'>): Observable<SleepLog> {
    return this.http.put<SleepLog>(`${this.base}/sleep`, input);
  }
  deleteSleep(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/sleep/${id}`);
  }
  body(): Observable<BodyMeasurement[]> {
    return this.http.get<BodyMeasurement[]>(`${this.base}/body`);
  }
  saveBody(input: Omit<BodyMeasurement, 'id'>): Observable<BodyMeasurement> {
    return this.http.put<BodyMeasurement>(`${this.base}/body`, input);
  }
  deleteBody(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/body/${id}`);
  }
}

// ---------- Acompanhamento físico ----------
export interface BodyMeasurement {
  id: string;
  date: string;
  weight?: number | null;
  bodyFat?: number | null;
  waist?: number | null;
  hip?: number | null;
  chest?: number | null;
  arm?: number | null;
  thigh?: number | null;
  notes?: string | null;
}
export type BodyKey = 'weight' | 'bodyFat' | 'waist' | 'hip' | 'chest' | 'arm' | 'thigh';
export const BODY_FIELDS: { key: BodyKey; label: string; unit: string; min: number; max: number }[] = [
  { key: 'weight', label: 'Peso', unit: 'kg', min: 20, max: 400 },
  { key: 'bodyFat', label: 'Gordura', unit: '%', min: 1, max: 70 },
  { key: 'waist', label: 'Cintura', unit: 'cm', min: 30, max: 250 },
  { key: 'hip', label: 'Quadril', unit: 'cm', min: 30, max: 250 },
  { key: 'chest', label: 'Peito', unit: 'cm', min: 30, max: 250 },
  { key: 'arm', label: 'Braço', unit: 'cm', min: 10, max: 100 },
  { key: 'thigh', label: 'Coxa', unit: 'cm', min: 20, max: 150 },
];

// ---------- Foco (pomodoro) ----------
export interface FocusSession {
  id: string;
  date: string;
  minutes: number;
  label?: string | null;
  taskId?: string | null;
  taskTitle?: string | null;
  subjectId?: string | null;
  subjectName?: string | null;
  createdAt: string;
}
export interface FocusSummary {
  today: { sessions: number; minutes: number };
  week: { sessions: number; minutes: number };
  days: { date: string; sessions: number; minutes: number }[];
  recent: FocusSession[];
}

@Injectable({ providedIn: 'root' })
export class FocusApi {
  private readonly http = inject(HttpClient);

  summary(): Observable<FocusSummary> {
    return this.http.get<FocusSummary>('/api/focus/summary');
  }
  record(input: { minutes: number; label?: string | null; taskId?: string | null; subjectId?: string | null }):
    Observable<FocusSession> {
    return this.http.post<FocusSession>('/api/focus/sessions', input);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`/api/focus/sessions/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class JournalApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/journal';

  list(filter: { kind?: string; q?: string }): Observable<JournalEntry[]> {
    let params = new HttpParams();
    if (filter.kind) params = params.set('kind', filter.kind);
    if (filter.q) params = params.set('q', filter.q);
    return this.http.get<JournalEntry[]>(`${this.base}/entries`, { params });
  }
  insights(): Observable<JournalInsights> {
    return this.http.get<JournalInsights>(`${this.base}/insights`);
  }
  create(input: JournalInput): Observable<JournalEntry> {
    return this.http.post<JournalEntry>(`${this.base}/entries`, input);
  }
  update(id: string, input: JournalInput): Observable<JournalEntry> {
    return this.http.put<JournalEntry>(`${this.base}/entries/${id}`, input);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/entries/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class DecisionApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/decisions';

  list(): Observable<Decision[]> {
    return this.http.get<Decision[]>(this.base);
  }
  create(input: DecisionInput): Observable<Decision> {
    return this.http.post<Decision>(this.base, input);
  }
  update(id: string, input: DecisionInput): Observable<Decision> {
    return this.http.put<Decision>(`${this.base}/${id}`, input);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`);
  }
}
