import { describe, expect, it } from "vitest";
import {
  BASE_STATE,
  BREAK_MINUTES,
  LONG_BREAK_MINUTES,
  elapsedOf,
  isLongBreak,
  isLongBreakSegment,
  settleOverdue,
  type TimerState,
} from "./timerLogic";

const MIN = 60_000;
const T0 = Date.UTC(2026, 0, 5, 1, 0, 0);

function focus(overrides: Partial<TimerState> = {}): TimerState {
  return {
    ...BASE_STATE,
    phase: "focus",
    startAt: T0,
    sessionStartAt: T0,
    taskId: 7,
    ...overrides,
  };
}

function break_(overrides: Partial<TimerState> = {}): TimerState {
  return { ...BASE_STATE, phase: "break", plannedSeconds: BREAK_MINUTES * 60, startAt: T0, ...overrides };
}

describe("isLongBreak", () => {
  it.each([
    [0, false],
    [1, false],
    [2, false],
    [3, true],
    [4, false],
    [6, false],
    [7, true],
  ] as const)("功成 %i 炷之后再功成一炷 → 长歇 %s", (completedToday, long) => {
    expect(isLongBreak(completedToday)).toBe(long);
  });
});

describe("isLongBreakSegment", () => {
  it("只认长歇时长的休息段", () => {
    expect(isLongBreakSegment(break_({ plannedSeconds: LONG_BREAK_MINUTES * 60 }))).toBe(true);
    expect(isLongBreakSegment(break_())).toBe(false);
    expect(isLongBreakSegment(focus({ plannedSeconds: LONG_BREAK_MINUTES * 60 }))).toBe(false);
  });
});

describe("长歇的规矩跟着凡例走", () => {
  it("每逢三炷:今日已功成两炷,再功成一炷(第三炷)才升为长歇", () => {
    expect(isLongBreak(2, 3)).toBe(true);
    expect(isLongBreak(1, 3)).toBe(false);
    expect(isLongBreak(3, 3)).toBe(false);
    expect(isLongBreak(5, 3)).toBe(true);
    // 不传仍是默认的每四炷
    expect(isLongBreak(2)).toBe(false);
    expect(isLongBreak(3)).toBe(true);
  });

  it("长歇改成二十分:二十分的歇才是长歇,十五分的不算", () => {
    const twenty = break_({ plannedSeconds: 20 * 60 });
    const fifteen = break_({ plannedSeconds: 15 * 60 });
    expect(isLongBreakSegment(twenty, 20)).toBe(true);
    expect(isLongBreakSegment(fifteen, 20)).toBe(false);
    expect(isLongBreakSegment(fifteen)).toBe(true);
  });
});

describe("elapsedOf", () => {
  it("闲置时为 0", () => {
    expect(elapsedOf(BASE_STATE, T0 + 10 * MIN)).toBe(0);
  });

  it("走动中 = 现在 − 起点", () => {
    expect(elapsedOf(focus(), T0 + 3 * MIN)).toBe(3 * MIN);
  });

  it("暂停时停在暂停时刻,并扣掉此前累计的暂停", () => {
    const s = focus({ paused: true, pausedAt: T0 + 9 * MIN, pausedAccum: 4 * MIN });
    expect(elapsedOf(s, T0 + 100 * MIN)).toBe(5 * MIN);
  });

  it("不因时钟回拨而出负数", () => {
    expect(elapsedOf(focus(), T0 - MIN)).toBe(0);
  });
});

describe("settleOverdue", () => {
  it("闲置态原样返回,不造会话", () => {
    expect(settleOverdue(BASE_STATE, T0 + 99 * MIN)).toEqual({ state: BASE_STATE, session: null });
  });

  it("段还没走完:原样返回,不造会话", () => {
    const s = focus();
    expect(settleOverdue(s, T0 + 24 * MIN)).toEqual({ state: s, session: null });
  });

  it("停在暂停里的段不结算,等人回来", () => {
    const s = focus({ paused: true, pausedAt: T0 + 5 * MIN });
    expect(settleOverdue(s, T0 + 99 * MIN)).toEqual({ state: s, session: null });
  });

  it("走完的专注段:补记一笔功成,回到闲置", () => {
    const { state, session } = settleOverdue(focus(), T0 + 40 * MIN);
    expect(state).toMatchObject({ phase: "idle", paused: false, startAt: null, taskId: 7, focusMinutes: 25 });
    expect(session).toEqual({
      task_id: 7,
      mode: "focus",
      started_at: new Date(T0).toISOString(),
      ended_at: new Date(T0 + 25 * MIN).toISOString(),
      planned_seconds: 25 * 60,
      actual_seconds: 25 * 60,
      status: "completed",
    });
  });

  it("累计的暂停把结束时刻往后推", () => {
    const s = focus({ pausedAccum: 5 * MIN });
    expect(settleOverdue(s, T0 + 29 * MIN).session).toBeNull();
    expect(settleOverdue(s, T0 + 30 * MIN).session?.ended_at).toBe(
      new Date(T0 + 30 * MIN).toISOString(),
    );
  });

  it("会话起点取 sessionStartAt 而非段起点", () => {
    const sessionStartAt = T0 - 8 * MIN;
    const { session } = settleOverdue(focus({ sessionStartAt }), T0 + 40 * MIN);
    expect(session?.started_at).toBe(new Date(sessionStartAt).toISOString());
  });

  it("走完的休息段:补记一笔休息,回到闲置,不绑日课", () => {
    const { state, session } = settleOverdue(break_({ taskId: 7 }), T0 + 40 * MIN);
    expect(state.phase).toBe("idle");
    expect(session).toMatchObject({
      task_id: null,
      mode: "break",
      status: "completed",
      actual_seconds: BREAK_MINUTES * 60,
    });
  });
});
