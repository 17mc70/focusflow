import { cnNum } from "./format";
import type { SessionMark } from "./types";

/* 功课的规矩:一炷一笔与「不断」怎么数。纯逻辑,不碰 React 与 Tauri */

/** 一炷一笔的三个字 */
export const MARKS: readonly { value: SessionMark; label: string }[] = [
  { value: "settled", label: "定" },
  { value: "scattered", label: "散" },
  { value: "drowsy", label: "昏" },
];

/** 本地日期 YYYY-MM-DD,与 SQL 的 date(…, 'localtime') 同一个写法 */
export function localDayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function shiftDay(key: string, delta: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return localDayKey(new Date(y, m - 1, d + delta));
}

/**
 * 连续几日。数的是算数的日子:当天坐过一炷,或明说了不坐。
 * 今天还没坐就不从今天数,从昨天数——数字早上不归零
 */
export function streakDays(today: string, counted: ReadonlySet<string>): number {
  let cursor = counted.has(today) ? today : shiftDay(today, -1);
  let n = 0;
  while (counted.has(cursor)) {
    n += 1;
    cursor = shiftDay(cursor, -1);
  }
  return n;
}

/** 「最定的时辰」把一天分成这五档;夜跨过零点 */
const BANDS = [
  { label: "晨", from: 5, to: 9 },
  { label: "上午", from: 9, to: 12 },
  { label: "下午", from: 12, to: 17 },
  { label: "晚上", from: 17, to: 22 },
  { label: "夜", from: 22, to: 5 },
];

/** 记满这么多笔才肯答 */
export const MIN_MARKS = 5;
/** 每档至少这么多笔才参与比较 */
export const MIN_BAND_MARKS = 3;

export interface MarkTally {
  /** 今日功成的炷数(「炷」只数功成) */
  total: number;
  /** 今日坐过的段数(功成 + 截课),决定「已记」的分母 */
  counted: number;
  marked: number;
  settled: number;
  scattered: number;
  drowsy: number;
}

/** 今日小计:一炷一笔落过才说话;没记过的类目省去,全记了省去「已记」 */
export function tallyLabel(t: MarkTally): string | null {
  if (t.counted <= 0 || t.marked <= 0) return null;
  const parts = [`今日${cnNum(t.total)}炷`];
  if (t.marked < t.counted) parts.push(`已记${cnNum(t.marked)}笔`);
  const cats: string[] = [];
  if (t.settled > 0) cats.push(`定${cnNum(t.settled)}`);
  if (t.scattered > 0) cats.push(`散${cnNum(t.scattered)}`);
  if (t.drowsy > 0) cats.push(`昏${cnNum(t.drowsy)}`);
  if (cats.length > 0) parts.push(cats.join(" "));
  return parts.join(" · ");
}

/**
 * 最定的时辰:取定率最高的一档,并列取先。
 * 记的不够、或没有哪一档够格,就是 null——宁可不说,不瞎说
 */
export function bestBand(
  marks: readonly { started_at: string; mark: SessionMark }[],
): string | null {
  if (marks.length < MIN_MARKS) return null;
  const tally = BANDS.map(() => ({ total: 0, settled: 0 }));
  for (const m of marks) {
    const h = new Date(m.started_at).getHours();
    const i = BANDS.findIndex((b) =>
      b.from < b.to ? h >= b.from && h < b.to : h >= b.from || h < b.to,
    );
    tally[i].total += 1;
    if (m.mark === "settled") tally[i].settled += 1;
  }
  let rate = -1;
  let label: string | null = null;
  BANDS.forEach((b, i) => {
    const t = tally[i];
    if (t.total < MIN_BAND_MARKS) return;
    const r = t.settled / t.total;
    if (r > rate) {
      rate = r;
      label = b.label;
    }
  });
  return label;
}
