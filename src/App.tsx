import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { Masthead, type ViewId } from "@/components/Masthead";
import { FooterBar } from "@/components/FooterBar";
import { CompactBar } from "@/components/CompactBar";
import { MountainRange } from "@/components/MountainScene";
import { TimerView } from "@/features/timer/TimerView";
import { useTimer } from "@/features/timer/useTimer";
import { rainSound } from "@/features/timer/rainSound";
import { TasksView } from "@/features/tasks/TasksView";
import { useTasks } from "@/features/tasks/useTasks";
import { StatsView } from "@/features/stats/StatsView";
import { SettingsView } from "@/features/settings/SettingsView";
import { useSoundscape, type SoundKind } from "@/lib/soundscape";
import { getDayMarkTally, listDailyFocus } from "@/lib/db";
import { useTheme } from "@/lib/useTheme";
import { useHourBand } from "@/lib/useHourBand";
import { useToday } from "@/lib/useToday";
import { ONBOARDED_KEY, useSettings, type Settings } from "@/lib/settings";
import { localDayKey, tallyLabel, type MarkTally } from "@/lib/practice";
import { inTauri, reportPersistError, subscribePersistError } from "@/lib/notice";
import { solarTermOf } from "@/lib/terms";
import { useDayVow, useSessionMark } from "@/lib/usePractice";
import { shortcutCapture, useNativeSettings } from "@/lib/useNativeSettings";
import { shortcutLabel } from "@/lib/hotkey";
import type { FocusSession, Task } from "@/lib/types";

const SOUND_KEY = "ff-sound";

/** 只认一个监听器的小工具:预览环境里没有事件通道,静默降级 */
function useTauriEvent<T>(name: string, onEvent: (payload: T) => void) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen<T>(name, (e) => handlerRef.current(e.payload))
      .then((off) => {
        if (disposed) off();
        else unlisten = off;
      })
      .catch(() => {
        /* 浏览器预览时无事件通道,静默降级 */
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [name]);
}

