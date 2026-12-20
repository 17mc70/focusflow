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
    setDayVow(day, fallback).catch(() => {
      /* 数据库不可用时只留在内存里 */
    });
  }, [day, ready, done, record, fallback]);

  // 明说了不坐又坐了一炷:圈变回点
  useEffect(() => {
    if (!ready || done === 0 || !record?.rest) return;
    setLoaded({ day, record: { ...record, rest: false } });
    setDayRest(day, false).catch(() => {
      /* 同上 */
    });
  }, [day, done, record, ready]);

  const setVow = useCallback(
    (next: number) => {
      if (record?.vow != null && done >= record.vow) return;
      setLoaded({ day, record: { day, vow: next, rest: record?.rest ?? false } });
      setDayVow(day, next).catch(() => {
        /* 同上 */
      });
    },
    [day, done, record],
  );

  const setRest = useCallback(
    (rest: boolean) => {
      setLoaded({ day, record: { day, vow: record?.vow ?? null, rest } });
      setDayRest(day, rest).catch(() => {
        /* 同上 */
      });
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
export function useSessionMark(phase: Phase) {
  const [pending, setPending] = useState<PendingMark | null>(null);
  /** 本次挂载里计时器亲手交来过一炷:那就以它为准,不去问库 */
  const handedRef = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const onFocusRecorded = useCallback((session: Omit<FocusSession, "id">) => {
    handedRef.current = true;
    setPending({ started_at: session.started_at, mark: null });
  }, []);

  // 重启之后:库里最近的一炷是今天的,就接着问——点过的也端回来,起下一炷之前都还能改
  useEffect(() => {
    if (handedRef.current || phaseRef.current === "focus") return;
    latestFocusMark()
      .then((r) => {
        if (!r || handedRef.current || phaseRef.current === "focus") return;
        if (localDayKey(new Date(r.ended_at)) !== localDayKey(new Date())) return;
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
    setSessionMark(p.started_at, value).catch(() => {
      /* 写不进库也先记在界面上 */
    });
  }, []);

  return { pending, onFocusRecorded, mark };
}
