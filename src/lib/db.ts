import { invoke } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import type { FocusSession, SessionMark, Task } from "./types";

/**
 * 数据访问层:只依赖 Tauri SQL 插件(及同库的事务命令 replace_backup),不依赖任何 UI,
 * 业务逻辑保持纯 TS,便于将来安卓端复用。
 */

let db: Database | null = null;

async function getDb(): Promise<Database> {
  if (!db) {
    db = await Database.load("sqlite:app.db");
  }
  return db;
}

/**
 * 口径只有一条:「炷」处处只数功成,「时长」处处算真实坐过的(功成 + 截课)。
 * 弃课不入库,自然两头都不算。alias 为 focus_sessions 的表别名,单表查询可省。
 */
const countedFocus = (alias = "") =>
  `${alias}mode = 'focus' AND ${alias}status IN ('completed', 'abandoned')`;

export async function listTasks(): Promise<Task[]> {
  const d = await getDb();
  const rows = await d.select<
    {
      id: number;
      title: string;
      status: Task["status"];
      created_at: string;
      completed_at: string | null;
      focus_seconds: number;
    }[]
  >(
    `SELECT t.id, t.title, t.status, t.created_at, t.completed_at,
            CAST(COALESCE(SUM(CASE WHEN ${countedFocus("fs.")}
                             THEN fs.actual_seconds ELSE 0 END), 0) AS INTEGER) AS focus_seconds
     FROM tasks t
     LEFT JOIN focus_sessions fs ON fs.task_id = t.id
     GROUP BY t.id
     ORDER BY CASE t.status WHEN 'todo' THEN 0 ELSE 1 END, t.created_at DESC`,
  );
  return rows;
}

export async function createTask(title: string): Promise<void> {
  const d = await getDb();
  await d.execute(
    "INSERT INTO tasks (title, status, created_at) VALUES ($1, 'todo', $2)",
    [title.trim(), new Date().toISOString()],
  );
}

export async function setTaskDone(id: number, done: boolean): Promise<void> {
  const d = await getDb();
  await d.execute(
    "UPDATE tasks SET status = $1, completed_at = $2 WHERE id = $3",
    [done ? "done" : "todo", done ? new Date().toISOString() : null, id],
  );
}

export async function updateTaskTitle(id: number, title: string): Promise<void> {
  const t = title.trim();
  if (!t) return;
  const d = await getDb();
  await d.execute("UPDATE tasks SET title = $1 WHERE id = $2", [t, id]);
}

export async function deleteTask(id: number): Promise<void> {
  const d = await getDb();
  // SQLite 外键约束默认未启用,先手动断开会话引用,避免悬空 task_id 污染统计
  await d.execute("UPDATE focus_sessions SET task_id = NULL WHERE task_id = $1", [id]);
  await d.execute("DELETE FROM tasks WHERE id = $1", [id]);
}

export interface DailyFocus {
  /** 本地日期,YYYY-MM-DD */
  day: string;
  seconds: number;
  tomatoes: number;
}

/** 最近 days 天(含今天)每日专注聚合,按本地时区切天;seconds 含截课,tomatoes 只数功成 */
export async function listDailyFocus(days: number): Promise<DailyFocus[]> {
  const d = await getDb();
  return d.select<DailyFocus[]>(
    `SELECT date(started_at, 'localtime') AS day,
            CAST(SUM(actual_seconds) AS INTEGER) AS seconds,
            CAST(SUM(status = 'completed') AS INTEGER) AS tomatoes
     FROM focus_sessions
     WHERE ${countedFocus()}
       AND date(started_at, 'localtime') >= date('now', 'localtime', $1)
     GROUP BY day
     ORDER BY day`,
    [`-${days - 1} days`],
  );
}

