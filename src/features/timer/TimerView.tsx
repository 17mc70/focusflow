import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cnNum } from "@/lib/format";
import { InkRing } from "@/components/InkRing";
import { Clock } from "@/components/Clock";
import {
  formatClock,
  type useTimer,
} from "./useTimer";
import { gustAt, rainIntensity } from "./rainSound";
import { ONBOARDED_KEY } from "@/lib/settings";
import { MountainRange, Rain } from "@/components/MountainScene";
import { MarkChoices, type MarkHandle } from "@/components/MarkChoices";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { usePresence } from "@/lib/usePresence";

interface TimerViewProps {
  timer: ReturnType<typeof useTimer>;
  tasks: { id: number; title: string }[];
  /** 窗口藏进托盘了:画面没人看,雨势取常量,免得每次刷新都重绘整片雨层 */
  still?: boolean;
  /** 全局快捷键写给人看的样子,首启题记里提一句 */
  hotkey: string;
  /** 今日已课几炷:一炷未坐时才有「今日不坐」 */
  todayTomatoes: number;
  /** 明说了今日不坐 */
  rest: boolean;
  onRest: (rest: boolean) => void;
  /** 一炷一笔:功成或截课之后、起下一炷之前才问;没有可问的就是 null */
  mark?: MarkHandle | null;
  /** 今日小计:一炷一笔落过才有的一行小字 */
  tally?: string | null;
  /** 无日课时,状态行旁指向日课簿的入口 */
  onOpenTasks?: () => void;
  /** 从凡例回来重看题记 */
  replay?: boolean;
  onReplayShown?: () => void;
}

/** 一至十 */
const CN_TEN = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

/** 四相宜忌:题款上的字 */
const YIJI = {
  idle: { yi: "起课", ji: "迁延" },
  focus: { yi: "专注", ji: "分心" },
  paused: { yi: "小歇", ji: "忘归" },
  break: { yi: "起身", ji: "恋战" },
} as const;