export default function App() {
  const [view, setView] = useState<ViewId>("timer");
  const { tasks, refresh, add, toggle, rename, remove } = useTasks();
  const { theme, setTheme } = useTheme();
  const day = useToday();
  const [today, setToday] = useState<{ tomatoes: number; seconds: number }>({
    tomatoes: 0,
    seconds: 0,
  });
  /** 听雨默认开;不想要的人点一下页脚就关 */
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem(SOUND_KEY) !== "off");
  /** 是否收成了小窗。真伪在 Rust 侧的窗口上,这里只跟着换版式 */
  const [compact, setCompact] = useState(false);
  /** 窗口是否露在桌面上。藏进托盘后画面没人看:动画停摆、雨势不再逐帧更新 */
  const [shown, setShown] = useState(true);
  const { settings, update: updateSettings } = useSettings();
  const { native, setAutostart, setShortcut } = useNativeSettings();
  /** 山声:选中的那一行白噪音,随时能放 */
  const sound = useSoundscape();
  const todayKey = localDayKey(day);
  /** 当前节气与季节:刊头写节气名,山境按季节偏一点色 */
  const term = useMemo(() => solarTermOf(day), [day]);
  /** 今日之约与今日不坐:按天记在库里 */
  const dayVow = useDayVow(todayKey, settings.vow, today.tomatoes);
  /** 今日小计:一炷一笔落过才有的一行小字 */
  const [tally, setTally] = useState<MarkTally | null>(null);
  const refreshTally = useCallback(() => {
    getDayMarkTally(todayKey)
      .then(setTally)
      .catch(() => setTally(null));
  }, [todayKey]);
  /** 从凡例里重看题记;不在闲置时先挂着,回到闲置再端出来 */
  const [replayIntro, setReplayIntro] = useState(false);
  /** 写入失败的轻声提示:行内浮一行,四秒后自退 */
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const off = subscribePersistError((message) => {
      setNotice(message);
      if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4200);
    });
    return () => {
      off();
      if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);
  const replayShown = useCallback(() => setReplayIntro(false), []);
  const handleReplayIntro = useCallback(() => {
    localStorage.removeItem(ONBOARDED_KEY);
    setReplayIntro(true);
    setView("timer");
  }, []);
  /** 一炷一笔的钩子要读计时相位,计时器入库时又要交给它:中间隔一个 ref */
  const sessionMarkRef = useRef<ReturnType<typeof useSessionMark> | null>(null);

  useEffect(() => {
    localStorage.setItem(SOUND_KEY, soundOn ? "on" : "off");
  }, [soundOn]);

  const refreshToday = useCallback(() => {
    listDailyFocus(1)
      .then((rows) => {
        const t = rows[rows.length - 1];
        setToday(t ?? { tomatoes: 0, seconds: 0 });
      })
      .catch(() => {
        setToday({ tomatoes: 0, seconds: 0 });
        if (inTauri()) reportPersistError("今日的记录没能读出来，稍后再看");
      });
  }, []);

  // 回调要稳:useTimer 的滴答与段末结算依赖它们,每帧换新函数会把定时器反复重启
  const handleFocusComplete = useCallback(() => {
    refresh();
    refreshToday();
    refreshTally();
  }, [refresh, refreshToday, refreshTally]);
  const handleFocusRecorded = useCallback((session: Omit<FocusSession, "id">) => {
    sessionMarkRef.current?.onFocusRecorded(session);
  }, []);

  const timer = useTimer({
    onFocusComplete: handleFocusComplete,
    onFocusRecorded: handleFocusRecorded,
    completedToday: today.tomatoes,
    soundOn,
    settings,
  });
  const sessionMark = useSessionMark(timer.state.phase, refreshTally);
  sessionMarkRef.current = sessionMark;

  // 今日小计随相位与日期刷新;落笔保存成功后另由 onMarked 刷新
  useEffect(() => {
    refreshTally();
  }, [refreshTally, timer.state.phase]);

  // 初始窗口形态(收窗与否、是否藏在托盘)由 Rust 侧说了算,免得刚挂载时事件已错过
  useEffect(() => {
    invoke<{ shown: boolean; compact: boolean }>("get_shell_state")
      .then((s) => {
        setShown(s.shown);
        setCompact(s.compact);
      })
      .catch(() => {
        /* 浏览器预览时无原生命令,静默降级 */
      });
  }, []);

  // 重看题记:回到闲置时把「还没起过课」的记号清掉,让今日页重新读出题记
  useEffect(() => {
    if (!replayIntro || timer.state.phase !== "idle") return;
    localStorage.removeItem(ONBOARDED_KEY);
  }, [replayIntro, timer.state.phase]);

  /** 有可问的一笔时,交给今日页与小窗的那句话 */
  const markHandle = useMemo(
    () =>
      sessionMark.pending
        ? { value: sessionMark.pending.mark, onPick: sessionMark.mark }
        : null,
    [sessionMark.pending, sessionMark.mark],
  );

  // 凡例上改了日课:那是「上一次定的数目」,今天的约也跟着改——今天的印落了就不改
  const changeSettings = useCallback(
    (patch: Partial<Settings>) => {
      updateSettings(patch);
      if (patch.vow !== undefined) dayVow.setVow(patch.vow);
    },
    [updateSettings, dayVow.setVow],
  );

  useEffect(() => {
    refreshToday();
  }, [refreshToday, timer.state.phase, day]);

  // 起过第一炷就记下,首启题记从此不再出现。记在这里:人停在别的页上时经快捷键起的课,今日页并不在场
  useEffect(() => {
    if (timer.state.phase !== "idle") localStorage.setItem(ONBOARDED_KEY, "1");
  }, [timer.state.phase]);

  // 起课 / 暂停 / 续课:闲置就起课,否则切换暂停。空格、全局快捷键共用
  const timerRef = useRef(timer);
  timerRef.current = timer;
  /** 勾竟或删去当前绑定的日课时,先让计时解绑成自在课,不留悬空的 task_id */
  const toggleTask = useCallback(
    async (t: Task) => {
      if (timerRef.current.state.taskId === t.id) timerRef.current.actions.unbindTask(t.id);
      await toggle(t);
    },
    [toggle],
  );
  const removeTask = useCallback(
    async (id: number) => {
      if (timerRef.current.state.taskId === id) timerRef.current.actions.unbindTask(id);
      await remove(id);
    },
    [remove],
  );
  const toggleFromKey = useCallback(() => {
    const { state, actions } = timerRef.current;
    if (state.phase === "idle") actions.start(state.taskId);
    else actions.togglePause();
  }, []);

  // 空格:只在输入框与可编辑区内让位;焦点停在按钮上也照样管计时。
  // 按钮的默认空格激活被 preventDefault 拦下,回车仍可点按钮
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || el?.closest("input, textarea, select, [contenteditable='true']")) {
        return;
      }
      e.preventDefault();
      toggleFromKey();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleFromKey]);

  // 全局快捷键:在任何窗口里都等同空格。凡例页正在录新快捷键时按下的不算
  useTauriEvent("global-toggle", () => {
    if (shortcutCapture.active()) return;
    toggleFromKey();
  });
  useTauriEvent<boolean>("compact-changed", (isCompact) => setCompact(isCompact === true));
  useTauriEvent<boolean>("shown-changed", (isShown) => setShown(isShown !== false));
  // 托盘「山声 ▸」子菜单:点哪一声即响,点「静」停;点任意一声都把「闻声」打开
  useTauriEvent<string>("tray-sound", (key) => {
    if (key === "none") sound.stop();
    else {
      sound.pick(key as SoundKind);
      setSoundOn(true);
    }
  });

  // 收窗 / 展开经 Rust 改窗口,回来再由 compact-changed 换版式;
  // 浏览器预览里发不出去这个事件,就地切换以便预览小窗
  const toggleCompact = useCallback(() => {
    emit("toggle-compact").catch(() => setCompact((v) => !v));
  }, []);

  const todoTasks = tasks.filter((t) => t.status === "todo");
  const hourBand = useHourBand();
  const subject = todoTasks.find((t) => t.id === timer.state.taskId)?.title ?? "";

  // 山声:选中的那一声即响;静下来,声音就还给计时的雨与雨霁
  useEffect(() => {
    rainSound.setSoundscape(sound.on ? sound.kind : null);
  }, [sound.on, sound.kind]);

  // 山声的选择报给托盘,子菜单的勾跟着走
  useEffect(() => {
    emit("soundscape-changed", { kind: sound.kind, on: sound.on }).catch(() => {
      /* 浏览器预览时无事件通道,静默降级 */
    });
  }, [sound.kind, sound.on]);

  // 计时每跳一次报给声路:专注落雨、歇时雨霁(余滴、松风、随时辰的鸟 / 溪 / 虫)、阵的时刻
  useEffect(() => {
    rainSound.setTimer({
      phase: timer.state.phase,
      paused: timer.state.paused,
      progress: timer.progress,
      now: timer.now,
      band: hourBand,
      long: timer.longBreak,
    });
  }, [timer.state.phase, timer.state.paused, timer.progress, timer.now, hourBand, timer.longBreak]);

  return (
    <div
      className="app flex h-screen flex-col overflow-hidden"
      data-phase={timer.state.phase}
      data-paused={timer.state.paused ? "true" : undefined}
      data-hour={hourBand}
      data-season={term.season}
      data-compact={compact ? "true" : undefined}
      data-hidden={shown ? undefined : "true"}
    >
        {compact ? (
          <CompactBar
            timer={timer}
            subject={subject}
            todayTomatoes={today.tomatoes}
            onExpand={toggleCompact}
            mark={markHandle}
          />
        ) : (
        <>
          <Masthead view={view} onChange={setView} />
          {/* clip 而非 hidden:雨层斜着伸出纸面约两百像素,overflow-hidden 的盒子仍可被焦点或脚本滚动,会把倒计时顶出视野。
              clip 之后它不再是滚动容器,min-height:auto 会按内容算而撑破版面,所以要配 min-h-0 */}
          <main className="relative min-h-0 flex-1 overflow-clip">
            {/* 日课簿与检历页底留一重极淡远山,换页不出画 */}
            {view !== "timer" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[176px] opacity-20" aria-hidden>
                <MountainRange phase={timer.state.phase} className="h-full" faint />
              </div>
            )}
            {view === "timer" ? (
              <TimerView
                timer={timer}
                tasks={todoTasks}
                still={!shown}
                hotkey={shortcutLabel(native.shortcut)}
                todayTomatoes={today.tomatoes}
                rest={dayVow.rest}
                onRest={dayVow.setRest}
                mark={markHandle}
                tally={tally ? tallyLabel(tally) : null}
                onOpenTasks={() => setView("tasks")}
                replay={replayIntro}
                onReplayShown={replayShown}
              />
            ) : view === "tasks" ? (
              <TasksView
                tasks={tasks}
                onAdd={add}
                onToggle={toggleTask}
                onRename={rename}
                onRemove={removeTask}
              />
            ) : view === "stats" ? (
              <StatsView
                refreshSignal={`${timer.state.phase}:${timer.celebrateKey}:${dayVow.vow}:${dayVow.rest}`}
              />
            ) : (
              <SettingsView
                settings={settings}
                onChange={changeSettings}
                soundOn={soundOn}
                onToggleSound={() => setSoundOn((v) => !v)}
                native={native}
                onAutostart={setAutostart}
                onShortcut={setShortcut}
                onReplayIntro={handleReplayIntro}
              />
            )}
          </main>
          <FooterBar
            today={today}
            celebrateKey={timer.celebrateKey}
            vow={dayVow.vow}
            sealed={dayVow.sealed}
            rest={dayVow.rest}
            onVow={(vow) => changeSettings({ vow })}
            theme={theme}
            onThemeChange={setTheme}
            soundOn={soundOn}
            onToggleSound={() => setSoundOn((v) => !v)}
            soundKind={sound.kind}
            soundscapeOn={sound.on}
            onPickSound={(kind) => {
              sound.pick(kind);
              setSoundOn(true);
            }}
            onStopSound={sound.stop}
            onCompact={toggleCompact}
          />
        </>
      )}
      {notice && (
        <div className="app-notice" role="status" aria-live="polite">
          {notice}
        </div>
      )}
    </div>
  );
}
