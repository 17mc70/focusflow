import { useEffect, useId, useState } from "react";
import {
  listCountedDays,
  listDailyFocus,
  listMarks,
  listRestDays,
  listTaskFocus,
  type DailyFocus,
  type TaskFocus,
} from "@/lib/db";
import { cnNum, formatDuration } from "@/lib/format";
import { bestBand, streakDays } from "@/lib/practice";
import { cn } from "@/lib/utils";
import { useToday } from "@/lib/useToday";
import { InkWashFilter, ridgePath } from "@/components/MountainScene";

const DAYS = 14;
const CN_WEEK = ["日", "一", "二", "三", "四", "五", "六"];

/* 山峦图的画幅:十四日各占一格,峰高 = 当日专注时长,无课的日子是平地 */
const CHART_W = 700;
const CHART_H = 132;
const BASE_Y = 116;
const PEAK_H = 96;

function localDay(offsetDays: number): { key: string; d: Date } {
  const d = new Date();
  d.setDate(d.getDate() - offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return { key: `${d.getFullYear()}-${m}-${day}`, d };
}

/** 检历:近十四日连成一排山峦,同基线逐日可比 */
export function StatsView() {
  const [rows, setRows] = useState<DailyFocus[] | null>(null);
  const [tasks, setTasks] = useState<TaskFocus[]>([]);
  /** 算「不断」的日子、明说不坐的日子、最定的时辰 */
  const [counted, setCounted] = useState<ReadonlySet<string>>(new Set());
  const [restDays, setRestDays] = useState<ReadonlySet<string>>(new Set());
  const [band, setBand] = useState<string | null>(null);
  const day = useToday();
  const id = useId();

  useEffect(() => {
    listDailyFocus(DAYS)
      .then(setRows)
      .catch(() => setRows([]));
    listTaskFocus(DAYS)
      .then(setTasks)
      .catch(() => setTasks([]));
    listCountedDays()
      .then((d) => setCounted(new Set(d)))
      .catch(() => setCounted(new Set()));
    listRestDays(DAYS)
      .then((d) => setRestDays(new Set(d)))
      .catch(() => setRestDays(new Set()));
    listMarks()
      .then((m) => setBand(bestBand(m)))
      .catch(() => setBand(null));
  }, [day]);

  if (rows === null) return null;

  const byDay = new Map(rows.map((r) => [r.day, r]));
  const days = Array.from({ length: DAYS }, (_, i) => localDay(DAYS - 1 - i));
  const today = days[days.length - 1].key;
  const todayRow = byDay.get(today) ?? { day: today, seconds: 0, tomatoes: 0 };
  const weekSeconds = days
    .slice(-7)
    .reduce((s, { key }) => s + (byDay.get(key)?.seconds ?? 0), 0);
  const totalSeconds = rows.reduce((s, r) => s + r.seconds, 0);

  if (totalSeconds === 0) {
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

  const figures: [string, string][] = [
    ["今日炷数", String(todayRow.tomatoes)],
    ["今日专注", formatDuration(todayRow.seconds)],
    ["近七日", formatDuration(weekSeconds)],
  ];

  return (
    <div className="animate-in-up relative mx-auto flex h-full w-full max-w-[680px] flex-col gap-5 overflow-y-auto px-8 py-8">
      <h1 className="text-[20px] font-bold tracking-[0.35em]">检历</h1>

      <div className="grid grid-cols-3 gap-4">
        {figures.map(([label, value]) => (
          <div key={label}>
            <div className="text-[11px] tracking-[0.3em] text-muted-foreground">{label}</div>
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
        <div className="mb-3 text-[11px] tracking-[0.3em] text-muted-foreground">
          近十四日 · 山峦
        </div>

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
            return (
              <div
                key={key}
                title={`${key}: ${r ? `${formatDuration(r.seconds)} · ${r.tomatoes} 炷` : "无课"}`}
                className="flex flex-col items-center gap-0.5 pt-1"
              >
                <span
                  className={cn(
                    "text-[11px] tabular-nums",
                    isToday ? "text-cinnabar" : "text-muted-foreground",
                  )}
                >
                  {d.getMonth() + 1}/{d.getDate()}
                </span>
                <span className="text-[14px] leading-5 tabular-nums">
                  {r ? (
                    <>
                      {r.tomatoes}
                      <span className="ml-0.5 text-[10px] text-muted-foreground">炷</span>
                    </>
                  ) : restDays.has(key) ? (
                    <span className="text-[11px] text-muted-foreground/60">不坐</span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground/60">无课</span>
                  )}
                </span>
                <span className="text-[10px] tracking-[0.15em] text-muted-foreground">
                  周{CN_WEEK[d.getDay()]}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-2.5 flex justify-between text-[11px] tracking-[0.15em] text-muted-foreground">
          <span>
            {days[0].d.getMonth() + 1}月{days[0].d.getDate()}日
          </span>
          <span>今日</span>
        </div>
      </div>

      {/* 诸课:同一时段里各日课的炷数与时长,只分行不画柱 */}
      <div>
        <div className="mb-3 text-[11px] tracking-[0.3em] text-muted-foreground">
          近十四日 · 诸课
        </div>
        <ul>
          {tasks.map((t) => (
            <li
              key={t.task_id ?? "none"}
              className="flex items-baseline justify-between gap-4 border-b border-ink/15 py-2.5"
            >
              <span className="min-w-0 truncate text-[14px] tracking-[0.06em]">
                {t.title ?? "自在课"}
              </span>
              <span className="shrink-0 text-[11px] tracking-[0.15em] text-muted-foreground tabular-nums">
                {t.tomatoes} 炷 · {formatDuration(t.seconds)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
