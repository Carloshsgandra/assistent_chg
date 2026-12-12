import { IsoDate, Weekday } from '../ui/dates';
import { GoalCategory, LifeArea } from './labels';

export type TaskStatus = 'OPEN' | 'DONE' | 'CANCELED';
export type Recurrence = 'NONE' | 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY';
export type TaskView = 'TODAY' | 'UPCOMING' | 'OVERDUE' | 'NO_DATE' | 'OPEN' | 'DONE';

export interface Task {
  id: string;
  title: string;
  notes?: string;
  status: TaskStatus;
  important: boolean;
  urgent: boolean;
  quadrant: 'DO' | 'PLAN' | 'DELEGATE' | 'DROP';
  area?: LifeArea;
  dueDate?: IsoDate;
  plannedDate?: IsoDate;
  estimateMinutes?: number;
  recurrence: Recurrence;
  goalId?: string;
  overdue: boolean;
  completedAt?: string;
  createdAt: string;
}

export interface TaskInput {
  title: string;
  notes?: string | null;
  important: boolean;
  urgent: boolean;
  area?: LifeArea | null;
  dueDate?: IsoDate | null;
  plannedDate?: IsoDate | null;
  estimateMinutes?: number | null;
  recurrence: Recurrence;
  goalId?: string | null;
}

export type EventKind = 'FIXED' | 'FLEXIBLE' | 'TIME_BLOCK';

export interface Occurrence {
  eventId: string;
  date: IsoDate;
  title: string;
  location?: string;
  category: LifeArea;
  kind: EventKind;
  startTime?: string;
  endTime?: string;
  allDay: boolean;
  recurring: boolean;
  taskId?: string;
  color?: EventColor;
  travelBefore: number;
  travelAfter: number;
}

/** Cores que o usuário pode dar a um compromisso (os tons ficam em styles.scss, nos temas claro e escuro). */
export type EventColor = 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN' | 'TEAL' | 'BLUE' | 'INDIGO' | 'PURPLE' | 'PINK' | 'GRAY';

export interface CalendarEvent {
  id: string;
  title: string;
  notes?: string;
  location?: string;
  category: LifeArea;
  kind: EventKind;
  date: IsoDate;
  startTime?: string;
  endTime?: string;
  repeatDays: Weekday[];
  repeatUntil?: IsoDate;
  taskId?: string;
  color?: EventColor;
  travelBefore: number;
  travelAfter: number;
  skippedDates: IsoDate[];
}

export interface EventInput {
  title: string;
  notes?: string | null;
  location?: string | null;
  category: LifeArea;
  kind: EventKind;
  date: IsoDate;
  startTime?: string | null;
  endTime?: string | null;
  repeatDays: Weekday[];
  repeatUntil?: IsoDate | null;
  taskId?: string | null;
  color?: EventColor | null;
  travelBefore?: number;
  travelAfter?: number;
}

export interface HabitStats {
  scheduled: number;
  done: number;
  consistency?: number;
  streak: number;
}

export interface Habit {
  id: string;
  name: string;
  description?: string;
  days: Weekday[];
  archived: boolean;
  checks: IsoDate[];
  scheduledToday: boolean;
  doneToday: boolean;
  stats: HabitStats;
}

export interface HabitInput {
  name: string;
  description?: string | null;
  days: Weekday[];
  archived: boolean;
}

export type GoalStatus = 'ACTIVE' | 'ACHIEVED' | 'ABANDONED';

export interface Milestone {
  id: string;
  title: string;
  dueDate?: IsoDate;
  done: boolean;
  doneAt?: string;
}

export interface Goal {
  id: string;
  title: string;
  description?: string;
  motivation?: string;
  category: GoalCategory;
  targetYear: number;
  targetQuarter?: number;
  deadline?: IsoDate;
  metricUnit?: string;
  metricStart?: number;
  metricCurrent?: number;
  metricTarget?: number;
  status: GoalStatus;
  imageId?: string;
  progress?: number;
  progressSource: 'METRIC' | 'MILESTONES' | 'NONE';
  milestones: Milestone[];
  openTasks: number;
  doneTasks: number;
  hasPlan: boolean;
  createdAt: string;
}

export interface GoalInput {
  title: string;
  description?: string | null;
  motivation?: string | null;
  category: GoalCategory;
  targetYear: number;
  targetQuarter?: number | null;
  deadline?: IsoDate | null;
  metricUnit?: string | null;
  metricStart?: number | null;
  metricCurrent?: number | null;
  metricTarget?: number | null;
  status: GoalStatus;
}

export interface Dashboard {
  date: IsoDate;
  events: Occurrence[];
  priorities: Task[];
  todayTasks: Task[];
  todayTasksTotal: number;
  overdueTasks: Task[];
  overdueTotal: number;
  habits: { id: string; name: string; done: boolean; streak: number }[];
  goals: {
    id: string;
    title: string;
    category: GoalCategory;
    progress?: number;
    hasPlan: boolean;
    deadline?: IsoDate;
    imageId?: string;
  }[];
  load: { eventMinutes: number; travelMinutes: number; taskMinutes: number; tasksWithoutEstimate: number };
  week: { tasksCompleted: number; habitConsistency?: number; openTasks: number };
  alerts: { code: string; severity: 'INFO' | 'WARNING'; message: string; link: string }[];
}
