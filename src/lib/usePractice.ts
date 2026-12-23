import { useCallback, useEffect, useRef, useState } from "react";
import {
  getDayRecord,
  latestFocusMark,
  setDayRest,
  setDayVow,
  setSessionMark,
  type DayRecord,
} from "./db";
import { localDayKey } from "./practice";
import { reportPersistError } from "./notice";
import type { FocusSession, SessionMark } from "./types";

type Phase = "idle" | "focus" | "break";

/**
 * 今日之约与今日不坐。当日的记录落在库里;没定过的约先拿凡例上的数目垫上。
 * 印落则约定:坐满之后 setVow 不再生效
 */
export function useDayVow(day: string, fallback: number, done: number) {
  // null:这一天的记录还没读回来,先别按旧数据落笔
  const [loaded, setLoaded] = useState<{ day: string; record: DayRecord | null } | null>(null);

  useEffect(() => {
    getDayRecord(day)
      .then((record) => setLoaded({ day, record }))
      .catch(() => setLoaded({ day, record: null }));
  }, [day]);

  const record = loaded?.day === day ? loaded.record : null;
  const ready = loaded?.day === day;
  const vow = record?.vow ?? fallback;
  const sealed = record?.vow != null && done >= record.vow;

  // 起过第一炷,当日的约就落库:往后的历要知道那一天许的是几炷
  useEffect(() => {
    if (!ready || done === 0 || record?.vow != null) return;
    setLoaded({ day, record: { day, vow: fallback, rest: record?.rest ?? false } });
    setDayVow(day, fallback).catch(() => reportPersistError("今日之约没能落库"));
  }, [day, ready, done, record, fallback]);

  // 明说了不坐又坐了一炷:圈变回点
  useEffect(() => {
    if (!ready || done === 0 || !record?.rest) return;
    setLoaded({ day, record: { ...record, rest: false } });
    setDayRest(day, false).catch(() => reportPersistError("今日不坐没能写回"));
  }, [day, done, record, ready]);

  const setVow = useCallback(
    (next: number) => {
      if (record?.vow != null && done >= record.vow) return;
      // 先落库再改界面:检历页跟着刷新时读到的已是新约,不会读到旧值
      void setDayVow(day, next)
        .then(() => setLoaded({ day, record: { day, vow: next, rest: record?.rest ?? false } }))
        .catch(() => reportPersistError("今日之约没能落库"));
    },
    [day, done, record],
  );

  const setRest = useCallback(
    (rest: boolean) => {
      void setDayRest(day, rest)
        .then(() => setLoaded({ day, record: { day, vow: record?.vow ?? null, rest } }))
        .catch(() => reportPersistError("今日不坐没能写回"));
    },
    [day, record],
  );

  return { vow, sealed, rest: record?.rest ?? false, setVow, setRest };
}

export interface PendingMark {
  /** 那一炷的起点:库里按它对上那一行 */
  started_at: string;
  mark: SessionMark | null;
}

/**
 * 一炷一笔:功成或截课之后、起下一炷之前,问这一炷坐得怎样。起了课就收
 */
export function useSessionMark(phase: Phase, onMarked?: () => void) {
  const [pending, setPending] = useState<PendingMark | null>(null);
  /** 本次挂载里计时器亲手交来过一炷:那就以它为准,不去问库 */
  const handedRef = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const onMarkedRef = useRef(onMarked);
  onMarkedRef.current = onMarked;

  const onFocusRecorded = useCallback((session: Omit<FocusSession, "id">) => {
    handedRef.current = true;
    setPending({ started_at: session.started_at, mark: null });
  }, []);

  // 重启之后:库里最近的一炷是今天的,就接着问——点过的也端回来,起下一炷之前都还能改
  // 按起点认日子,与 SQL 里 date(started_at,'localtime') 的归日口径一致;跨零点的长课不混到次日
  useEffect(() => {
    if (handedRef.current || phaseRef.current === "focus") return;
    latestFocusMark()
      .then((r) => {
        if (!r || handedRef.current || phaseRef.current === "focus") return;
        if (localDayKey(new Date(r.started_at)) !== localDayKey(new Date())) return;
        setPending({ started_at: r.started_at, mark: r.mark });
      })
      .catch(() => {
        /* 数据库不可用(如浏览器预览)时没有可问的 */
      });
  }, []);

  // 起了课就定:上一炷的那一笔从此不再改
  useEffect(() => {
    if (phase === "focus") setPending(null);
  }, [phase]);

  const mark = useCallback((value: SessionMark) => {
    const p = pendingRef.current;
    if (!p) return;
    setPending({ ...p, mark: value });
    setSessionMark(p.started_at, value)
      .then(() => onMarkedRef.current?.())
      .catch(() => reportPersistError("这一笔没能记下"));
  }, []);

  return { pending, onFocusRecorded, mark };
}
