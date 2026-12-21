import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TrayIcon } from "@tauri-apps/api/tray";
import { emit, listen } from "@tauri-apps/api/event";
import { sendNotification } from "@tauri-apps/plugin-notification";
import { insertFocusSession } from "@/lib/db";
import type { FocusSession } from "@/lib/types";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";
import { rainSound } from "./rainSound";
import {
  BASE_STATE,
  elapsedOf,
  isLongBreak,
  isLongBreakSegment,
  settleOverdue,
  type TimerState,
} from "./timerLogic";

const STORAGE_KEY = "ff-timer-state";

function loadState(): { state: TimerState; overdue: Omit<FocusSession, "id"> | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: BASE_STATE, overdue: null };
    const { state, session } = settleOverdue({
      ...BASE_STATE,
      ...JSON.parse(raw),
    });
    return { state, overdue: session };
  } catch {
    return { state: BASE_STATE, overdue: null };
  }
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function notify(title: string, body: string) {
  try {
    sendNotification({ title, body });
  } catch {
    /* 浏览器预览时无通知能力,静默降级 */
  }
}

/** 段结束写库:失败只丢这一笔记录,绝不影响计时状态推进 */
function persistSession(
  session: Omit<FocusSession, "id">,
  onPersisted?: () => void,
) {
  void insertFocusSession(session)
    .then(() => onPersisted?.())
    .catch(() => {
      /* 数据库不可用(如浏览器预览)时丢弃,状态机照常 */
    });
}

interface UseTimerOptions {
  /** 一个专注番茄入库后回调(如刷新任务累计) */
  onFocusComplete?: () => void;
  /** 今日已功成炷数(不含正在进行的一段),决定功成后是短歇还是长歇 */
  completedToday?: number;
  /** 听雨开关;关着时雨声与磬皆静 */
  soundOn?: boolean;
  /** 凡例上的规矩:三档时长、小憩、长歇 */
  settings?: Settings;
  /** 一炷入库了(功成或截课),把这一笔交给外面:一炷一笔要问它坐得怎样 */
  onFocusRecorded?: (session: Omit<FocusSession, "id">) => void;
}

