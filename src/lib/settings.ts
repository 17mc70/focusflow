import { useCallback, useEffect, useState } from "react";

/** 凡例上的规矩。设色与听雨各管各的,不在这里 */
export interface Settings {
  /** 今日页上的三档时长(分钟),由短到长,居中一档是起课的默认 */
  focus: number[];
  /** 一炷功成之后的小憩 */
  breakMinutes: number;
  /** 今日每功成这么多炷,下一次小憩升为长歇 */
  longBreakEvery: number;
  longBreakMinutes: number;
  /** 今日之约:今天打算坐几炷。这里存的是上一次定的数目,每天先拿它垫上 */
  vow: number;
  /** 声量:五行山声的总响度三档,不动雨势的走势 */
  soundVolume: SoundVolume;
  /** 歇完自动接课:小憩与长歇走完直接起下一炷,默认关 */
  autoNext: boolean;
}

export const SOUND_VOLUME_CHOICES = [
  { value: "light", label: "轻" },
  { value: "mid", label: "中" },
  { value: "heavy", label: "响" },
] as const;
export type SoundVolume = (typeof SOUND_VOLUME_CHOICES)[number]["value"];
/** 三档只乘总响度:中就是原来的响度 */
export const SOUND_VOLUME_MUL: Record<SoundVolume, number> = { light: 0.6, mid: 1, heavy: 1.4 };

export const FOCUS_MIN = 5;
export const FOCUS_MAX = 90;
export const BREAK_CHOICES = [3, 5, 10] as const;
export const LONG_BREAK_EVERY_CHOICES = [2, 3, 4, 6] as const;
/** 与小憩的各档不重样:一段歇的长短就是它的名字,重了会认错 */
export const LONG_BREAK_CHOICES = [15, 20, 25, 30] as const;
export const VOW_CHOICES = [2, 4, 6, 8] as const;

export const DEFAULT_SETTINGS: Settings = {
  focus: [15, 25, 45],
  breakMinutes: 5,
  longBreakEvery: 4,
  longBreakMinutes: 15,
  vow: 4,
  soundVolume: "mid",
  autoNext: false,
};

const STORAGE_KEY = "ff-settings";

/** 起过第一炷就记下,首启题记从此不再出现 */
export const ONBOARDED_KEY = "ff-onboarded";

/** 一档时长:整数、五至九十分 */
export function parseFocusChoice(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= FOCUS_MIN && n <= FOCUS_MAX ? n : null;
}

/** 三档:都在五至九十分之间、各不相同;成立就按由短到长排好 */
export function sortedFocus(list: number[]): number[] | null {
  const sorted = [...list].sort((a, b) => a - b);
  const ok =
    sorted.length === 3 &&
    sorted.every(
      (n, i) =>
        Number.isInteger(n) && n >= FOCUS_MIN && n <= FOCUS_MAX && (i === 0 || n > sorted[i - 1]),
    );
  return ok ? sorted : null;
}

/** 读存下来的设置:逐项校验,哪一项不合法就用哪一项的默认 */
export function parseSettings(raw: string | null): Settings {
  let data: unknown = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = {};
  }
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const oneOf = (value: unknown, choices: readonly number[], fallback: number) =>
    typeof value === "number" && choices.some((c) => c === value) ? value : fallback;
  const focus = Array.isArray(d.focus) ? d.focus : [];
  return {
    focus:
      (focus.length === 3 && focus.every((n) => typeof n === "number")
        ? sortedFocus(focus as number[])
        : null) ?? DEFAULT_SETTINGS.focus,
    breakMinutes: oneOf(d.breakMinutes, BREAK_CHOICES, DEFAULT_SETTINGS.breakMinutes),
    longBreakEvery: oneOf(
      d.longBreakEvery,
      LONG_BREAK_EVERY_CHOICES,
      DEFAULT_SETTINGS.longBreakEvery,
    ),
    longBreakMinutes: oneOf(
      d.longBreakMinutes,
      LONG_BREAK_CHOICES,
      DEFAULT_SETTINGS.longBreakMinutes,
    ),
    vow: oneOf(d.vow, VOW_CHOICES, DEFAULT_SETTINGS.vow),
    soundVolume: SOUND_VOLUME_CHOICES.some((c) => c.value === d.soundVolume)
      ? (d.soundVolume as SoundVolume)
      : DEFAULT_SETTINGS.soundVolume,
    autoNext: typeof d.autoNext === "boolean" ? d.autoNext : DEFAULT_SETTINGS.autoNext,
  };
}

/** 凡例上的规矩,存在 localStorage;浏览器预览里照常可用,只是不落盘到别处 */
export function useSettings() {
  const [settings, setSettings] = useState(() => parseSettings(localStorage.getItem(STORAGE_KEY)));

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const update = useCallback(
    (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })),
    [],
  );

  return { settings, update };
}
