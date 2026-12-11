import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export type SubjectKind = 'COLLEGE' | 'PROGRAMMING' | 'LANGUAGE' | 'OTHER';
export type AssessmentKind = 'EXAM' | 'ASSIGNMENT' | 'PRESENTATION' | 'PROJECT' | 'OTHER';
export type SessionKind = 'STUDY' | 'PRACTICE' | 'PROJECT' | 'REVIEW';

export const SUBJECT_KINDS: { value: SubjectKind; label: string }[] = [
  { value: 'COLLEGE', label: 'Faculdade' },
  { value: 'PROGRAMMING', label: 'Programação' },
  { value: 'LANGUAGE', label: 'Idioma' },
  { value: 'OTHER', label: 'Outro' },
];
export const ASSESSMENT_KINDS: { value: AssessmentKind; label: string }[] = [
  { value: 'EXAM', label: 'Prova' },
  { value: 'ASSIGNMENT', label: 'Trabalho / lista' },
  { value: 'PRESENTATION', label: 'Apresentação' },
  { value: 'PROJECT', label: 'Projeto' },
  { value: 'OTHER', label: 'Outra entrega' },
];
export const SESSION_KINDS: { value: SessionKind; label: string }[] = [
  { value: 'STUDY', label: 'Estudo' },
  { value: 'PRACTICE', label: 'Exercícios' },
  { value: 'PROJECT', label: 'Projeto prático' },
  { value: 'REVIEW', label: 'Revisão' },
];

export const LEVELS = ['Não avaliado', 'Iniciante', 'Básico', 'Intermediário', 'Avançado', 'Domínio'];

export interface Subject {
  id: string;
  name: string;
  kind: SubjectKind;
  term?: string | null;
  teacher?: string | null;
  weeklyGoalMinutes?: number | null;
  level?: number | null;
  targetLevel?: number | null;
  archived: boolean;
  notes?: string | null;
}
export type SubjectInput = Omit<Subject, 'id'>;

export interface Assessment {
  id: string;
  subjectId: string;
  subjectName: string;
  kind: AssessmentKind;
  title: string;
  dueDate: string;
  weight?: number | null;
  grade?: number | null;
  maxGrade?: number | null;
  done: boolean;
  notes?: string | null;
  overdue: boolean;
}
export type AssessmentInput = Omit<Assessment, 'id' | 'subjectName' | 'overdue'>;

export interface StudySession {
  id: string;
  subjectId: string;
  subjectName: string;
  date: string;
  minutes: number;
  kind: SessionKind;
  content: string;
  notes?: string | null;
  pendingReviews: number;
}
export interface SessionInput {
  subjectId: string;
  date: string | null;
  minutes: number;
  kind: SessionKind;
  content: string;
  notes: string | null;
  scheduleReviews: boolean;
}

export interface Review {
  id: string;
  sessionId: string;
  subjectId: string;
  subjectName: string;
  content: string;
  dueDate: string;
  overdue: boolean;
}

export interface Material {
  id: string;
  subjectId: string;
  title: string;
  url?: string | null;
  notes?: string | null;
}
export type MaterialInput = Omit<Material, 'id'>;

export interface SubjectStats {
  subject: Subject;
  minutesThisWeek: number;
  weeklyGoalMinutes?: number | null;
  minutesLast28Days: number;
  average?: number | null;
  nextAssessment?: Assessment | null;
  materials: number;
}

export interface StudyOverview {
  weekStart: string;
  minutesThisWeek: number;
  goalThisWeek: number;
  subjects: SubjectStats[];
  upcoming: Assessment[];
  reviewsDue: Review[];
  weeks: { weekStart: string; minutes: number }[];
  gaps: Subject[];
}

@Injectable({ providedIn: 'root' })
export class StudiesApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/studies';

  overview(): Observable<StudyOverview> {
    return this.http.get<StudyOverview>(`${this.base}/overview`);
  }

  subjects(): Observable<Subject[]> {
    return this.http.get<Subject[]>(`${this.base}/subjects`);
  }
  createSubject(input: SubjectInput): Observable<Subject> {
    return this.http.post<Subject>(`${this.base}/subjects`, input);
  }
  updateSubject(id: string, input: SubjectInput): Observable<Subject> {
    return this.http.put<Subject>(`${this.base}/subjects/${id}`, input);
  }
  deleteSubject(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/subjects/${id}`);
  }
  createProgrammingAreas(): Observable<Subject[]> {
    return this.http.post<Subject[]>(`${this.base}/subjects/programming-areas`, null);
  }

  assessments(): Observable<Assessment[]> {
    return this.http.get<Assessment[]>(`${this.base}/assessments`);
  }
  createAssessment(input: AssessmentInput): Observable<Assessment> {
    return this.http.post<Assessment>(`${this.base}/assessments`, input);
  }
  updateAssessment(id: string, input: AssessmentInput): Observable<Assessment> {
    return this.http.put<Assessment>(`${this.base}/assessments/${id}`, input);
  }
  deleteAssessment(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/assessments/${id}`);
  }

  sessions(from: string, to: string): Observable<StudySession[]> {
    return this.http.get<StudySession[]>(`${this.base}/sessions`, { params: new HttpParams().set('from', from).set('to', to) });
  }
  createSession(input: SessionInput): Observable<StudySession> {
    return this.http.post<StudySession>(`${this.base}/sessions`, input);
  }
  updateSession(id: string, input: SessionInput): Observable<StudySession> {
    return this.http.put<StudySession>(`${this.base}/sessions/${id}`, input);
  }
  deleteSession(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/sessions/${id}`);
  }

  completeReview(id: string): Observable<void> {
    return this.http.post<void>(`${this.base}/reviews/${id}/complete`, null);
  }

  materials(): Observable<Material[]> {
    return this.http.get<Material[]>(`${this.base}/materials`);
  }
  createMaterial(input: MaterialInput): Observable<Material> {
    return this.http.post<Material>(`${this.base}/materials`, input);
  }
  deleteMaterial(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/materials/${id}`);
  }
}
