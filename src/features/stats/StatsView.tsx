import { useEffect, useId, useRef, useState } from "react";
import {
  getDayRecord,
  hasAnyFocusSession,
  listCountedDays,
  listDailyFocus,
  listDailyFocusBetween,
  listDaySessions,
  listMarks,
  listRestDays,
  listRestDaysBetween,
  listTaskFocus,
  listTaskFocusBetween,
  type DailyFocus,
  type DayRecord,
  type DaySession,
  type TaskFocus,
} from "@/lib/db";
import { cnNum, formatDuration } from "@/lib/format";
import { bestBand, localDayKey, streakDays } from "@/lib/practice";
import { inTauri } from "@/lib/notice";
import { cn } from "@/lib/utils";
import { useToday } from "@/lib/useToday";
import { InkRing } from "@/components/InkRing";
import { InkWashFilter, ridgePath } from "@/components/MountainScene";
import type { SessionMark } from "@/lib/types";

const DAYS = 14;
const CN_WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const MARK_LABEL: Record<SessionMark, string> = {
  settled: "定",
  scattered: "散",
  drowsy: "昏",
};

/* 山峦图的画幅:十四日各占一格,峰高 = 当日专注时长,无课的日子是平地 */
const CHART_W = 700;
const CHART_H = 132;
const BASE_Y = 116;
const PEAK_H = 96;

type Mode = "days" | "month";

const pad2 = (n: number) => String(n).padStart(2, "0");

