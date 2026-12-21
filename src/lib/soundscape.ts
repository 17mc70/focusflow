import { useCallback, useEffect, useState } from "react";

/** 山声:五行白噪音,一次听一种 */
export type SoundKind = "rain" | "wind" | "stream" | "birds" | "crickets";


export const SOUND_CHOICES: readonly { value: SoundKind; label: string; note: string }[] = [
  { value: "rain", label: "雨", note: "一场由密转疏的雨" },
  { value: "wind", label: "松风", note: "松间过风，一呼一吸" },
  { value: "stream", label: "溪", note: "石上流过的一道溪" },
  { value: "birds", label: "林鸟", note: "林间早起的一群鸟" },
  { value: "crickets", label: "草虫", note: "入夜后的蟋蟀" },
];

/** 静下来时的那一句 */
export const QUIET_NOTE = "静下来，雨与雨霁回到计时里";

const STORAGE_KEY = "ff-soundscape";

interface Soundscape {
  /** 上一次选的那一声 */
  kind: SoundKind;
  /** 响着没有;静下来是 false */
  on: boolean;
}

function load(): Soundscape {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { kind: "rain", on: false };
    const d = JSON.parse(raw) as Partial<Soundscape>;
    const kind = SOUND_CHOICES.some((c) => c.value === d.kind) ? (d.kind as SoundKind) : "rain";
    return { kind, on: d.on === true };
  } catch {
    return { kind: "rain", on: false };
  }
}

/** 山声页的选择:点一个即响,点「静」停;存在 localStorage(ff-soundscape) */
export function useSoundscape() {
  const [s, setS] = useState(load);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }, [s]);

  /** 点一个即响(换声也即切) */
  const pick = useCallback((kind: SoundKind) => setS({ kind, on: true }), []);
  const stop = useCallback(() => setS((v) => ({ ...v, on: false })), []);

  return { kind: s.kind, on: s.on, pick, stop };
}
