import { describe, expect, it } from "vitest";
import {
  BREAK_CHOICES,
  DEFAULT_SETTINGS,
  LONG_BREAK_CHOICES,
  LONG_BREAK_EVERY_CHOICES,
  parseFocusChoice,
  parseSettings,
  sortedFocus,
} from "./settings";

describe("parseFocusChoice", () => {
  it.each([
    ["25", 25],
    [" 45 ", 45],
    ["5", 5],
    ["90", 90],
    ["4", null],
    ["91", null],
    ["2.5", null],
    ["abc", null],
    ["", null],
  ] as const)("%j → %s", (raw, expected) => {
    expect(parseFocusChoice(raw)).toBe(expected);
  });
});

describe("sortedFocus", () => {
  it("由短到长排好", () => {
    expect(sortedFocus([45, 15, 25])).toEqual([15, 25, 45]);
  });

  it("三档有重样就不成立", () => {
    expect(sortedFocus([25, 25, 45])).toBeNull();
  });

  it("不在五至九十分之间、或不是三档,都不成立", () => {
    expect(sortedFocus([15, 25, 95])).toBeNull();
    expect(sortedFocus([15, 25])).toBeNull();
    expect(sortedFocus([15, 25, 45, 60])).toBeNull();
    expect(sortedFocus([15.5, 25, 45])).toBeNull();
  });
});

describe("parseSettings", () => {
  it("没有存过、或存的不是 JSON:全部用默认", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{oops")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("null")).toEqual(DEFAULT_SETTINGS);
  });

  it("存了什么就读什么", () => {
    const saved = {
      focus: [20, 30, 50],
      breakMinutes: 10,
      longBreakEvery: 3,
      longBreakMinutes: 25,
      vow: 6,
      soundVolume: "heavy",
      autoNext: true,
    };
    expect(parseSettings(JSON.stringify(saved))).toEqual(saved);
  });

  it("哪一项不合法,就只用那一项的默认", () => {
    const saved = {
      focus: [25, 25, 45],
      breakMinutes: 7,
      longBreakEvery: "四",
      longBreakMinutes: 30,
      vow: 3,
      soundVolume: "storm",
      autoNext: "yes",
    };
    expect(parseSettings(JSON.stringify(saved))).toEqual({
      ...DEFAULT_SETTINGS,
      longBreakMinutes: 30,
    });
  });

  it("三档时长存乱了:排好,或退回默认", () => {
    expect(parseSettings(JSON.stringify({ focus: [60, 20, 40] })).focus).toEqual([20, 40, 60]);
    expect(parseSettings(JSON.stringify({ focus: [60] })).focus).toEqual(DEFAULT_SETTINGS.focus);
  });

  it("小憩与长歇的各档不重样——重了会认错是哪一种歇", () => {
    for (const b of BREAK_CHOICES) expect(LONG_BREAK_CHOICES).not.toContain(b);
  });

  it("每逢几炷至少是两炷,否则炷炷都是长歇", () => {
    for (const every of LONG_BREAK_EVERY_CHOICES) expect(every).toBeGreaterThanOrEqual(2);
  });
});
