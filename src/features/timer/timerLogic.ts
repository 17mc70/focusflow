import type { FocusSession } from "@/lib/types";

/**
 * 计时的纯逻辑:不碰 React、不碰 Tauri,只吃状态与时间戳、吐状态与会话。
 * useTimer 负责把它接进界面,这里负责算得对。
 */

export type Phase = "idle" | "focus" | "break";

export const BREAK_MINUTES = 5;
/** 长歇(默认值;凡例上可改):今日功成数每逢 LONG_BREAK_EVERY 的倍数,接下来那次小憩升为长歇 */
export const LONG_BREAK_MINUTES = 15;
export const LONG_BREAK_EVERY = 4;

export interface TimerState {
  phase: Phase;
  paused: boolean;
  focusMinutes: number;
  /** 当前段总时长(秒) */
  plannedSeconds: number;
  /** 当前段开始时间戳(ms),计时基于它推算,切后台/重启不走时 */
  startAt: number | null;
  pausedAccum: number;
  pausedAt: number | null;
  /** 专注段会话开始时间戳,写库用 */
  sessionStartAt: number | null;
  taskId: number | null;
}

export const BASE_STATE: TimerState = {
  phase: "idle",
  paused: false,
  focusMinutes: 25,
  plannedSeconds: 25 * 60,
  startAt: null,
  pausedAccum: 0,
  pausedAt: null,
  sessionStartAt: null,
  taskId: null,
};

/**
 * 应用不在时已经走完的段:只补结算这一段本身,然后回到闲置。
 * 不连锁重放 slept-through 的休息/下一炷(那是凭空造数据),
 * 也不播通知与落印——此刻人并不在现场。
 */
export function settleOverdue(
  s: TimerState,
  now = Date.now(),
): { state: TimerState; session: Omit<FocusSession, "id"> | null } {
  const idle: TimerState = {
    ...s,
    phase: "idle",
    paused: false,
    plannedSeconds: s.focusMinutes * 60,
    startAt: null,
    pausedAccum: 0,
    pausedAt: null,
    sessionStartAt: null,
  };

  if (s.phase === "idle" || s.startAt == null || s.paused) {
    return { state: s, session: null };
  }

  // 段真实结束时刻:起点 + 计划时长 + 累计暂停
  const end = s.startAt + s.plannedSeconds * 1000 + s.pausedAccum;
  if (now < end) return { state: s, session: null };

  const session: Omit<FocusSession, "id"> =
    s.phase === "focus"
      ? {
          task_id: s.taskId,
          mode: "focus",
          started_at: new Date(s.sessionStartAt ?? s.startAt).toISOString(),
          ended_at: new Date(end).toISOString(),
          planned_seconds: s.plannedSeconds,
          actual_seconds: s.plannedSeconds,
          status: "completed",
        }
      : {
          task_id: null,
          mode: "break",
          started_at: new Date(s.startAt).toISOString(),
          ended_at: new Date(end).toISOString(),
          planned_seconds: s.plannedSeconds,
          actual_seconds: s.plannedSeconds,
          status: "completed",
        };

  return { state: idle, session };
}

export function elapsedOf(s: TimerState, now: number): number {
  if (s.startAt == null) return 0;
  const end = s.pausedAt ?? now;
  return Math.max(0, end - s.startAt - s.pausedAccum);
}

/** 这一炷功成之后,接下来那次小憩是不是长歇。completedToday 不含这一炷;every 是凡例上定的「每逢几炷」 */
export function isLongBreak(completedToday: number, every = LONG_BREAK_EVERY): boolean {
  return (completedToday + 1) % every === 0;
}

/** 当前段是不是长歇。一段歇认名字只看长短,所以长歇的各档不能与小憩重样 */
export function isLongBreakSegment(
  s: TimerState,
  longBreakMinutes = LONG_BREAK_MINUTES,
): boolean {
  return s.phase === "break" && s.plannedSeconds === longBreakMinutes * 60;
}
