import type { DayPlan } from './daily';

export type Goal = { id: string; title: string; doneOn: string | null; resumeId?: string; purpose?: string };
export type Task = {
  id: string; goalId: string; parentId: string | null;
  title: string; day: string | null; doneOn: string | null; note: string;
};
export type Handoff = { result: string; paused: string; next: string };
export type Review = Handoff & { taskId: string; taskTitle: string; target: string; met?: boolean };
export type Entry = {
  reviews?: Review[];
  id: string; day: string; text: string; goalId: string | null; relatedGoalId?: string; summary: string[];
};
export type Workspace = {
  plans?: Record<string, DayPlan>;
  goals: Goal[]; tasks: Task[]; activeGoalId: string | null;
  currentId: string | null; reports: Entry[];
};
export type ReportContext = {
  targets?: Record<string, string>;
  today: string; goal: Goal | null; current: Task | null;
  tasks: Task[]; recent: Entry[];
};
export type Change = {
  kind: 'goal' | 'task' | 'complete' | 'schedule' | 'progress';
  title: string; taskId?: string; day?: string; handoff?: Handoff; met?: boolean;
};
export type Analysis = { reply: string; changes: Change[]; question: boolean };

export type ViewProps = {
  data: Workspace; today: string;
  openTask: (id: string) => void;
  addTask: (goalId: string, parentId?: string, day?: string) => void;
  editGoal: (id: string) => void; addGoal: () => void;
  selectGoal: (id: string) => void;
};
