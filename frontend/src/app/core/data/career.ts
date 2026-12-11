import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export type SkillKind = 'TECHNICAL' | 'BEHAVIORAL';
export type EntryKind = 'PROJECT' | 'CERTIFICATION' | 'COURSE' | 'EXPERIENCE' | 'ACHIEVEMENT' | 'INTERVIEW';
export type EntryStatus = 'PLANNED' | 'IN_PROGRESS' | 'DONE';
export type SalaryKind = 'ACTUAL' | 'TARGET';

export const SKILL_LEVELS = ['', 'Iniciante', 'Básico', 'Intermediário', 'Avançado', 'Referência'];
export const ENTRY_KINDS: { value: EntryKind; label: string }[] = [
  { value: 'PROJECT', label: 'Projeto' },
  { value: 'CERTIFICATION', label: 'Certificação' },
  { value: 'COURSE', label: 'Curso' },
  { value: 'EXPERIENCE', label: 'Experiência profissional' },
  { value: 'ACHIEVEMENT', label: 'Conquista' },
  { value: 'INTERVIEW', label: 'Preparação para entrevista' },
];
export const ENTRY_STATUS: { value: EntryStatus; label: string }[] = [
  { value: 'PLANNED', label: 'Planejado' },
  { value: 'IN_PROGRESS', label: 'Em andamento' },
  { value: 'DONE', label: 'Concluído' },
];

export interface Skill {
  id: string;
  name: string;
  kind: SkillKind;
  level: number;
  targetLevel: number;
  assessedOn: string;
  notes?: string | null;
  history: { date: string; level: number }[];
}
export interface SkillInput {
  name: string;
  kind: SkillKind;
  level: number;
  targetLevel: number;
  notes: string | null;
}

export interface CareerEntry {
  id: string;
  kind: EntryKind;
  title: string;
  organization?: string | null;
  status: EntryStatus;
  startDate?: string | null;
  endDate?: string | null;
  url?: string | null;
  description?: string | null;
  portfolio: boolean;
}
export type EntryInput = Omit<CareerEntry, 'id'>;

export interface Salary {
  id: string;
  date: string;
  amount: number;
  kind: SalaryKind;
  note?: string | null;
}
export type SalaryInput = Omit<Salary, 'id'>;

export interface CareerOverview {
  skills: number;
  skillsAtTarget: number;
  biggestGaps: Skill[];
  projectsDone: number;
  certifications: number;
  portfolioItems: number;
  inProgress: CareerEntry[];
  currentSalary?: Salary | null;
  targetSalary?: Salary | null;
  gapToTarget?: number | null;
}

@Injectable({ providedIn: 'root' })
export class CareerApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/career';

  overview(): Observable<CareerOverview> {
    return this.http.get<CareerOverview>(`${this.base}/overview`);
  }
  skills(): Observable<Skill[]> {
    return this.http.get<Skill[]>(`${this.base}/skills`);
  }
  createSkill(input: SkillInput): Observable<Skill> {
    return this.http.post<Skill>(`${this.base}/skills`, input);
  }
  updateSkill(id: string, input: SkillInput): Observable<Skill> {
    return this.http.put<Skill>(`${this.base}/skills/${id}`, input);
  }
  deleteSkill(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/skills/${id}`);
  }
  entries(): Observable<CareerEntry[]> {
    return this.http.get<CareerEntry[]>(`${this.base}/entries`);
  }
  createEntry(input: EntryInput): Observable<CareerEntry> {
    return this.http.post<CareerEntry>(`${this.base}/entries`, input);
  }
  updateEntry(id: string, input: EntryInput): Observable<CareerEntry> {
    return this.http.put<CareerEntry>(`${this.base}/entries/${id}`, input);
  }
  deleteEntry(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/entries/${id}`);
  }
  salaries(): Observable<Salary[]> {
    return this.http.get<Salary[]>(`${this.base}/salaries`);
  }
  createSalary(input: SalaryInput): Observable<Salary> {
    return this.http.post<Salary>(`${this.base}/salaries`, input);
  }
  deleteSalary(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/salaries/${id}`);
  }
}