/** 某一段本地日期(含两端)里每日专注聚合,口径同上 */
export async function listDailyFocusBetween(from: string, to: string): Promise<DailyFocus[]> {
  const d = await getDb();
  return d.select<DailyFocus[]>(
    `SELECT date(started_at, 'localtime') AS day,
            CAST(SUM(actual_seconds) AS INTEGER) AS seconds,
            CAST(SUM(status = 'completed') AS INTEGER) AS tomatoes
     FROM focus_sessions
     WHERE ${countedFocus()}
       AND date(started_at, 'localtime') BETWEEN $1 AND $2
     GROUP BY day
     ORDER BY day`,
    [from, to],
  );
}

export interface TaskFocus {
  /** null:没绑日课,或日课已被删 */
  task_id: number | null;
  title: string | null;
  seconds: number;
  tomatoes: number;
}

/** 最近 days 天(含今天)各日课的专注聚合,按时长从多到少 */
export async function listTaskFocus(days: number): Promise<TaskFocus[]> {
  const d = await getDb();
  return d.select<TaskFocus[]>(
    `SELECT fs.task_id, t.title,
            CAST(SUM(fs.actual_seconds) AS INTEGER) AS seconds,
            CAST(SUM(fs.status = 'completed') AS INTEGER) AS tomatoes
     FROM focus_sessions fs
     LEFT JOIN tasks t ON t.id = fs.task_id
     WHERE ${countedFocus("fs.")}
       AND date(fs.started_at, 'localtime') >= date('now', 'localtime', $1)
     GROUP BY fs.task_id
     ORDER BY seconds DESC`,
    [`-${days - 1} days`],
  );
}

/** 某一段本地日期(含两端)里各日课的专注聚合,按时长从多到少 */
export async function listTaskFocusBetween(from: string, to: string): Promise<TaskFocus[]> {
  const d = await getDb();
  return d.select<TaskFocus[]>(
    `SELECT fs.task_id, t.title,
            CAST(SUM(fs.actual_seconds) AS INTEGER) AS seconds,
            CAST(SUM(fs.status = 'completed') AS INTEGER) AS tomatoes
     FROM focus_sessions fs
     LEFT JOIN tasks t ON t.id = fs.task_id
     WHERE ${countedFocus("fs.")}
       AND date(fs.started_at, 'localtime') BETWEEN $1 AND $2
     GROUP BY fs.task_id
     ORDER BY seconds DESC`,
    [from, to],
  );
}

