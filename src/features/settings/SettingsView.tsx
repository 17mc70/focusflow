import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { cn } from "@/lib/utils";
import { cnNum } from "@/lib/format";
import { InkRing } from "@/components/InkRing";
import { dumpBackup, replaceAllBackup } from "@/lib/db";
import { applyPrefs, makeBackup, parseBackup, type BackupFile } from "@/lib/backup";
import { localDayKey } from "@/lib/practice";
import { shortcutCapture, type NativeSettings } from "@/lib/useNativeSettings";
import { DEFAULT_SHORTCUT, commonShortcutOf, shortcutLabel, shortcutOf } from "@/lib/hotkey";
import {
  BREAK_CHOICES,
  LONG_BREAK_CHOICES,
  LONG_BREAK_EVERY_CHOICES,
  VOW_CHOICES,
  SOUND_VOLUME_CHOICES,
  parseFocusChoice,
  sortedFocus,
  type Settings,
} from "@/lib/settings";

interface SettingsViewProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  soundOn: boolean;
  onToggleSound: () => void;
  native: NativeSettings;
  onAutostart: (on: boolean) => Promise<void>;
  onShortcut: (shortcut: string) => Promise<void>;
  /** 重看首启题记 */
  onReplayIntro: () => void;
}

const minutes = (n: number) => `${cnNum(n)}分`;
const BREAK_OPTIONS = BREAK_CHOICES.map((n) => ({ value: n, label: minutes(n) }));
const LONG_BREAK_EVERY_OPTIONS = LONG_BREAK_EVERY_CHOICES.map((n) => ({
  value: n,
  label: `${cnNum(n)}炷`,
}));
const LONG_BREAK_OPTIONS = LONG_BREAK_CHOICES.map((n) => ({ value: n, label: minutes(n) }));
const VOW_OPTIONS = VOW_CHOICES.map((n) => ({ value: n, label: `${cnNum(n)}炷` }));
const ON_OFF = [
  { value: true, label: "开" },
  { value: false, label: "关" },
];

/** 一行一条规矩:名与注在左,择词在右 */
function Row({
  title,
  note,
  children,
}: {
  title: string;
  note: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-ink/15 py-5">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[14px] tracking-[0.2em]">{title}</span>
        <span className="text-[12px] leading-[1.7] tracking-[0.15em] text-muted-foreground">
          {note}
        </span>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1" role="group" aria-label={title}>
        {children}
      </div>
    </div>
  );
}

/** 一组择词:选中的玄墨加朱圈,与今日页上选时长是同一个手法 */
function Choices<T>({
  options,
  value,
  onPick,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.label}
            aria-pressed={selected}
            className={cn("choice is-tight", selected && "is-selected")}
            onClick={() => onPick(o.value)}
          >
            <InkRing ghost />
            {o.label}
            {selected && <InkRing />}
          </button>
        );
      })}
    </>
  );
}

/** 三档时长:各是一格底线输入,回车或失焦落定。落不定的那一格弹回原值,底线朱一下并说清缘由 */
function FocusInputs({
  value,
  onCommit,
  onError,
}: {
  value: number[];
  onCommit: (focus: number[]) => void;
  onError: (message: string | null) => void;
}) {
  const [drafts, setDrafts] = useState(() => value.map(String));
  const [invalid, setInvalid] = useState<number | null>(null);
  const errTimerRef = useRef<number | null>(null);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  /** 落定后数字会重新排序:记下改过的那一格挪到哪儿,下一帧把焦点跟过去 */
  const focusAfterCommitRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (errTimerRef.current != null) window.clearTimeout(errTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    setDrafts(value.map(String));
  }, [value]);

  useEffect(() => {
    const moved = focusAfterCommitRef.current;
    if (moved == null) return;
    focusAfterCommitRef.current = null;
    inputsRef.current[moved]?.focus();
  }, [value]);

  const commit = (i: number) => {
    // 没改过或刚被回滚:不重复提交,也别把还在说的错处清掉
    if (drafts[i] === String(value[i])) return;
    const parsed = parseFocusChoice(drafts[i]);
    const next =
      parsed == null ? null : sortedFocus(value.map((v, j) => (j === i ? parsed : v)));
    if (next) {
      const moved = parsed == null ? i : next.indexOf(parsed);
      focusAfterCommitRef.current = moved === i ? null : moved;
      onCommit(next);
      setInvalid(null);
      onError(null);
      return;
    }
    setDrafts((d) => d.map((t, j) => (j === i ? String(value[i]) : t)));
    setInvalid(i);
    onError("时长须在五至九十分之间，三档各不相同");
    if (errTimerRef.current != null) window.clearTimeout(errTimerRef.current);
    errTimerRef.current = window.setTimeout(() => {
      setInvalid((v) => (v === i ? null : v));
      onError(null);
    }, 2400);
  };

  return (
    <>
      {value.map((_v, i) => (
        <span key={i} className="flex items-baseline gap-1.5 pr-2.5">
          <input
            ref={(el) => {
              inputsRef.current[i] = el;
            }}
            className={cn("ink-input is-inline is-num text-center tabular-nums", invalid === i && "is-invalid")}
            value={drafts[i]}
            inputMode="numeric"
            maxLength={3}
            aria-invalid={invalid === i}
            aria-label={`第${["一", "二", "三"][i]}档时长,分钟`}
            onChange={(e) => {
              // 先把值取出来:更新草稿的函数是稍后才执行的,那时事件对象已被 React 清空
              const text = e.currentTarget.value;
              setDrafts((d) => d.map((t, j) => (j === i ? text : t)));
            }}
            onBlur={() => commit(i)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit(i);
              }
            }}
          />
          <span className="text-[12px] tracking-[0.15em] text-muted-foreground">分</span>
        </span>
      ))}
    </>
  );
}

