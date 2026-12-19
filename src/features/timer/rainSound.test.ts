import { describe, expect, it } from "vitest";
import { rainIntensity } from "./rainSound";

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
