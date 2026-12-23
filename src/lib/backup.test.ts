import { describe, expect, it } from "vitest";
import { makeBackup, parseBackup } from "./backup";

const tables = {
  tasks: [
    {
      id: 1,
      title: "读书",
      status: "todo" as const,
      created_at: "2026-12-20T01:00:00.000Z",
      completed_at: null,
    },
  ],
  focusSessions: [
    {
      id: 2,
      task_id: 1,
      mode: "focus" as const,
      started_at: "2026-12-20T01:00:00.000Z",
      ended_at: "2026-12-20T01:25:00.000Z",
      planned_seconds: 1500,
      actual_seconds: 1500,
      status: "completed" as const,
      mark: "settled" as const,
    },
  ],
  dayRecords: [{ day: "2026-12-20", vow: 4, rest: 0 }],
};

describe("parseBackup", () => {
  it("读得回自己导出的一份", () => {
    const file = makeBackup(tables);
    const back = parseBackup(JSON.stringify(file));
    expect(back).toMatchObject(tables);
    expect(back?.app).toBe("focusflow");
    expect(back?.version).toBe(1);
  });

  it("不是坐香历的、坏掉的、形状不对的都不收", () => {
    expect(parseBackup("not json")).toBeNull();
    expect(parseBackup(JSON.stringify({ app: "other", version: 1, tasks: [], focusSessions: [], dayRecords: [] }))).toBeNull();
    expect(parseBackup(JSON.stringify({ app: "focusflow", version: 2, tasks: [], focusSessions: [], dayRecords: [] }))).toBeNull();
    expect(parseBackup(JSON.stringify({ app: "focusflow", version: 1, tasks: {}, focusSessions: [], dayRecords: [] }))).toBeNull();
    expect(
      parseBackup(
        JSON.stringify({
          app: "focusflow",
          version: 1,
          tasks: [{ id: 1, title: "缺字段" }],
          focusSessions: [],
          dayRecords: [],
        }),
      ),
    ).toBeNull();
  });

  it("主键重了的也不收", () => {
    const dupTasks = { ...tables, tasks: [...tables.tasks, { ...tables.tasks[0], title: "重号" }] };
    const dupSessions = { ...tables, focusSessions: [...tables.focusSessions, { ...tables.focusSessions[0] }] };
    const dupDays = { ...tables, dayRecords: [...tables.dayRecords, { ...tables.dayRecords[0] }] };
    for (const bad of [dupTasks, dupSessions, dupDays]) {
      expect(parseBackup(JSON.stringify(makeBackup(bad)))).toBeNull();
    }
  });
});
