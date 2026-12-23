import solarLunar from "solarlunar-es";

/** 二十四节气,按公历年内顺序:小寒起,冬至止 */
export const TERM_NAMES = [
  "小寒", "大寒", "立春", "雨水", "惊蛰", "春分",
  "清明", "谷雨", "立夏", "小满", "芒种", "夏至",
  "小暑", "大暑", "立秋", "处暑", "白露", "秋分",
  "寒露", "霜降", "立冬", "小雪", "大雪", "冬至",
] as const;

export type Season = "spring" | "summer" | "autumn" | "winter";

export interface TermInfo {
  /** 当前所在的节气(从最近一个已过的节气起算) */
  name: string;
  /** 立春起春、立夏起夏、立秋起秋、立冬起冬 */
  season: Season;
  /** 今天是不是交节那一天 */
  isTermDay: boolean;
}

function seasonOfIndex(i: number): Season {
  // 小寒 0、大寒 1 仍属冬(立冬后);立春 2 起春;立夏 8 起夏;立秋 14 起秋;立冬 20 起冬
  if (i >= 20 || i <= 1) return "winter";
  if (i <= 7) return "spring";
  if (i <= 13) return "summer";
  return "autumn";
}

/** 某一天的节气与季节。查前一年与当年,跨年(冬至后、小寒前)也接得上 */
export function solarTermOf(date: Date): TermInfo {
  const y = date.getFullYear();
  const target = new Date(y, date.getMonth(), date.getDate()).getTime();
  let idx = 23;
  let latest = -Infinity;
  for (const yy of [y - 1, y]) {
    for (let i = 0; i < 24; i++) {
      const m = Math.floor(i / 2);
      const d = solarLunar.getTerm(yy, i + 1);
      if (d <= 0) continue;
      const t = new Date(yy, m, d).getTime();
      if (t <= target && t >= latest) {
        latest = t;
        idx = i;
      }
    }
  }
  return {
    name: TERM_NAMES[idx],
    season: seasonOfIndex(idx),
    isTermDay: latest === target,
  };
}
