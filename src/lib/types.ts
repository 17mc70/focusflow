export type TaskStatus = "todo" | "done";

export interface Task {
  id: number;
  title: string;
  status: TaskStatus;
  created_at: string;
  completed_at: string | null;
  /** 真实专注累计秒数(功成 + 截课,查询时聚合) */
  focus_seconds: number;
}

export type SessionMode = "focus" | "break";
export type SessionStatus = "completed" | "abandoned";

export interface FocusSession {
  id: number;
  task_id: number | null;
  mode: SessionMode;
  started_at: string;
  ended_at: string;
  planned_seconds: number;
  actual_seconds: number;
  status: SessionStatus;
}
