import { describe, expect, it } from "vitest";
import { solarTermOf } from "./terms";

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

describe("solarTermOf", () => {
  it("交节当天认得出,并给出季节", () => {
    expect(solarTermOf(d(2026, 2, 4))).toEqual({ name: "立春", season: "spring", isTermDay: true });
    expect(solarTermOf(d(2026, 6, 21))).toEqual({ name: "夏至", season: "summer", isTermDay: true });
    expect(solarTermOf(d(2026, 12, 22))).toEqual({ name: "冬至", season: "winter", isTermDay: true });
  });

  it("交节前后:前一天仍是上一个节气,后一天承这一个", () => {
    expect(solarTermOf(d(2026, 2, 3)).name).toBe("大寒");
    expect(solarTermOf(d(2026, 2, 3)).season).toBe("winter");
    expect(solarTermOf(d(2026, 2, 5))).toEqual({ name: "立春", season: "spring", isTermDay: false });
  });

  it("跨年:元旦还在上一年冬至里", () => {
    expect(solarTermOf(d(2027, 1, 1))).toEqual({ name: "冬至", season: "winter", isTermDay: false });
    expect(solarTermOf(d(2027, 1, 5))).toEqual({ name: "小寒", season: "winter", isTermDay: true });
  });

  it("四季的分界按四立走", () => {
    expect(solarTermOf(d(2026, 5, 4)).season).toBe("spring");
    expect(solarTermOf(d(2026, 5, 5))).toEqual({ name: "立夏", season: "summer", isTermDay: true });
    expect(solarTermOf(d(2026, 8, 6)).season).toBe("summer");
    expect(solarTermOf(d(2026, 8, 7))).toEqual({ name: "立秋", season: "autumn", isTermDay: true });
    expect(solarTermOf(d(2026, 11, 6)).season).toBe("autumn");
    expect(solarTermOf(d(2026, 11, 7))).toEqual({ name: "立冬", season: "winter", isTermDay: true });
  });
});
