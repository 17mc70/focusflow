import type { BackupDayRecord, BackupSession, BackupTables, BackupTask } from "./db";

/** 抄录里带的界面偏好;系统绑定(快捷键、开机自启)与进行中的计时不抄 */
export const PREFS_KEYS = [
  "ff-theme",
  "ff-sound",
  "ff-settings",
  "ff-soundscape",
  "ff-onboarded",
] as const;

export interface BackupFile extends BackupTables {
  app: "focusflow";
  version: 1;
  exportedAt: string;
  prefs: Record<string, string>;
}

export function collectPrefs(): Record<string, string> {
  const prefs: Record<string, string> = {};
  if (typeof localStorage === "undefined") return prefs;
  for (const k of PREFS_KEYS) {
    const v = localStorage.getItem(k);
    if (v != null) prefs[k] = v;
  }
  return prefs;
}

export function applyPrefs(prefs: Record<string, string>): void {
  if (typeof localStorage === "undefined") return;
  for (const k of PREFS_KEYS) {
    const v = prefs[k];
    if (typeof v === "string") localStorage.setItem(k, v);
  }
}

export function makeBackup(tables: BackupTables): BackupFile {
  return {
    app: "focusflow",
    version: 1,
    exportedAt: new Date().toISOString(),
    ...tables,
    prefs: collectPrefs(),
  };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function isTask(v: unknown): v is BackupTask {
  return (
    isObj(v) &&
    isNum(v.id) &&
    isStr(v.title) &&
    (v.status === "todo" || v.status === "done") &&
    isStr(v.created_at) &&
    (v.completed_at === null || isStr(v.completed_at))
  );
}

const MARKS = ["settled", "scattered", "drowsy"];

function isSession(v: unknown): v is BackupSession {
  return (
    isObj(v) &&
    isNum(v.id) &&
    (v.task_id === null || isNum(v.task_id)) &&
    (v.mode === "focus" || v.mode === "break") &&
    isStr(v.started_at) &&
    isStr(v.ended_at) &&
    isNum(v.planned_seconds) &&
    isNum(v.actual_seconds) &&
    (v.status === "completed" || v.status === "abandoned") &&
    (v.mark === null || (isStr(v.mark) && MARKS.includes(v.mark)))
  );
}

function isDayRecord(v: unknown): v is BackupDayRecord {
  return (
    isObj(v) &&
    isStr(v.day) &&
    (v.vow === null || isNum(v.vow)) &&
    (v.rest === 0 || v.rest === 1)
  );
}

/** 主键不许重:否则导回时插到一半才会撞约束,整份抄录都得打回 */
function keysUnique<V>(rows: readonly V[], key: (row: V) => string | number): boolean {
  return new Set(rows.map(key)).size === rows.length;
}

/** 读一份抄录:不是坐香历的、版本不对、形状不对,都当作读不出来 */
export function parseBackup(raw: string): BackupFile | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(data) || data.app !== "focusflow" || data.version !== 1) return null;
  const { tasks, focusSessions, dayRecords, prefs, exportedAt } = data;
  if (!Array.isArray(tasks) || !tasks.every(isTask)) return null;
  if (!Array.isArray(focusSessions) || !focusSessions.every(isSession)) return null;
  if (!Array.isArray(dayRecords) || !dayRecords.every(isDayRecord)) return null;
  if (!keysUnique(tasks, (t) => t.id)) return null;
  if (!keysUnique(focusSessions, (s) => s.id)) return null;
  if (!keysUnique(dayRecords, (r) => r.day)) return null;
  const cleanPrefs: Record<string, string> = {};
  if (isObj(prefs)) {
    for (const k of PREFS_KEYS) {
      const v = prefs[k];
      if (isStr(v)) cleanPrefs[k] = v;
    }
  }
  return {
    app: "focusflow",
    version: 1,
    exportedAt: isStr(exportedAt) ? exportedAt : new Date().toISOString(),
    tasks,
    focusSessions,
    dayRecords,
    prefs: cleanPrefs,
  };
}