export function useTimer({
  onFocusComplete,
  completedToday = 0,
  soundOn = true,
  settings = DEFAULT_SETTINGS,
  onFocusRecorded,
}: UseTimerOptions = {}) {
  const [restored] = useState(loadState);
  const [state, setState] = useState<TimerState>(restored.state);
  const [now, setNow] = useState(() => Date.now());
  const [celebrateKey, setCelebrateKey] = useState(0);
  /** 已结算过的段标识(相 + 起点),防止同一段被连续 tick 重复入库 */
  const completedRef = useRef<string | null>(null);
  const completedTodayRef = useRef(completedToday);
  completedTodayRef.current = completedToday;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const recordedRef = useRef(onFocusRecorded);
  recordedRef.current = onFocusRecorded;

  // 关闭期间走完的那一段在这里补记一次;回调要等挂载后才能拿到最新的刷新函数
  const overdueRef = useRef(restored.overdue);
  useEffect(() => {
    const session = overdueRef.current;
    if (!session) return;
    overdueRef.current = null;
    persistSession(session, onFocusComplete);
    if (session.mode === "focus") recordedRef.current?.(session);
  }, [onFocusComplete]);

  const running = state.phase !== "idle" && !state.paused;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  // 凡例改了三档,起课的那一档可能已不在其中:闲置时就落到居中一档
  useEffect(() => {
    if (state.phase !== "idle" || settings.focus.includes(state.focusMinutes)) return;
    const middle = settings.focus[1];
    setState((s) =>
      s.phase === "idle" && !settings.focus.includes(s.focusMinutes)
        ? { ...s, focusMinutes: middle, plannedSeconds: middle * 60 }
        : s,
    );
  }, [settings.focus, state.phase, state.focusMinutes]);

  const completeSegment = useCallback(
    (s: TimerState) => {
      const key = `${s.phase}@${s.startAt}`;
      if (completedRef.current === key) return;
      completedRef.current = key;
      const nowMs = Date.now();
      const payload: Omit<FocusSession, "id"> =
        s.phase === "focus"
          ? {
              task_id: s.taskId,
              mode: "focus",
              started_at: new Date(s.sessionStartAt ?? nowMs).toISOString(),
              ended_at: new Date(nowMs).toISOString(),
              planned_seconds: s.plannedSeconds,
              actual_seconds: s.plannedSeconds,
              status: "completed",
            }
          : {
              task_id: null,
              mode: "break",
              started_at: new Date(s.startAt ?? nowMs).toISOString(),
              ended_at: new Date(nowMs).toISOString(),
              planned_seconds: s.plannedSeconds,
              actual_seconds: s.plannedSeconds,
              status: "completed",
            };

      // 先推进状态,再异步入库:写库失败不影响换相,否则会卡在 00:00 反复重试
      if (s.phase === "focus") {
        const { breakMinutes, longBreakEvery, longBreakMinutes } = settingsRef.current;
        const long = isLongBreak(completedTodayRef.current, longBreakEvery);
        rainSound.chime("gong");
        notify("一炷功成", long ? "宜起身长歇" : "宜小憩片刻");
        setCelebrateKey((k) => k + 1);
        setState({
          ...s,
          phase: "break",
          paused: false,
          plannedSeconds: (long ? longBreakMinutes : breakMinutes) * 60,
          startAt: nowMs,
          pausedAccum: 0,
          pausedAt: null,
          sessionStartAt: null,
        });
      } else if (s.phase === "break") {
        rainSound.chime("rest");
        notify(
          isLongBreakSegment(s, settingsRef.current.longBreakMinutes) ? "长歇毕" : "小憩毕",
          "宜再课一炷",
        );
        setState({
          ...s,
          phase: "idle",
          paused: false,
          plannedSeconds: s.focusMinutes * 60,
          startAt: null,
          pausedAccum: 0,
          pausedAt: null,
          sessionStartAt: null,
        });
      }

      persistSession(payload, s.phase === "focus" ? onFocusComplete : undefined);
      if (s.phase === "focus") recordedRef.current?.(payload);
    },
    [onFocusComplete],
  );

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (
        state.startAt != null &&
        elapsedOf(state, n) >= state.plannedSeconds * 1000
      ) {
        completeSegment(state);
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, state, completeSegment]);

  // 窗口标题与托盘提示实时显示剩余时间,最小化后也能一眼看到
  const lastTitleRef = useRef("");
  useEffect(() => {
    let title = "坐香";
    if (state.phase !== "idle") {
      const remaining = Math.ceil(
        (state.plannedSeconds * 1000 - elapsedOf(state, now)) / 1000,
      );
      const label =
        state.phase === "focus"
          ? "专注"
          : isLongBreakSegment(state, settings.longBreakMinutes)
            ? "长歇"
            : "小憩";
      title = `${formatClock(remaining)} · ${label} · 坐香`;
    }
    if (title === lastTitleRef.current) return;
    lastTitleRef.current = title;
    try {
      getCurrentWindow()
        .setTitle(title)
        .catch(() => {
          /* 浏览器预览时无窗口 API,静默降级 */
        });
    } catch {
      /* 同步抛错同样降级 */
    }
    try {
      TrayIcon.getById("main")
        .then((t) => t?.setTooltip(title))
        .catch(() => {
          /* 浏览器预览时无托盘,静默降级 */
        });
    } catch {
      /* 浏览器预览时无托盘,静默降级 */
    }
  }, [state, now]);

  // 托盘图标:专注时朱印本色,其余淡墨——红就是在燃。Rust 侧听着这个事件换图
  const focusing = state.phase === "focus" && !state.paused;
  useEffect(() => {
    emit("tray-focus", focusing).catch(() => {
      /* 浏览器预览时无事件通道,静默降级 */
    });
  }, [focusing]);

  // 托盘菜单:窗口藏着时也能暂停/继续、弃课
  const stateRef = useRef(state);
  stateRef.current = state;
  /** 事件回调里取最新的 actions,避免闭包拿到首帧的旧函数 */
  const actionsRef = useRef<{
    togglePause: () => void;
    skip: () => void;
  } | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void Promise.all([
      listen("tray-toggle", () => {
        const s = stateRef.current;
        if (s.phase === "idle") return;
        actionsRef.current?.togglePause();
      }),
      listen("tray-skip", () => {
        if (stateRef.current.phase === "idle") return;
        actionsRef.current?.skip();
      }),
    ])
      .then(([offToggle, offSkip]) => {
        if (disposed) {
          offToggle();
          offSkip();
        } else {
          unlisten = () => {
            offToggle();
            offSkip();
          };
        }
      })
      .catch(() => {
        /* 浏览器预览时无事件通道,静默降级 */
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const elapsedMs = elapsedOf(state, now);
  const remainingSeconds = Math.max(
    0,
    Math.ceil((state.plannedSeconds * 1000 - elapsedMs) / 1000),
  );
  const progress =
    state.phase === "idle"
      ? 0
      : Math.min(1, elapsedMs / (state.plannedSeconds * 1000));

  // 听雨:开关与声量。雨声的疏密在 App 里按计时相位报给 rainSound.setTimer(与画面同源)
  useEffect(() => {
    rainSound.setEnabled(soundOn);
  }, [soundOn]);
  useEffect(() => {
    rainSound.setVolume(settings.soundVolume);
  }, [settings.soundVolume]);

  const actions = {
    start(taskId: number | null) {
      const n = Date.now();
      rainSound.chime("start");
      setState((s) => ({
        ...s,
        phase: "focus",
        paused: false,
        plannedSeconds: s.focusMinutes * 60,
        startAt: n,
        pausedAccum: 0,
        pausedAt: null,
        sessionStartAt: n,
        taskId,
      }));
    },
    pause() {
      setState((s) =>
        !s.paused && s.phase !== "idle"
          ? { ...s, paused: true, pausedAt: Date.now() }
          : s,
      );
    },
    resume() {
      setState((s) => {
        if (!s.paused || s.pausedAt == null) return s;
        return {
          ...s,
          paused: false,
          pausedAccum: s.pausedAccum + (Date.now() - s.pausedAt),
          pausedAt: null,
        };
      });
    },
    /** 暂停与继续合一,供快捷键与托盘使用 */
    togglePause() {
      setState((s) => {
        if (s.phase === "idle") return s;
        if (s.paused) {
          if (s.pausedAt == null) return s;
          return {
            ...s,
            paused: false,
            pausedAccum: s.pausedAccum + (Date.now() - s.pausedAt),
            pausedAt: null,
          };
        }
        return { ...s, paused: true, pausedAt: Date.now() };
      });
    },
    reset() {
      setState((s) => ({
        ...s,
        phase: "idle",
        paused: false,
        plannedSeconds: s.focusMinutes * 60,
        startAt: null,
        pausedAccum: 0,
        pausedAt: null,
        sessionStartAt: null,
      }));
    },
    skip() {
      const s = state;
      const n = Date.now();
      if (s.phase === "focus") {
        const elapsedSec = Math.round(elapsedOf(s, n) / 1000);
        if (elapsedSec >= 60) {
          const recorded = {
            task_id: s.taskId,
            mode: "focus" as const,
            started_at: new Date(s.sessionStartAt ?? n).toISOString(),
            ended_at: new Date(n).toISOString(),
            planned_seconds: s.plannedSeconds,
            actual_seconds: elapsedSec,
            status: "abandoned" as const,
          };
          persistSession(recorded, onFocusComplete);
          recordedRef.current?.(recorded);
        }
        notify("已截课", "此课未竟 · 先歇一歇");
        setState({
          ...s,
          phase: "break",
          paused: false,
          plannedSeconds: settingsRef.current.breakMinutes * 60,
          startAt: n,
          pausedAccum: 0,
          pausedAt: null,
          sessionStartAt: null,
        });
      } else if (s.phase === "break") {
        setState({
          ...s,
          phase: "idle",
          paused: false,
          plannedSeconds: s.focusMinutes * 60,
          startAt: null,
          pausedAccum: 0,
          pausedAt: null,
          sessionStartAt: null,
        });
      }
    },
    setFocusMinutes(minutes: number) {
      setState((s) =>
        s.phase === "idle"
          ? { ...s, focusMinutes: minutes, plannedSeconds: minutes * 60 }
          : s,
      );
    },
    setTaskId(taskId: number | null) {
      setState((s) => (s.phase === "idle" ? { ...s, taskId } : s));
    },
  };

  actionsRef.current = actions;

  return {
    state,
    running,
    /** 最近一次计时的时刻(250ms 一跳):雨势里的阵声画同读它 */
    now,
    remainingSeconds,
    /** 已进行比例 0~1 */
    progress,
    /** 当前这段休息是不是长歇 */
    longBreak: isLongBreakSegment(state, settings.longBreakMinutes),
    /** 今日页上的三档时长(分钟) */
    focusChoices: settings.focus,
    celebrateKey,
    actions,
  };
}
