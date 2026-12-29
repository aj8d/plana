export type Goal = { id: string; title: string; doneOn: string | null; resumeId?: string };
export type Task = {
  id: string; goalId: string; parentId: string | null;
  title: string; day: string | null; doneOn: string | null; note: string;
};
export type Entry = {
  id: string; day: string; text: string; goalId: string | null; relatedGoalId?: string; summary: string[];
};
export type Workspace = {
  goals: Goal[]; tasks: Task[]; activeGoalId: string | null;
  currentId: string | null; reports: Entry[];
};
export type ReportContext = {
  today: string; goal: Goal | null; current: Task | null;
  tasks: Task[]; recent: Entry[];
};
export type Change = {
  kind: 'goal' | 'task' | 'complete' | 'schedule' | 'progress';
  title: string; taskId?: string; day?: string;
};
export type Analysis = { reply: string; changes: Change[]; question: boolean };

export type ViewProps = {
  data: Workspace; today: string;
  openTask: (id: string) => void;
  addTask: (goalId: string, parentId?: string, day?: string) => void;
  editGoal: (id: string) => void; addGoal: () => void;
  selectGoal: (id: string) => void;
};
