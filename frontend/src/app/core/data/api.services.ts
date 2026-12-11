import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { IsoDate } from '../ui/dates';
import {
  CalendarEvent, Dashboard, EventInput, Goal, GoalInput, GoalStatus, Habit, HabitInput, Occurrence, Task, TaskInput,
  TaskView,
} from './models';

@Injectable({ providedIn: 'root' })
export class TaskApi {
  private readonly http = inject(HttpClient);

  list(view: TaskView, goalId?: string): Observable<Task[]> {
    let params = new HttpParams().set('view', view);
    if (goalId) params = params.set('goalId', goalId);
    return this.http.get<Task[]>('/api/tasks', { params });
  }
  create(input: TaskInput): Observable<Task> {
    return this.http.post<Task>('/api/tasks', input);
  }
  update(id: string, input: TaskInput): Observable<Task> {
    return this.http.put<Task>(`/api/tasks/${id}`, input);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`/api/tasks/${id}`);
  }
  complete(id: string): Observable<{ task: Task; next?: Task }> {
    return this.http.post<{ task: Task; next?: Task }>(`/api/tasks/${id}/complete`, null);
  }
  reopen(id: string): Observable<Task> {
    return this.http.post<Task>(`/api/tasks/${id}/reopen`, null);
  }
  priorities(): Observable<Task[]> {
    return this.http.get<Task[]>('/api/tasks/priorities');
  }
  setPriorities(taskIds: string[]): Observable<Task[]> {
    return this.http.put<Task[]>('/api/tasks/priorities', { taskIds });
  }
}

@Injectable({ providedIn: 'root' })
export class EventApi {
  private readonly http = inject(HttpClient);

  occurrences(from: IsoDate, to: IsoDate): Observable<Occurrence[]> {
    return this.http.get<Occurrence[]>('/api/events', { params: { from, to } });
  }
  get(id: string): Observable<CalendarEvent> {
    return this.http.get<CalendarEvent>(`/api/events/${id}`);
  }
  create(input: EventInput): Observable<CalendarEvent> {
    return this.http.post<CalendarEvent>('/api/events', input);
  }
  update(id: string, input: EventInput): Observable<CalendarEvent> {
    return this.http.put<CalendarEvent>(`/api/events/${id}`, input);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`/api/events/${id}`);
  }
  skip(id: string, date: IsoDate): Observable<CalendarEvent> {
    return this.http.delete<CalendarEvent>(`/api/events/${id}/occurrences/${date}`);
  }
}

@Injectable({ providedIn: 'root' })
export class HabitApi {
  private readonly http = inject(HttpClient);

  list(from: IsoDate, to: IsoDate, includeArchived = false): Observable<Habit[]> {
    return this.http.get<Habit[]>('/api/habits', { params: { from, to, includeArchived } });
  }
  create(input: HabitInput): Observable<Habit> {
    return this.http.post<Habit>('/api/habits', input);
  }
  update(id: string, input: HabitInput): Observable<Habit> {
    return this.http.put<Habit>(`/api/habits/${id}`, input);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`/api/habits/${id}`);
  }
  check(id: string, date: IsoDate): Observable<Habit> {
    return this.http.put<Habit>(`/api/habits/${id}/checks/${date}`, null);
  }
  uncheck(id: string, date: IsoDate): Observable<Habit> {
    return this.http.delete<Habit>(`/api/habits/${id}/checks/${date}`);
  }
}

@Injectable({ providedIn: 'root' })
export class GoalApi {
  private readonly http = inject(HttpClient);

  list(year?: number, status?: GoalStatus): Observable<Goal[]> {
    let params = new HttpParams();
    if (year) params = params.set('year', year);
    if (status) params = params.set('status', status);
    return this.http.get<Goal[]>('/api/goals', { params });
  }
  get(id: string): Observable<Goal> {
    return this.http.get<Goal>(`/api/goals/${id}`);
  }
  create(input: GoalInput): Observable<Goal> {
    return this.http.post<Goal>('/api/goals', input);
  }
  update(id: string, input: GoalInput): Observable<Goal> {
    return this.http.put<Goal>(`/api/goals/${id}`, input);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`/api/goals/${id}`);
  }
  addMilestone(id: string, title: string, dueDate?: IsoDate | null): Observable<Goal> {
    return this.http.post<Goal>(`/api/goals/${id}/milestones`, { title, dueDate: dueDate || null, done: false });
  }
  updateMilestone(id: string, milestoneId: string, data: { title: string; dueDate?: IsoDate | null; done: boolean }): Observable<Goal> {
    return this.http.put<Goal>(`/api/goals/${id}/milestones/${milestoneId}`, data);
  }
  deleteMilestone(id: string, milestoneId: string): Observable<Goal> {
    return this.http.delete<Goal>(`/api/goals/${id}/milestones/${milestoneId}`);
  }
  setImage(id: string, file: File): Observable<Goal> {
    const form = new FormData();
    form.append('file', file);
    return this.http.put<Goal>(`/api/goals/${id}/image`, form);
  }
  removeImage(id: string): Observable<Goal> {
    return this.http.delete<Goal>(`/api/goals/${id}/image`);
  }
}

@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);

  today(): Observable<Dashboard> {
    return this.http.get<Dashboard>('/api/dashboard');
  }
}
