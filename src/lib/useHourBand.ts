import { useEffect, useState } from "react";

export type HourBand = "morning" | "day" | "dusk" | "night";

function bandOf(d: Date): HourBand {
  const h = d.getHours();
  if (h < 5) return "night";
  if (h < 8) return "morning";
  if (h < 16) return "day";
  if (h < 19) return "dusk";
  return "night";
}

/** 当前时辰:晨 / 昼 / 暮 / 夜,只用来偏一点纸色、决定出不出月 */
export function useHourBand(): HourBand {
  const [band, setBand] = useState(() => bandOf(new Date()));

  useEffect(() => {
    const id = setInterval(() => setBand(bandOf(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);

  return band;
}