function localDay(offsetDays: number): { key: string; d: Date } {
  const d = new Date();
  d.setDate(d.getDate() - offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return { key: `${d.getFullYear()}-${m}-${day}`, d };
}

/** 某一炷的起止时刻(HH:MM) */
function hhmm(iso: string): string {
  const d = new Date(iso);
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function dateOfKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** 真机上读库失败要把失败交给页面说清;浏览器预览没有数据库,才退回空数据 */
function readOr<T>(p: Promise<T>, fallback: T): Promise<T> {
  return p.catch((e) => {
    if (inTauri()) throw e;
    return fallback;
  });
}

/** 检历:近十四日山峦与月卷,点某一天看那一日的每一炷 */
export function StatsView({ refreshSignal = "" }: { refreshSignal?: string }) {
  const [rows, setRows] = useState<DailyFocus[] | null>(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [hasAny, setHasAny] = useState(false);
  const [tasks, setTasks] = useState<TaskFocus[]>([]);
  /** 算「不断」的日子、明说不坐的日子、最定的时辰 */
  const [counted, setCounted] = useState<ReadonlySet<string>>(new Set());
  const [restDays, setRestDays] = useState<ReadonlySet<string>>(new Set());
  const [band, setBand] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("days");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [daySessions, setDaySessions] = useState<DaySession[]>([]);
  const [dayRec, setDayRec] = useState<DayRecord | null>(null);
  const [cursor, setCursor] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
  }));
  const [monthRows, setMonthRows] = useState<DailyFocus[]>([]);
  const [monthRest, setMonthRest] = useState<ReadonlySet<string>>(new Set());
  const [monthTasks, setMonthTasks] = useState<TaskFocus[]>([]);
  const day = useToday();
  const todayKey = localDayKey(day);
  const id = useId();
  const detailRef = useRef<HTMLDivElement>(null);
  const pendingDetailScroll = useRef(false);

  const days = Array.from({ length: DAYS }, (_, i) => localDay(DAYS - 1 - i));
  const today = days[days.length - 1].key;
  const monthDays = new Date(cursor.year, cursor.month, 0).getDate();
  const monthStart = `${cursor.year}-${pad2(cursor.month)}-01`;
  const monthEnd = `${cursor.year}-${pad2(cursor.month)}-${pad2(monthDays)}`;
  const isCurrentMonth =
    cursor.year === day.getFullYear() && cursor.month === day.getMonth() + 1;
  const activeDay =
    mode === "days"
      ? selectedDay && days.some((d) => d.key === selectedDay)
        ? selectedDay
        : today
      : selectedDay && selectedDay >= monthStart && selectedDay <= monthEnd
        ? selectedDay
        : isCurrentMonth
          ? today
          : null;

  const scrollDetail = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    detailRef.current?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "nearest",
    });
  };
  /** 选中某天:等日详情内容换好后再把它带进视野,别让人觉得点了没反应 */
  const selectDay = (key: string) => {
    if (key === activeDay) {
      scrollDetail();
      return;
    }
    pendingDetailScroll.current = true;
    setSelectedDay(key);
  };

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    Promise.all([
      readOr(listDailyFocus(DAYS), [] as DailyFocus[]),
      readOr(listTaskFocus(DAYS), [] as TaskFocus[]),
      readOr(listCountedDays(), [] as string[]),
      readOr(listRestDays(DAYS), [] as string[]),
      readOr(listMarks(), [] as { started_at: string; mark: SessionMark }[]),
      readOr(hasAnyFocusSession(), false),
    ])
      .then(([r, t, c, rd, m, any]) => {
        if (cancelled) return;
        setRows(r);
        setTasks(t);
        setCounted(new Set(c));
        setRestDays(new Set(rd));
        setBand(bestBand(m));
        setHasAny(any);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setRows(null);
        setLoadError(true);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [day, refreshSignal, retryKey]);

  useEffect(() => {
    setSelectedDay(null);
  }, [todayKey]);

  // 月卷:按光标所在月份取数
  useEffect(() => {
    if (mode !== "month") return;
    let cancelled = false;
    Promise.all([
      readOr(listDailyFocusBetween(monthStart, monthEnd), [] as DailyFocus[]),
      readOr(listTaskFocusBetween(monthStart, monthEnd), [] as TaskFocus[]),
      readOr(listRestDaysBetween(monthStart, monthEnd), [] as string[]),
    ])
      .then(([r, t, rd]) => {
        if (cancelled) return;
        setMonthRows(r);
        setMonthTasks(t);
        setMonthRest(new Set(rd));
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, monthStart, monthEnd, day, refreshSignal, retryKey]);

  // 选中那一天的每一炷与当日的约
  useEffect(() => {
    setDetailError(false);
    if (!activeDay) {
      setDaySessions([]);
      setDayRec(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      readOr(listDaySessions(activeDay), [] as DaySession[]),
      readOr(getDayRecord(activeDay), null),
    ])
      .then(([sessions, rec]) => {
        if (cancelled) return;
        setDaySessions(sessions);
        setDayRec(rec);
      })
      .catch(() => {
        if (cancelled) return;
        setDaySessions([]);
        setDayRec(null);
        setDetailError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDay, day, refreshSignal, retryKey]);

  // 内容换好后再滚:否则旧详情的矮高度会让滚动停早,新行被切在页脚外
  useEffect(() => {
    if (!pendingDetailScroll.current) return;
    pendingDetailScroll.current = false;
    scrollDetail();
  }, [daySessions, dayRec]);

  if (loadError) {
    return (
      <div className="animate-in-up relative flex h-full flex-col items-center justify-center gap-5">
        <p className="text-[12px] tracking-[0.25em] text-muted-foreground">
          检历没能读出来 · 稍后再看
        </p>
        <button
          className="ghost"
          onClick={() => {
            setReady(false);
            setLoadError(false);
            setRetryKey((k) => k + 1);
          }}
        >
          再翻一次
        </button>
      </div>
    );
  }

  if (!ready || rows === null) {
    return (
      <div className="animate-in-up relative flex h-full flex-col items-center justify-center">
        <p className="text-[12px] tracking-[0.25em] text-muted-foreground">检历正翻卷…</p>
      </div>
    );
  }

  const byDay = new Map(rows.map((r) => [r.day, r]));
  const todayRow = byDay.get(today) ?? { day: today, seconds: 0, tomatoes: 0 };
  const weekSeconds = days
    .slice(-7)
    .reduce((s, { key }) => s + (byDay.get(key)?.seconds ?? 0), 0);

  if (!hasAny && counted.size === 0) {
    return (
      <div className="animate-in-up relative flex h-full flex-col items-center justify-center">
        <p className="text-[12px] tracking-[0.25em] text-muted-foreground">
          检历尚白 · 一炷之后再来看
        </p>
      </div>
    );
  }

  const maxSeconds = Math.max(
    ...days.map(({ key }) => byDay.get(key)?.seconds ?? 0),
    1,
  );
  const peaks: [number, number][] = days.map(({ key }, i) => {
    const seconds = byDay.get(key)?.seconds ?? 0;
    return [((i + 0.5) / DAYS) * CHART_W, BASE_Y - (seconds / maxSeconds) * PEAK_H];
  });
  const ridge = ridgePath(peaks, 0.75);
  const streak = streakDays(today, counted);
  const activeDate = activeDay ? dateOfKey(activeDay) : null;

  const figures: [string, string][] = [
    ["今日炷数", String(todayRow.tomatoes)],
    ["今日专注", formatDuration(todayRow.seconds)],
    ["近七日", formatDuration(weekSeconds)],
  ];

  // 月卷的数据与格阵
  const monthByDay = new Map(monthRows.map((r) => [r.day, r]));
  const monthTomatoes = monthRows.reduce((s, r) => s + r.tomatoes, 0);
  const monthSeconds = monthRows.reduce((s, r) => s + r.seconds, 0);
  const firstWeekday = (new Date(cursor.year, cursor.month - 1, 1).getDay() + 6) % 7;
  const cells: (string | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let n = 1; n <= monthDays; n++) {
    cells.push(`${cursor.year}-${pad2(cursor.month)}-${pad2(n)}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const shiftMonth = (delta: number) => {
    setSelectedDay(null);
    setCursor((c) => {
      const total = c.year * 12 + (c.month - 1) + delta;
      return { year: Math.floor(total / 12), month: (total % 12) + 1 };
    });
  };
  const chooseMode = (m: Mode) => {
    setMode(m);
    setSelectedDay(null);
  };

  const listRows = mode === "days" ? tasks : monthTasks;

  return (
    <div className="animate-in-up relative mx-auto flex h-full w-full max-w-[680px] flex-col gap-5 overflow-y-auto px-8 py-8">
      <h1 className="text-[20px] font-bold tracking-[0.35em]">检历</h1>

      <div className="grid grid-cols-3 gap-4">
        {figures.map(([label, value]) => (
          <div key={label}>
            <div className="text-[12px] tracking-[0.3em] text-muted-foreground">{label}</div>
            <div className="mt-2 text-[30px] font-medium leading-none tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      {/* 功课两句:左「连续几日」,右「最定的时辰」——记的不够就照实说 */}
      <div className="-mt-3 flex justify-between text-[12px] tracking-[0.15em] text-muted-foreground">
        <span>{streak > 0 ? `连续${cnNum(streak)}日` : ""}</span>
        <span>{band ? `最定的时辰 · ${band}` : "再记几笔方知"}</span>
      </div>

      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div className="text-[12px] tracking-[0.3em] text-muted-foreground">
            {mode === "days" ? "近十四日 · 山峦" : "月卷"}
          </div>
          <div className="flex items-center gap-3">
            {mode === "month" && (
              <div className="flex items-baseline gap-2">
                <button
                  className="ghost month-nav"
                  onClick={() => shiftMonth(-1)}
                  title="上一月"
                  aria-label="上一月"
                >
                  ‹
                </button>
                <span className="text-[12px] tracking-[0.15em] tabular-nums">
                  {cursor.year}年{cursor.month}月
                </span>
                <button
                  className="ghost month-nav"
                  onClick={() => shiftMonth(1)}
                  disabled={isCurrentMonth}
                  title="下一月"
                  aria-label="下一月"
                >
                  ›
                </button>
              </div>
            )}
            <div className="flex items-center gap-1" role="group" aria-label="视图">
              {(["days", "month"] as const).map((m) => {
                const selected = mode === m;
                return (
                  <button
                    key={m}
                    aria-pressed={selected}
                    className={cn("choice is-tight", selected && "is-selected")}
                    onClick={() => chooseMode(m)}
                  >
                    <InkRing ghost />
                    {m === "days" ? "十四日" : "月卷"}
                    {selected && <InkRing />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {mode === "days" ? (
          <>
            <svg
              className="stats-ridge"
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              preserveAspectRatio="none"
              aria-hidden
            >
              <defs>
                <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--ridge-mid)" stopOpacity="0.8" />
                  <stop offset="0.7" stopColor="var(--ridge-mid)" stopOpacity="0" />
                </linearGradient>
                <InkWashFilter id={`${id}-ink`} />
              </defs>
              <path
                d={`${ridge} L${CHART_W} ${CHART_H} L0 ${CHART_H} Z`}
                fill={`url(#${id}-fill)`}
                filter={`url(#${id}-ink)`}
              />
              <path
                d={ridge}
                fill="none"
                stroke="var(--pine)"
                strokeWidth="1"
                strokeOpacity="0.5"
                vectorEffect="non-scaling-stroke"
              />
              {/* 今日:山脊上一点朱 */}
              <circle
                cx={peaks[peaks.length - 1][0]}
                cy={peaks[peaks.length - 1][1]}
                r="2.4"
                fill="var(--cinnabar)"
              />
              {/* 明说不坐的日子:基线上一枚空心圈,连续照算 */}
              {days.map(({ key }, i) =>
                restDays.has(key) ? (
                  <circle
                    key={key}
                    cx={((i + 0.5) / DAYS) * CHART_W}
                    cy={BASE_Y}
                    r="3"
                    fill="var(--paper-now)"
                    stroke="var(--cinnabar)"
                    strokeWidth="1.2"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null,
              )}
            </svg>

            <div className="grid grid-cols-[repeat(14,minmax(0,1fr))]">
              {days.map(({ key, d }) => {
                const r = byDay.get(key);
                const isToday = key === today;
                const isSelected = key === activeDay;
                return (
                  <button
                    key={key}
                    type="button"
                    title={`${d.getMonth() + 1}月${d.getDate()}日: ${r ? `${formatDuration(r.seconds)} · ${r.tomatoes} 炷` : restDays.has(key) ? "不坐" : "无课"}`}
                    aria-pressed={isSelected}
                    onClick={() => selectDay(key)}
                    className={cn(
                      "stats-day flex flex-col items-center gap-0.5 pt-1",
                      isSelected && "is-selected",
                    )}
                  >
                    <span
                      className={cn(
                        "day-date text-[12px] tabular-nums",
                        isSelected ? "text-ink" : isToday ? "text-cinnabar" : "text-muted-foreground",
                      )}
                    >
                      {d.getMonth() + 1}/{d.getDate()}
                    </span>
                    <span className="text-[14px] leading-5 tabular-nums">
                      {r ? (
                        <>
                          {r.tomatoes}
                          <span className="ml-0.5 text-[12px] text-muted-foreground">炷</span>
                        </>
                      ) : restDays.has(key) ? (
                        <span className="text-[12px] text-muted-foreground">不坐</span>
                      ) : (
                        <span className="text-[12px] text-muted-foreground">无课</span>
                      )}
                    </span>
                    <span className="text-[12px] tracking-[0.15em] text-muted-foreground">
                      周{CN_WEEK[d.getDay()]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex justify-between text-[12px] tracking-[0.15em] text-muted-foreground">
              <span>
                {days[0].d.getMonth() + 1}月{days[0].d.getDate()}日
              </span>
              <span>今日</span>
            </div>
          </>
        ) : (
          <>
            <div className="mb-3 text-[12px] tracking-[0.15em] text-muted-foreground">
              本月 {monthTomatoes} 炷 · 计 {formatDuration(monthSeconds)}
            </div>
            <div className="month-weekdays">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="month-grid">
              {cells.map((key, i) => {
                if (!key) {
                  return <span key={`b-${i}`} className="month-cell is-blank" aria-hidden />;
                }
                const n = Number(key.slice(8));
                const r = monthByDay.get(key);
                const isFuture = key > todayKey;
                const isToday = key === todayKey;
                const isSelected = key === activeDay;
                const isRest = monthRest.has(key);
                const label =
                  r && r.tomatoes > 0
                    ? `${r.tomatoes} 炷`
                    : isRest
                      ? "不坐"
                      : r && r.seconds > 0
                        ? "未竟"
                        : "";
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isFuture}
                    aria-pressed={isSelected}
                    title={`${cursor.month}月${n}日`}
                    onClick={() => selectDay(key)}
                    className={cn(
                      "month-cell",
                      isToday && "is-today",
                      isSelected && "is-selected",
                      isFuture && "is-future",
                    )}
                  >
                    <span className="month-day-num tabular-nums">{n}</span>
                    <span className={cn("month-day-count tabular-nums", isRest && !r?.tomatoes && "is-rest")}>
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* 日详情:点选中的那一天,看那一日的约与每一炷 */}
        <div className="day-detail" ref={detailRef} aria-live="polite">
          {detailError ? (
            <p className="day-detail-empty">此日详情没能读出来</p>
          ) : activeDay && activeDate ? (
            <>
              <div className="day-detail-head">
                <span>
                  {activeDate.getMonth() + 1}月{activeDate.getDate()}日 · 周
                  {CN_WEEK[activeDate.getDay()]}
                </span>
                {dayRec?.rest ? (
                  <span className="day-detail-tag">不坐</span>
                ) : dayRec?.vow != null ? (
                  <span className="day-detail-tag">约{cnNum(dayRec.vow)}炷</span>
                ) : null}
              </div>
              {daySessions.length === 0 ? (
                <p className="day-detail-empty">{dayRec?.rest ? "此日不坐" : "此日无课"}</p>
              ) : (
                <ul>
                  {daySessions.map((s) => (
                    <li key={s.id} className="day-detail-row">
                      <span className="day-time tabular-nums">
                        {hhmm(s.started_at)}–{hhmm(s.ended_at)}
                      </span>
                      <span className="day-dur tabular-nums">{formatDuration(s.actual_seconds)}</span>
                      <span className="day-title truncate">{s.title ?? "自在课"}</span>
                      {s.status === "abandoned" && <span className="day-tag">截课</span>}
                      {s.mark && <span className="day-mark">{MARK_LABEL[s.mark]}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="day-detail-empty">点一天，看那一日的每一炷</p>
          )}
        </div>
      </div>

      {/* 诸课:同一时段里各日课的炷数与时长,只分行不画柱 */}
      <div>
        <div className="mb-3 text-[12px] tracking-[0.3em] text-muted-foreground">
          {mode === "days" ? "近十四日 · 诸课" : "本月 · 诸课"}
        </div>
        <ul>
          {listRows.map((t) => (
            <li
              key={t.task_id ?? "none"}
              className="flex items-baseline justify-between gap-4 border-b border-ink/15 py-2.5"
            >
              <span className="min-w-0 truncate text-[14px] tracking-[0.06em]">
                {t.title ?? "自在课"}
              </span>
              <span className="shrink-0 text-[12px] tracking-[0.15em] text-muted-foreground tabular-nums">
                {t.tomatoes} 炷 · {formatDuration(t.seconds)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
