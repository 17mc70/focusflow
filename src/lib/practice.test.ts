import { describe, expect, it } from "vitest";
import { bestBand, localDayKey, streakDays, tallyLabel } from "./practice";
import type { SessionMark } from "./types";

const days = (...keys: string[]) => new Set(keys);

describe("localDayKey", () => {
  it("补零,按本地时区", () => {
    expect(localDayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(localDayKey(new Date(2026, 11, 20))).toBe("2026-12-20");
  });
});

describe("streakDays", () => {
  it("一天都没坐:零", () => {
    expect(streakDays("2026-12-20", days())).toBe(0);
    expect(streakDays("2026-12-20", days("2026-12-18"))).toBe(0);
  });

  it("今天坐过,就从今天数起", () => {
    const counted = days("2026-12-20", "2026-12-19", "2026-12-18");
    expect(streakDays("2026-12-20", counted)).toBe(3);
  });

  it("今天还没坐,从昨天数起——数字早上不归零", () => {
    const counted = days("2026-12-19", "2026-12-18");
    expect(streakDays("2026-12-20", counted)).toBe(2);
  });

  it("中间断一天就停在那里", () => {
    const counted = days("2026-12-20", "2026-12-19", "2026-12-17", "2026-12-16");
    expect(streakDays("2026-12-20", counted)).toBe(2);
  });

  it("跨月、跨年照数", () => {
    expect(streakDays("2026-12-01", days("2026-12-01", "2026-11-30", "2026-11-29"))).toBe(3);
    expect(streakDays("2027-01-01", days("2027-01-01", "2026-12-31", "2026-12-30"))).toBe(3);
  });
});

/** 某天某时起的一炷 */
const at = (hour: number, mark: SessionMark) => ({
  started_at: new Date(2026, 11, 15, hour, 7).toISOString(),
  mark,
});

describe("bestBand", () => {
  it("记的不够五笔:不说", () => {
    expect(bestBand([])).toBeNull();
    expect(bestBand([at(9, "settled"), at(10, "settled"), at(14, "settled"), at(20, "settled")])).toBeNull();
  });

  it("取定率最高的一档", () => {
    const marks = [
      at(10, "settled"),
      at(11, "settled"),
      at(9, "scattered"),
      at(14, "settled"),
      at(15, "scattered"),
      at(16, "drowsy"),
    ];
    expect(bestBand(marks)).toBe("上午");
  });

  it("每档不足三笔的不参与,哪怕它全定", () => {
    const marks = [
      at(6, "settled"),
      at(7, "settled"),
      at(10, "settled"),
      at(11, "settled"),
      at(9, "scattered"),
      at(10, "settled"),
    ];
    expect(bestBand(marks)).toBe("上午");
  });

  it("没有哪一档够格:不说", () => {
    const marks = [at(6, "settled"), at(10, "settled"), at(14, "settled"), at(18, "settled"), at(23, "settled")];
    expect(bestBand(marks)).toBeNull();
  });

  it("并列取先", () => {
    const marks = [
      at(10, "settled"),
      at(11, "settled"),
      at(9, "scattered"),
      at(14, "settled"),
      at(15, "settled"),
      at(13, "scattered"),
    ];
    expect(bestBand(marks)).toBe("上午");
  });

  it("夜跨过零点:二十三时与凌晨两点是同一档", () => {
    const marks = [
      at(23, "settled"),
      at(2, "drowsy"),
      at(0, "settled"),
      at(21, "settled"),
      at(10, "scattered"),
    ];
    expect(bestBand(marks)).toBe("夜");
  });
});

describe("tallyLabel", () => {
  it("没记过一笔就不说话", () => {
    expect(
      tallyLabel({ total: 3, counted: 3, marked: 0, settled: 0, scattered: 0, drowsy: 0 }),
    ).toBeNull();
    expect(
      tallyLabel({ total: 0, counted: 0, marked: 0, settled: 0, scattered: 0, drowsy: 0 }),
    ).toBeNull();
  });

  it("部分记过:列出已记笔数与各类目,零类目省去", () => {
    expect(
      tallyLabel({ total: 3, counted: 3, marked: 2, settled: 1, scattered: 1, drowsy: 0 }),
    ).toBe("今日三炷 · 已记二笔 · 定一 散一");
  });

  it("全部记过:省去已记笔数", () => {
    expect(
      tallyLabel({ total: 3, counted: 3, marked: 3, settled: 2, scattered: 0, drowsy: 1 }),
    ).toBe("今日三炷 · 定二 昏一");
  });

  it("有截课时:炷只数功成,已记一笔按坐过的段数算", () => {
    expect(
      tallyLabel({ total: 3, counted: 4, marked: 2, settled: 1, scattered: 1, drowsy: 0 }),
    ).toBe("今日三炷 · 已记二笔 · 定一 散一");
    expect(
      tallyLabel({ total: 3, counted: 4, marked: 4, settled: 2, scattered: 1, drowsy: 1 }),
    ).toBe("今日三炷 · 定二 散一 昏一");
  });

  it("只有截课也记了笔:不虚报成炷", () => {
    expect(
      tallyLabel({ total: 0, counted: 1, marked: 1, settled: 1, scattered: 0, drowsy: 0 }),
    ).toBe("今日零炷 · 定一");
  });
});
