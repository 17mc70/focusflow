import { describe, expect, it } from "vitest";
import { formatDuration, greeting } from "./format";

describe("formatDuration", () => {
  it("不足一分钟说秒", () => {
    expect(formatDuration(0)).toBe("0 秒");
    expect(formatDuration(59)).toBe("59 秒");
  });

  it("按整分钟进位,不出现 60 分", () => {
    expect(formatDuration(3599)).toBe("1 小时");
    expect(formatDuration(3600 + 59 * 60 + 30)).toBe("2 小时");
    expect(formatDuration(25 * 60)).toBe("25 分钟");
    expect(formatDuration(90 * 60)).toBe("1 小时 30 分");
  });
});

describe("greeting", () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m);

  it("按钟点分时段", () => {
    expect(greeting(at(2))).toBe("夜深了");
    expect(greeting(at(6))).toBe("晨安");
    expect(greeting(at(11))).toBe("午安");
    expect(greeting(at(14))).toBe("午后");
    expect(greeting(at(18))).toBe("晚安");
  });
});
