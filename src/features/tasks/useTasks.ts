import { useCallback, useEffect, useState } from "react";
import { createTask, deleteTask, listTasks, setTaskDone, updateTaskTitle } from "@/lib/db";
import type { Task } from "@/lib/types";
import { inTauri, reportPersistError } from "@/lib/notice";

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setTasks(await listTasks());
    } catch {
      // 浏览器预览里没有数据库,静默;真机上读不出来要说一声,别让人以为日课簿空了
      if (inTauri()) reportPersistError("日课簿没能读出来，稍后再看");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const add = useCallback(
    async (title: string) => {
      const t = title.trim();
      if (!t) return;
      try {
        await createTask(t);
        await refresh();
      } catch {
        reportPersistError("这一课没能记入日课簿");
      }
    },
    [refresh],
  );

  const toggle = useCallback(
    async (task: Task) => {
      try {
        await setTaskDone(task.id, task.status !== "done");
        await refresh();
      } catch {
        reportPersistError("日课状态没能写回");
      }
    },
    [refresh],
  );

  const rename = useCallback(
    async (id: number, title: string) => {
      try {
        await updateTaskTitle(id, title);
        await refresh();
      } catch {
        reportPersistError("课名没能改过来");
      }
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: number) => {
      try {
        await deleteTask(id);
        await refresh();
      } catch {
        reportPersistError("这一课没能删去");
      }
    },
    [refresh],
  );

  return { tasks, loading, refresh, add, toggle, rename, remove };
}