/** 凡例:历书里说明体例的那一页。时长、歇、快捷键、声音、自启,规矩都在这里,改了即刻生效 */
export function SettingsView({
  settings,
  onChange,
  soundOn,
  onToggleSound,
  native,
  onAutostart,
  onShortcut,
  onReplayIntro,
}: SettingsViewProps) {
  const [recording, setRecording] = useState(false);
  const [complaint, setComplaint] = useState<string | null>(null);
  const [autostartFailed, setAutostartFailed] = useState(false);
  /** 抄录:导出、读入待确认、替换 */
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<BackupFile | null>(null);
  const [focusError, setFocusError] = useState<string | null>(null);

  useEffect(() => {
    if (!recording) return;
    shortcutCapture.begin();
    // 捕获阶段拦下:这一下不能再被当成起课 / 暂停,也不能落进任何输入框
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecording(false);
        setComplaint(null);
        return;
      }
      if (e.repeat) return;
      if (!e.ctrlKey && !e.altKey && !e.metaKey) {
        setComplaint("要带上 Ctrl、Alt 或 Win");
        return;
      }
      const shortcut = shortcutOf(e);
      if (!shortcut) return; // 还只按着修饰键,等主键
      const common = commonShortcutOf(shortcut);
      if (common) {
        setComplaint(`${common}是常用键，换一个组合`);
        return;
      }
      void onShortcut(shortcut).then(
        () => {
          setRecording(false);
          setComplaint(null);
        },
        () => setComplaint("这个组合被别的应用占着，换一个试试"),
      );
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      shortcutCapture.end();
    };
  }, [recording, onShortcut]);

  const stopRecording = () => {
    setRecording(false);
    setComplaint(null);
  };

  const exportBackup = async () => {
    setBackupError(null);
    setBackupNotice(null);
    setBackupBusy(true);
    try {
      const path = await save({
        defaultPath: `坐香历-抄录-${localDayKey(new Date())}.json`,
        filters: [{ name: "坐香历抄录", extensions: ["json"] }],
      });
      if (!path) return;
      const tables = await dumpBackup();
      const contents = JSON.stringify(makeBackup(tables), null, 2);
      await invoke("write_text_file", { path, contents });
      setBackupNotice("已抄录一份");
    } catch {
      setBackupError("抄录没能写完，再试一次");
    } finally {
      setBackupBusy(false);
    }
  };

  const pickImport = async () => {
    setBackupError(null);
    setBackupNotice(null);
    setPendingImport(null);
    setBackupBusy(true);
    try {
      const picked = await open({
        multiple: false,
        filters: [{ name: "坐香历抄录", extensions: ["json"] }],
      });
      if (typeof picked !== "string") return;
      const text = await invoke<string>("read_text_file", { path: picked });
      const parsed = parseBackup(text);
      if (!parsed) {
        setBackupError("这份文件读不出来 · 不是坐香历的抄录");
        return;
      }
      setPendingImport(parsed);
    } catch {
      setBackupError("这份文件没能读出来，再试一次");
    } finally {
      setBackupBusy(false);
    }
  };

  const confirmImport = async () => {
    const file = pendingImport;
    if (!file) return;
    setBackupBusy(true);
    setBackupError(null);
    try {
      await replaceAllBackup({
        tasks: file.tasks,
        focusSessions: file.focusSessions,
        dayRecords: file.dayRecords,
      });
      applyPrefs(file.prefs);
      // 进行中的计时不随抄录走:清掉旧的一段,免得绑着已被替换的 task_id
      localStorage.removeItem("ff-timer-state");
      window.location.reload();
    } catch {
      setBackupError("没能导回 · 原有记录未动，请再试一次");
      setBackupBusy(false);
    }
  };

  return (
    <div className="animate-in-up relative mx-auto flex h-full w-full max-w-[560px] flex-col overflow-y-auto px-8 py-8">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[20px] font-bold tracking-[0.35em]">凡例</h1>
        <span className="text-[12px] tracking-[0.15em] text-muted-foreground">规矩都在这里 · 改了即刻生效</span>
      </div>

      <div>
        <Row
          title="一炷"
          note={
            focusError ? (
              <span className="text-cinnabar-deep" role="alert">
                {focusError}
              </span>
            ) : (
              "今日页上的三档 · 五至九十分 · 各不相同"
            )
          }
        >
          <FocusInputs
            value={settings.focus}
            onCommit={(focus) => onChange({ focus })}
            onError={setFocusError}
          />
        </Row>

        <Row title="小憩" note="一炷功成之后">
          <Choices
            options={BREAK_OPTIONS}
            value={settings.breakMinutes}
            onPick={(breakMinutes) => onChange({ breakMinutes })}
          />
        </Row>

        <Row title="每逢" note="今日每满这么多炷，小憩便升为长歇">
          <Choices
            options={LONG_BREAK_EVERY_OPTIONS}
            value={settings.longBreakEvery}
            onPick={(longBreakEvery) => onChange({ longBreakEvery })}
          />
        </Row>

        <Row title="长歇" note="雨歇之后，起身久一些">
          <Choices
            options={LONG_BREAK_OPTIONS}
            value={settings.longBreakMinutes}
            onPick={(longBreakMinutes) => onChange({ longBreakMinutes })}
          />
        </Row>

        <Row title="歇完" note="小憩与长歇走完，自动接下一炷 · 默认关">
          <Choices
            options={ON_OFF}
            value={settings.autoNext}
            onPick={(autoNext) => onChange({ autoNext })}
          />
        </Row>

        <Row title="今日之约" note="今天打算坐几炷 · 以后每天先沿用这个数，页脚上可改">
          <Choices options={VOW_OPTIONS} value={settings.vow} onPick={(vow) => onChange({ vow })} />
        </Row>

        <Row title="快捷键" note="在任何窗口里起课 / 暂停 / 续课">
          {recording ? (
            <>
              <span
                className={cn(
                  "text-[14px] tracking-[0.08em]",
                  complaint ? "text-cinnabar-deep" : "text-muted-foreground",
                )}
              >
                {complaint ?? "按下新的组合…"}
              </span>
              <button className="ghost" onClick={stopRecording}>
                罢了
              </button>
            </>
          ) : (
            <>
              <span className="text-[14px] tracking-[0.08em] tabular-nums">
                {shortcutLabel(native.shortcut)}
              </span>
              <button
                className="ghost"
                onClick={() => {
                  setComplaint(null);
                  setRecording(true);
                }}
              >
                改
              </button>
              {native.shortcut !== DEFAULT_SHORTCUT && (
                <button className="ghost" onClick={() => void onShortcut(DEFAULT_SHORTCUT)}>
                  还原
                </button>
              )}
            </>
          )}
        </Row>

        <Row title="闻声" note="所有声音的总开关：雨、山声、歇时声、引磬与磬">
          <Choices
            options={ON_OFF}
            value={soundOn}
            onPick={(on) => {
              if (on !== soundOn) onToggleSound();
            }}
          />
        </Row>

        <Row title="声量" note="所有声音的总响度 · 不动雨势的疏密">
          <Choices
            options={SOUND_VOLUME_CHOICES}
            value={settings.soundVolume}
            onPick={(soundVolume) => onChange({ soundVolume })}
          />
        </Row>

        <Row
          title="开机自启"
          note={
            autostartFailed ? (
              <span className="text-cinnabar-deep">没能写进系统，再试一次</span>
            ) : (
              "登录即起，藏在托盘"
            )
          }
        >
          <Choices
            options={ON_OFF}
            value={native.autostart}
            onPick={(on) => {
              setAutostartFailed(false);
              void onAutostart(on).catch(() => setAutostartFailed(true));
            }}
          />
        </Row>

        <Row title="题记" note="首启时今日页天光里的三行小字 · 可再看一遍">
          <button className="ghost" onClick={onReplayIntro}>
            再看
          </button>
        </Row>

        <Row
          title="抄录"
          note={
            backupError ? (
              <span className="text-cinnabar-deep">{backupError}</span>
            ) : backupNotice ? (
              backupNotice
            ) : pendingImport ? (
              "将替换当前全部记录"
            ) : (
              "导出全部记录为一份文件 · 也可从文件导回"
            )
          }
        >
          {pendingImport ? (
            <>
              <button
                className="ghost confirm-yes"
                disabled={backupBusy}
                onClick={() => void confirmImport()}
              >
                替换
              </button>
              <button
                className="ghost confirm-no"
                disabled={backupBusy}
                onClick={() => setPendingImport(null)}
              >
                罢了
              </button>
            </>
          ) : (
            <>
              <button
                className="ghost"
                disabled={backupBusy}
                onClick={() => void exportBackup()}
              >
                导出
              </button>
              <button
                className="ghost"
                disabled={backupBusy}
                onClick={() => void pickImport()}
              >
                导入
              </button>
            </>
          )}
        </Row>

        <p className="border-b border-ink/15 py-5 text-[12px] leading-[1.7] tracking-[0.15em] text-muted-foreground">
          <span className="text-ink">今日页上的词</span>
          <br />
          截课：提前收手，坐过的时间照记，随后入小歇；弃课：不留痕，回闲置；定／散／昏：这一炷坐得怎样；收窗：收成置顶小条。
        </p>
      </div>
    </div>
  );
}