export async function insertFocusSession(
  session: Omit<FocusSession, "id">,
): Promise<void> {
  const d = await getDb();
  await d.execute(
    `INSERT INTO focus_sessions
       (task_id, mode, started_at, ended_at, planned_seconds, actual_seconds, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      session.task_id,
      session.mode,
      session.started_at,
      session.ended_at,
      session.planned_seconds,
      session.actual_seconds,
      session.status,
    ],
  );
}

// ===== 功课:一炷一笔、今日之约、今日不坐 =====

/** 给某一炷补上一笔。功成与截课都认,按起点对上那一行 */
export async function setSessionMark(startedAt: string, mark: SessionMark): Promise<void> {
  const d = await getDb();
  await d.execute(
    "UPDATE focus_sessions SET mark = $1 WHERE mode = 'focus' AND started_at = $2",
    [mark, startedAt],
  );
}

/** 最近的一炷(功成或截课)与其一笔;一炷都没有就是 null */
export async function latestFocusMark(): Promise<{
  started_at: string;
  ended_at: string;
  mark: SessionMark | null;
} | null> {
  const d = await getDb();
  const rows = await d.select<
    { started_at: string; ended_at: string; mark: SessionMark | null }[]
  >(
    `SELECT started_at, ended_at, mark FROM focus_sessions
     WHERE mode = 'focus' AND status IN ('completed', 'abandoned')
     ORDER BY ended_at DESC LIMIT 1`,
  );
  return rows[0] ?? null;
}

/** 记过一笔的各炷:算「最定的时辰」用 */
export async function listMarks(): Promise<{ started_at: string; mark: SessionMark }[]> {
  const d = await getDb();
  return d.select(
    "SELECT started_at, mark FROM focus_sessions WHERE mode = 'focus' AND mark IS NOT NULL",
  );
}

export interface DayRecord {
  /** 本地日期,YYYY-MM-DD */
  day: string;
  /** 当日的约(炷);没定过是 null */
  vow: number | null;
  /** 明说了今日不坐 */
  rest: boolean;
}

/** 某一天的记录(今日之约、今日不坐);没有就是 null */
export async function getDayRecord(day: string): Promise<DayRecord | null> {
  const d = await getDb();
  const rows = await d.select<{ day: string; vow: number | null; rest: number }[]>(
    "SELECT day, vow, rest FROM day_records WHERE day = $1",
    [day],
  );
  const r = rows[0];
  return r ? { day: r.day, vow: r.vow, rest: r.rest === 1 } : null;
}

/** 定下某一天的约;那一行的「不坐」原样留着 */
export async function setDayVow(day: string, vow: number): Promise<void> {
  const d = await getDb();
  await d.execute(
    `INSERT INTO day_records (day, vow, rest) VALUES ($1, $2, 0)
     ON CONFLICT(day) DO UPDATE SET vow = excluded.vow`,
    [day, vow],
  );
}

/** 某一天明说不坐 / 取消;那一行的约原样留着 */
export async function setDayRest(day: string, rest: boolean): Promise<void> {
  const d = await getDb();
  await d.execute(
    `INSERT INTO day_records (day, vow, rest) VALUES ($1, NULL, $2)
     ON CONFLICT(day) DO UPDATE SET rest = excluded.rest`,
    [day, rest ? 1 : 0],
  );
}

/** 算「不断」的日子:当天至少功成一炷,或明说了不坐 */
export async function listCountedDays(): Promise<string[]> {
  const d = await getDb();
  const rows = await d.select<{ day: string }[]>(
    `SELECT DISTINCT date(started_at, 'localtime') AS day FROM focus_sessions
      WHERE mode = 'focus' AND status = 'completed'
     UNION
     SELECT day FROM day_records WHERE rest = 1`,
  );
  return rows.map((r) => r.day);
}

/** 最近 days 天(含今天)里明说不坐的日子 */
export async function listRestDays(days: number): Promise<string[]> {
  const d = await getDb();
  const rows = await d.select<{ day: string }[]>(
    `SELECT day FROM day_records
     WHERE rest = 1 AND day >= date('now', 'localtime', $1)
     ORDER BY day`,
    [`-${days - 1} days`],
  );
  return rows.map((r) => r.day);
}

/** 某一段本地日期(含两端)里明说不坐的日子 */
export async function listRestDaysBetween(from: string, to: string): Promise<string[]> {
  const d = await getDb();
  const rows = await d.select<{ day: string }[]>(
    `SELECT day FROM day_records
     WHERE rest = 1 AND day BETWEEN $1 AND $2
     ORDER BY day`,
    [from, to],
  );
  return rows.map((r) => r.day);
}

/** 有没有任何一笔算数的专注(检历空状态用;不只看近十四日) */
export async function hasAnyFocusSession(): Promise<boolean> {
  const d = await getDb();
  const rows = await d.select<{ n: number }[]>(
    `SELECT CAST(COUNT(*) AS INTEGER) AS n FROM focus_sessions WHERE ${countedFocus()}`,
  );
  return (rows[0]?.n ?? 0) > 0;
}

// ===== 今日小计与检历日详情 =====

export interface DayMarkTally {
  /** 功成的炷数:「炷」只数功成,与页脚、检历同一口径 */
  total: number;
  /** 坐过的段数(功成 + 截课),用来算「已记几笔」 */
  counted: number;
  marked: number;
  settled: number;
  scattered: number;
  drowsy: number;
}

/** 某一天的今日小计:功成炷数、坐过的段数与记过的笔数 */
export async function getDayMarkTally(day: string): Promise<DayMarkTally> {
  const d = await getDb();
  const rows = await d.select<DayMarkTally[]>(
    `SELECT CAST(COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS INTEGER) AS total,
            CAST(COUNT(*) AS INTEGER) AS counted,
            CAST(COALESCE(SUM(CASE WHEN mark IS NOT NULL THEN 1 ELSE 0 END), 0) AS INTEGER) AS marked,
            CAST(COALESCE(SUM(CASE WHEN mark = 'settled' THEN 1 ELSE 0 END), 0) AS INTEGER) AS settled,
            CAST(COALESCE(SUM(CASE WHEN mark = 'scattered' THEN 1 ELSE 0 END), 0) AS INTEGER) AS scattered,
            CAST(COALESCE(SUM(CASE WHEN mark = 'drowsy' THEN 1 ELSE 0 END), 0) AS INTEGER) AS drowsy
     FROM focus_sessions
     WHERE mode = 'focus' AND status IN ('completed', 'abandoned')
       AND date(started_at, 'localtime') = $1`,
    [day],
  );
  return rows[0] ?? { total: 0, counted: 0, marked: 0, settled: 0, scattered: 0, drowsy: 0 };
}

export interface DaySession {
  id: number;
  started_at: string;
  ended_at: string;
  actual_seconds: number;
  status: "completed" | "abandoned";
  mark: SessionMark | null;
  title: string | null;
}

/** 某一天坐过的每一炷(按起点先后),带所课与那一笔 */
export async function listDaySessions(day: string): Promise<DaySession[]> {
  const d = await getDb();
  const rows = await d.select<DaySession[]>(
    `SELECT fs.id, fs.started_at, fs.ended_at, fs.actual_seconds, fs.status, fs.mark, t.title
     FROM focus_sessions fs
     LEFT JOIN tasks t ON t.id = fs.task_id
     WHERE fs.mode = 'focus' AND fs.status IN ('completed', 'abandoned')
       AND date(fs.started_at, 'localtime') = $1
     ORDER BY fs.started_at`,
    [day],
  );
  return rows;
}

// ===== 抄录:整份导出与导回 =====

export interface BackupTask {
  id: number;
  title: string;
  status: Task["status"];
  created_at: string;
  completed_at: string | null;
}

export interface BackupSession {
  id: number;
  task_id: number | null;
  mode: FocusSession["mode"];
  started_at: string;
  ended_at: string;
  planned_seconds: number;
  actual_seconds: number;
  status: FocusSession["status"];
  mark: SessionMark | null;
}

export interface BackupDayRecord {
  day: string;
  vow: number | null;
  rest: number;
}

export interface BackupTables {
  tasks: BackupTask[];
  focusSessions: BackupSession[];
  dayRecords: BackupDayRecord[];
}

export async function dumpBackup(): Promise<BackupTables> {
  const d = await getDb();
  const tasks = await d.select<BackupTask[]>(
    "SELECT id, title, status, created_at, completed_at FROM tasks ORDER BY id",
  );
  const focusSessions = await d.select<BackupSession[]>(
    `SELECT id, task_id, mode, started_at, ended_at, planned_seconds, actual_seconds, status, mark
     FROM focus_sessions ORDER BY id`,
  );
  const dayRecords = await d.select<BackupDayRecord[]>(
    "SELECT day, vow, rest FROM day_records ORDER BY day",
  );
  return { tasks, focusSessions, dayRecords };
}

/**
 * 以一份抄录替换当前全部记录;调用方先校验过形状。
 * 整份替换走 Rust 侧一个事务:中途哪一行失败都整体回滚,不留半截库
 */
export async function replaceAllBackup(tables: BackupTables): Promise<void> {
  await invoke("replace_backup", { tables });
}
