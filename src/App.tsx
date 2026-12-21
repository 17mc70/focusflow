import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { SoundView } from "@/features/sound/SoundView";
import { SettingsView } from "@/features/settings/SettingsView";
import { useSoundscape, type SoundKind } from "@/lib/soundscape";
import { listDailyFocus } from "@/lib/db";
import { useTheme } from "@/lib/useTheme";
import { useHourBand } from "@/lib/useHourBand";
import { useToday } from "@/lib/useToday";
import { ONBOARDED_KEY, useSettings, type Settings } from "@/lib/settings";
import { localDayKey } from "@/lib/practice";
import { useDayVow, useSessionMark } from "@/lib/usePractice";
import { shortcutCapture, useNativeSettings } from "@/lib/useNativeSettings";
import { shortcutLabel } from "@/lib/hotkey";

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
  /** 今日之约与今日不坐:按天记在库里 */
  const dayVow = useDayVow(localDayKey(day), settings.vow, today.tomatoes);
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
      .catch(() => setToday({ tomatoes: 0, seconds: 0 }));
  }, []);

  const timer = useTimer({
    onFocusComplete: () => {
      refresh();
      refreshToday();
    },
    onFocusRecorded: (session) => sessionMarkRef.current?.onFocusRecorded(session),
    completedToday: today.tomatoes,
    soundOn,
    settings,
  });
  const sessionMark = useSessionMark(timer.state.phase);
  sessionMarkRef.current = sessionMark;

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
  const toggleFromKey = useCallback(() => {
    const { state, actions } = timerRef.current;
    if (state.phase === "idle") actions.start(state.taskId);
    else actions.togglePause();
  }, []);

  // 空格:输入框与可编辑区内不抢键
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
  // 托盘「山声 ▸」子菜单:点哪一声即响,点「静」停
  useTauriEvent<string>("tray-sound", (key) => {
    if (key === "none") sound.stop();
    else sound.pick(key as SoundKind);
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
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[176px] opacity-50" aria-hidden>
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
              />
            ) : view === "tasks" ? (
              <TasksView
                tasks={tasks}
                onAdd={add}
                onToggle={toggle}
                onRename={rename}
                onRemove={remove}
              />
            ) : view === "stats" ? (
              <StatsView />
            ) : view === "sound" ? (
              <SoundView kind={sound.kind} on={sound.on} onPick={sound.pick} onStop={sound.stop} />
            ) : (
              <SettingsView
                settings={settings}
                onChange={changeSettings}
                soundOn={soundOn}
                onToggleSound={() => setSoundOn((v) => !v)}
                native={native}
                onAutostart={setAutostart}
                onShortcut={setShortcut}
              />
            )}
          </main>
          <FooterBar
            today={today}
            celebrateKey={timer.celebrateKey}
            vow={dayVow.vow}
            sealed={dayVow.sealed}
            rest={dayVow.rest}
            onVow={dayVow.setVow}
            theme={theme}
            onThemeChange={setTheme}
            soundOn={soundOn}
            onToggleSound={() => setSoundOn((v) => !v)}
            onCompact={toggleCompact}
          />
        </>
      )}
    </div>
  );
}