/** 今日:时间悬在天光里,脚下是随相位流转的空山 */
export function TimerView({
  timer,
  tasks,
  still = false,
  hotkey,
  todayTomatoes,
  rest,
  onRest,
  mark = null,
  tally = null,
  onOpenTasks,
  replay = false,
  onReplayShown,
}: TimerViewProps) {
  const { state, remainingSeconds, progress, longBreak, focusChoices, actions, now } = timer;
  const idle = state.phase === "idle";
  const break_ = state.phase === "break";
  const paused = state.paused;
  const reducedMotion = useReducedMotion();
  const sceneStill = still || reducedMotion;

  /** 首启题记:从没起过课时,天光里写两行小字;起过第一炷就收起。「起过」由 App 记,这里只读 */
  const [intro, setIntro] = useState(() => localStorage.getItem(ONBOARDED_KEY) !== "1");
  useEffect(() => {
    if (idle) return;
    setIntro(false);
  }, [idle]);
  // 凡例里「再看一遍」:等回到闲置时把题记端出来
  useEffect(() => {
    if (!replay || !idle) return;
    setIntro(true);
    onReplayShown?.();
  }, [replay, idle, onReplayShown]);

  const subject = tasks.find((t) => t.id === state.taskId)?.title ?? "自在课";
  const yiji = break_ ? YIJI.break : paused ? YIJI.paused : idle ? YIJI.idle : YIJI.focus;

  const burnt = Math.min(10, Math.floor(progress * 10));
  const head = break_
    ? `${longBreak ? "长歇" : "小憩"} · ${cnNum(Math.round(state.plannedSeconds / 60))}分钟`
    : `${idle ? "起课" : "专注"} · ${subject}`;
  const burntText =
    idle || paused || burnt === 0 ? "" : ` · 已${break_ ? "过" : "燃"}${CN_TEN[burnt - 1]}成`;

  const sealLabel = idle ? "坐" : paused ? "续" : "止";
  /** 主钮的字只在换字时洇入;初次挂载与切页回来都不重播 */
  const [charTick, setCharTick] = useState(0);
  const prevCharRef = useRef(sealLabel);
  useLayoutEffect(() => {
    if (prevCharRef.current === sealLabel) return;
    prevCharRef.current = sealLabel;
    setCharTick((t) => t + 1);
  }, [sealLabel]);

  /** 择课浮层与弃课确认,点外面即收,换相也收 */
  const [picking, setPicking] = useState(false);
  const pickerPresence = usePresence(picking);
  const [confirmReset, setConfirmReset] = useState(false);
  const pickRef = useRef<HTMLDivElement>(null);
  const pickTriggerRef = useRef<HTMLButtonElement>(null);
  const closePicker = useCallback((refocus: boolean) => {
    setPicking(false);
    if (refocus) {
      requestAnimationFrame(() => pickTriggerRef.current?.focus({ preventScroll: true }));
    }
  }, []);
  useEffect(() => {
    if (!picking) return;
    const onDown = (e: PointerEvent) => {
      if (!pickRef.current?.contains(e.target as Node)) closePicker(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePicker(true);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [picking, closePicker]);
  // 打开浮层时把焦点送进第一项,键盘可直接用方向键选课
  useEffect(() => {
    if (!picking) return;
    const first = pickRef.current?.querySelector<HTMLButtonElement>(".picker button");
    first?.focus({ preventScroll: true });
  }, [picking]);
  // 弃课确认也可按 Esc 作罢
  useEffect(() => {
    if (!confirmReset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmReset(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmReset]);
  useEffect(() => {
    setPicking(false);
    setConfirmReset(false);
  }, [state.phase, state.paused]);

  // 相位与暂停的变化说给读屏用户听
  const [announce, setAnnounce] = useState("");
  const prevPhaseRef = useRef(state.phase);
  const prevPausedRef = useRef(paused);
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const prevPaused = prevPausedRef.current;
    if (prevPhase === state.phase && prevPaused === paused) return;
    prevPhaseRef.current = state.phase;
    prevPausedRef.current = paused;
    if (state.phase === "break") {
      setAnnounce(`${longBreak ? "长歇" : "小憩"}开始，${cnNum(Math.round(state.plannedSeconds / 60))}分钟`);
    } else if (state.phase === "focus") {
      setAnnounce(paused ? "已暂停" : prevPhase === "focus" && prevPaused ? "继续专注" : `专注开始，${subject}`);
    } else {
      setAnnounce("已回到闲置");
    }
  }, [state.phase, state.plannedSeconds, paused, longBreak, subject]);

  return (
    <div className="animate-in-up relative flex h-full flex-col">
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {/* 藏着或减少动态效果时雨势固定不动:数字不再逐帧变化,图层就不再重绘 */}
      <Rain
        intensity={
          sceneStill
            ? state.phase === "focus" && !paused
              ? 1
              : 0
            : rainIntensity(state.phase, paused, progress) * gustAt(now)
        }
        active={state.phase === "focus" && !paused}
      />

      <div className={cn("timer-body flex flex-1 flex-col items-center", picking && "is-picking")}>
        <div
          className={cn("clock relative z-10", paused && "is-paused")}
          role="timer"
          aria-label={`剩余 ${formatClock(remainingSeconds)}`}
        >
          <Clock text={formatClock(remainingSeconds)} />
        </div>

        <div className="status" ref={pickRef}>
          {paused && <span className="status-rest">歇&nbsp;·&nbsp;</span>}
          {idle && tasks.length > 0 ? (
            <button
              ref={pickTriggerRef}
              className="status-btn"
              aria-expanded={picking}
              aria-haspopup="menu"
              onClick={() => setPicking((v) => !v)}
            >
              <span className="status-btn-label">{head}</span>
              <i className="caret" />
            </button>
          ) : idle && onOpenTasks ? (
            <span className="status-line">
              <span className="status-text">{head}</span>
              <button className="status-link" onClick={onOpenTasks}>
                去日课簿
              </button>
            </span>
          ) : (
            <span className="status-line">
              <span className="status-text">
                {head}
                {burntText}
              </span>
            </span>
          )}
          {pickerPresence.show && (
            <div
              className={cn("picker animate-pop-in", pickerPresence.closing && "is-closing")}
              role="menu"
              aria-label="选择日课"
              onKeyDown={(e) => {
                if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                const items = Array.from(
                  pickRef.current?.querySelectorAll<HTMLButtonElement>(".picker button") ?? [],
                );
                if (!items.length) return;
                e.preventDefault();
                const i = items.indexOf(document.activeElement as HTMLButtonElement);
                const next =
                  (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
                items[next].focus();
              }}
            >
              <button
                role="menuitemradio"
                aria-checked={state.taskId == null}
                className={cn(state.taskId == null && "is-active")}
                onClick={() => {
                  actions.setTaskId(null);
                  closePicker(true);
                }}
              >
                <i className="dot" />
                <span className="truncate">自在课</span>
              </button>
              {tasks.map((t) => (
                <button
                  key={t.id}
                  role="menuitemradio"
                  aria-checked={t.id === state.taskId}
                  title={t.title}
                  className={cn(t.id === state.taskId && "is-active")}
                  onClick={() => {
                    actions.setTaskId(t.id);
                    closePicker(true);
                  }}
                >
                  <i className="dot" />
                  <span className="truncate">{t.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 时长行始终占位:起课后只淡出,山不因此长高一截。
            一炷一笔歇着时浮在它淡出的位置,山同样不动 */}
        <div className="choices-slot">
          <div
            className={cn("choices", !idle && "is-hidden")}
            aria-hidden={!idle}
            inert={!idle ? true : undefined}
          >
            {focusChoices.map((m) => {
              const selected = m === state.focusMinutes;
              return (
                <button
                  key={m}
                  aria-pressed={selected}
                  tabIndex={idle ? 0 : -1}
                  className={cn("choice", selected && "is-selected")}
                  onClick={() => actions.setFocusMinutes(m)}
                >
                  <InkRing ghost />
                  {cnNum(m)}分
                  {selected && <InkRing />}
                </button>
              );
            })}
          </div>

          {break_ && mark && (
            <div className="mark animate-ink-in" role="group" aria-label="这一炷">
              <MarkChoices lead="这一炷" value={mark.value} onPick={mark.onPick} />
            </div>
          )}

          {tally && state.phase !== "focus" && !(intro && idle) && (
            <div className="day-tally animate-ink-in">{tally}</div>
          )}
        </div>

        {intro && idle && (
          <p className="intro animate-ink-in">
            点「坐」或按空格，起一炷；{hotkey}，在任何窗口里都管用
            <br />
            关窗不退，藏进托盘；时长与快捷键，在「凡例」里改
            <br />
            「截课」留时长入小歇，「弃课」不留痕；歇一笔记「定 散 昏」；「收窗」收成置顶小条
          </p>
        )}

        <MountainRange
          phase={state.phase}
          still={sceneStill}
          className="timer-mountain min-h-0 w-full max-h-[340px] flex-1 pt-[clamp(12px,4.4vh,30px)]"
        />

        <div className="controls">
          <div className="side">
            {idle ? (
              // 歇完了还没起下一炷:那一笔挪到这里,仍可改点
              mark && (
                <div className="mark-side" role="group" aria-label="这一炷">
                  <MarkChoices lead="这一炷" value={mark.value} onPick={mark.onPick} />
                </div>
              )
            ) : !break_ ? (
              confirmReset ? (
                <span className="confirm">
                  <button
                    className="confirm-yes"
                    onClick={() => {
                      actions.reset();
                    }}
                  >
                    果弃
                  </button>
                  <button className="confirm-no" onClick={() => setConfirmReset(false)}>
                    罢了
                  </button>
                </span>
              ) : (
                <button className="ghost" onClick={() => setConfirmReset(true)}>
                  弃课
                </button>
              )
            ) : null}
          </div>

          <button
            className="brush-btn"
            aria-label={idle ? "起课" : paused ? "续课" : "暂停"}
            onClick={() => {
              if (idle) actions.start(state.taskId);
              else if (paused) actions.resume();
              else actions.pause();
            }}
          >
            <span
              key={`${sealLabel}-${charTick}`}
              className={cn("brush-char", charTick > 0 && "animate-ink-in")}
            >
              {sealLabel}
            </span>
          </button>

          <div className="side">
            {idle ? (
              // 一炷未坐才有得说;说了带朱圈,再点取消
              todayTomatoes === 0 && (
                <button
                  className={cn("ghost rest-btn", rest && "is-active")}
                  aria-pressed={rest}
                  onClick={() => onRest(!rest)}
                >
                  今日不坐
                  {rest && <InkRing />}
                </button>
              )
            ) : break_ ? (
              <button className="ghost" onClick={() => actions.skip()}>
                歇罢
              </button>
            ) : (
              <button className="ghost" onClick={() => actions.skip()}>
                截课
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="colophon" aria-hidden>
        <span>
          <i className="zhu">宜</i>
          {yiji.yi}
        </span>
        <span>
          <i>忌</i>
          {yiji.ji}
          <span className="seal-mini">香</span>
        </span>
      </div>
    </div>
  );
}
