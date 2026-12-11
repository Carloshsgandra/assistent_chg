import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { FinKind } from './finance';

export interface WeekPoint {
  weekStart: string;
  tasksCompleted: number;
  studyMinutes: number;
  workouts: number;
  avgSleepHours: number | null;
  avgMood: number | null;
  avgEnergy: number | null;
  expensesPaid: number;
  incomeReceived: number;
}

export interface Trends {
  from: string;
  to: string;
  weeks: WeekPoint[];
}

export interface FinanceReport {
  months: string[];
  expenses: number[];
  incomes: number[];
  categories: { category: string; values: number[]; total: number }[];
}

export interface PatternGroup {
  label: string;
  days: number;
  average: number;
}

export interface Pattern {
  key: string;
  title: string;
  metric: string;
  withCondition: PatternGroup;
  withoutCondition: PatternGroup;
  difference: number;
}

export interface Patterns {
  from: string;
  to: string;
  minDaysPerGroup: number;
  found: Pattern[];
  insufficient: string[];
  note: string;
}

export interface ImportPreviewRow {
  line: number;
  date: string | null;
  description: string | null;
  amount: number | null;
  kind: FinKind | null;
  duplicate: boolean;
  error: string | null;
}

export interface ImportPreview {
  headers: string[];
  dateColumn: number;
  descriptionColumn: number;
  amountColumn: number;
  rows: ImportPreviewRow[];
  valid: number;
  duplicates: number;
  invalid: number;
  truncated: boolean;
}

export interface ImportPreviewRequest {
  content: string;
  dateColumn?: number | null;
  descriptionColumn?: number | null;
  amountColumn?: number | null;
  positiveIsExpense: boolean;
}

export interface ImportRequest {
  rows: { date: string; description: string; amount: number; kind: FinKind }[];
  expenseCategoryId: string | null;
  incomeCategoryId: string | null;
}

@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly http = inject(HttpClient);

  trends(weeks: number): Observable<Trends> {
    return this.http.get<Trends>('/api/reports/trends', { params: { weeks } });
  }

  finance(months: number): Observable<FinanceReport> {
    return this.http.get<FinanceReport>('/api/reports/finance', { params: { months } });
  }

  patterns(days: number): Observable<Patterns> {
    return this.http.get<Patterns>('/api/reports/patterns', { params: { days } });
  }

  importPreview(body: ImportPreviewRequest): Observable<ImportPreview> {
    return this.http.post<ImportPreview>('/api/finance/import/preview', body);
  }

  importRows(body: ImportRequest): Observable<{ created: number; skippedDuplicates: number }> {
    return this.http.post<{ created: number; skippedDuplicates: number }>('/api/finance/import', body);
  }
}

/** Lê um arquivo de texto; se UTF-8 gerar caracteres inválidos, tenta Windows-1252 (comum em bancos brasileiros). */
export async function readTextFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buffer);
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buffer) : utf8;
}
