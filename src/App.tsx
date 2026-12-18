import { useCallback, useEffect, useRef, useState } from "react";
import { Masthead, type ViewId } from "@/components/Masthead";
import { FooterBar } from "@/components/FooterBar";
import { MountainRange } from "@/components/MountainScene";
import { TimerView } from "@/features/timer/TimerView";
import { useTimer } from "@/features/timer/useTimer";
import { TasksView } from "@/features/tasks/TasksView";
import { useTasks } from "@/features/tasks/useTasks";
import { StatsView } from "@/features/stats/StatsView";
import { listDailyFocus } from "@/lib/db";
import { useTheme } from "@/lib/useTheme";
import { useHourBand } from "@/lib/useHourBand";
import { useToday } from "@/lib/useToday";

export default function App() {
  const [view, setView] = useState<ViewId>("timer");
  const { tasks, refresh, add, toggle, rename, remove } = useTasks();
  const { theme, setTheme } = useTheme();
  const day = useToday();
  const [today, setToday] = useState<{ tomatoes: number; seconds: number }>({
    tomatoes: 0,
    seconds: 0,
  });

  const refreshToday = useCallback(() => {
    listDailyFocus(1)
      .then((rows) => {
        const t = rows[rows.length - 1];
        setToday(t ?? { tomatoes: 0, seconds: 0 });
      })
      .catch(() => setToday({ tomatoes: 0, seconds: 0 }));
  }, []);

  const timer = useTimer({
    onFocusComplete: () => {
      refresh();
      refreshToday();
    },
    completedToday: today.tomatoes,
  });

  useEffect(() => {
    refreshToday();
  }, [refreshToday, timer.state.phase, day]);

  // 空格:起课 / 暂停 / 续课。输入框与可编辑区内不抢键
  const timerRef = useRef(timer);
  timerRef.current = timer;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (
        el?.isContentEditable ||
        el?.tagName === "INPUT" ||
        el?.tagName === "TEXTAREA" ||
        el?.tagName === "SELECT"
      ) {
        return;
      }
      e.preventDefault();
      const { state, actions } = timerRef.current;
      if (state.phase === "idle") actions.start(state.taskId);
      else actions.togglePause();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const todoTasks = tasks.filter((t) => t.status === "todo");
  const hourBand = useHourBand();

  return (
    <div
      className="app flex h-screen flex-col overflow-hidden"
      data-phase={timer.state.phase}
      data-paused={timer.state.paused ? "true" : undefined}
      data-hour={hourBand}
    >
      <Masthead view={view} onChange={setView} />
      {/* clip 而非 hidden:雨层斜着伸出纸面约两百像素,overflow-hidden 的盒子仍可被焦点或脚本滚动,会把倒计时顶出视野。
          clip 之后它不再是滚动容器,min-height:auto 会按内容算而撑破版面,所以要配 min-h-0 */}
      <main className="relative min-h-0 flex-1 overflow-clip">
        {/* 日课簿与检历页底留一重极淡远山,换页不出画 */}
        {view !== "timer" && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[176px] opacity-50" aria-hidden>
            <MountainRange phase={timer.state.phase} className="h-full" faint />
          </div>
        )}
        {view === "timer" ? (
          <TimerView timer={timer} tasks={todoTasks} />
        ) : view === "tasks" ? (
          <TasksView
            tasks={tasks}
            onAdd={add}
            onToggle={toggle}
            onRename={rename}
            onRemove={remove}
          />
        ) : (
          <StatsView />
        )}
      </main>
      <FooterBar
        today={today}
        celebrateKey={timer.celebrateKey}
        theme={theme}
        onThemeChange={setTheme}
      />
    </div>
  );
}
