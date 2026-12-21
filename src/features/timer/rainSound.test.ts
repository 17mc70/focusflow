import { describe, expect, it } from "vitest";
import { breakLayers, gustAt, rainIntensity, soundscapeEnv } from "./rainSound";
import { SOUND_VOLUME_MUL } from "@/lib/settings";

describe("rainIntensity", () => {
  it("专注之外没有雨", () => {
    expect(rainIntensity("idle", false, 0)).toBe(0);
    expect(rainIntensity("break", false, 0.3)).toBe(0);
  });

  it("暂停即雨住", () => {
    expect(rainIntensity("focus", true, 0.3)).toBe(0);
  });

  it("专注时由密转疏:起课为一,尾声仍有两成八", () => {
    expect(rainIntensity("focus", false, 0)).toBeCloseTo(1);
    expect(rainIntensity("focus", false, 0.5)).toBeCloseTo(0.64);
    expect(rainIntensity("focus", false, 1)).toBeCloseTo(0.28);
  });
});

describe("gustAt", () => {
  it("阵在八成到一成二之间,随时间起伏", () => {
    const xs = Array.from({ length: 400 }, (_, i) => gustAt(i * 1000));
    expect(Math.min(...xs)).toBeGreaterThan(0.8);
    expect(Math.max(...xs)).toBeLessThan(1.2);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.2);
  });

  it("一秒之内只挪一点点:不是跳的", () => {
    for (let t = 0; t < 120_000; t += 1000) {
      expect(Math.abs(gustAt(t + 1000) - gustAt(t))).toBeLessThan(0.05);
    }
  });
});

describe("breakLayers", () => {
  it("晨（鸟）、昼（溪）、暮（风）、夜（虫）", () => {
    expect(breakLayers("morning", false).birds).toBeGreaterThan(0);
    expect(breakLayers("morning", false).stream).toBe(0);
    expect(breakLayers("day", false).stream).toBeGreaterThan(0);
    expect(breakLayers("day", false).crickets).toBe(0);
    expect(breakLayers("dusk", false).wind).toBeGreaterThan(0);
    expect(breakLayers("dusk", false).birds).toBe(0);
    expect(breakLayers("night", false).crickets).toBeGreaterThan(0);
    expect(breakLayers("night", false).stream).toBe(0);
  });

  it("长歇风略明显", () => {
    for (const band of ["morning", "day", "dusk", "night"] as const) {
      expect(breakLayers(band, true).wind).toBeGreaterThan(breakLayers(band, false).wind);
    }
  });
});

describe("声量三档", () => {
  it("轻 < 中 < 响,中就是原来的响度", () => {
    expect(SOUND_VOLUME_MUL.light).toBeLessThan(SOUND_VOLUME_MUL.mid);
    expect(SOUND_VOLUME_MUL.mid).toBeLessThan(SOUND_VOLUME_MUL.heavy);
    expect(SOUND_VOLUME_MUL.mid).toBe(1);
  });
});

describe("soundscapeEnv", () => {
  it("专注里随进度渐收:起课为一,尾声两成八", () => {
    expect(soundscapeEnv("focus", 0)).toBeCloseTo(1);
    expect(soundscapeEnv("focus", 1)).toBeCloseTo(0.28);
  });

  it("闲置与歇着稳在一;包络只认进度,暂停时进度不走就冻在那一刻", () => {
    expect(soundscapeEnv("idle", 0)).toBe(1);
    expect(soundscapeEnv("break", 0)).toBe(1);
    expect(soundscapeEnv("focus", 0.3)).toBeCloseTo(0.784);
  });
});
