import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cnNum } from "@/lib/format";
import { InkRing } from "@/components/InkRing";
import {
  FOCUS_CHOICES,
  formatClock,
  type useTimer,
} from "./useTimer";
import { MountainRange, Rain } from "@/components/MountainScene";

interface TimerViewProps {
  timer: ReturnType<typeof useTimer>;
  tasks: { id: number; title: string }[];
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

/** 逐字定宽的倒计时(宋体数字不等宽,以格锁定) */
function Clock({ text }: { text: string }) {
  return (
    <div className="flex items-baseline">
      {text.split("").map((c, i) => (
        <span
          key={i}
          className={cn(
            "inline-block text-center",
            c === ":" ? "w-[0.34em]" : "w-[0.6em]",
          )}
        >
          {c}
        </span>
      ))}
    </div>
  );
}

/** 今日:时间悬在天光里,脚下是随相位流转的空山 */
export function TimerView({ timer, tasks }: TimerViewProps) {
  const { state, remainingSeconds, progress, longBreak, actions } = timer;
  const idle = state.phase === "idle";
  const break_ = state.phase === "break";
  const paused = state.paused;

  const subject = tasks.find((t) => t.id === state.taskId)?.title ?? "自在课";
  const yiji = break_ ? YIJI.break : paused ? YIJI.paused : idle ? YIJI.idle : YIJI.focus;

  const burnt = Math.min(10, Math.max(1, Math.ceil(progress * 10)));
  const head = break_
    ? `${longBreak ? "长歇" : "小憩"} · ${cnNum(Math.round(state.plannedSeconds / 60))}分钟`
    : `${idle ? "起课" : "专注"} · ${subject}`;
  const burntText =
    idle || paused ? "" : ` · 已${break_ ? "过" : "燃"}${CN_TEN[burnt - 1]}成`;

  const sealLabel = idle ? "坐" : paused ? "续" : "止";

  /** 择课浮层与弃课确认,点外面即收,换相也收 */
  const [picking, setPicking] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const pickRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!picking) return;
    const onDown = (e: PointerEvent) => {
      if (!pickRef.current?.contains(e.target as Node)) setPicking(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPicking(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [picking]);
  useEffect(() => {
    setPicking(false);
    setConfirmReset(false);
  }, [state.phase, state.paused]);

  return (
    <div className="animate-in-up relative flex h-full flex-col">
      <Rain intensity={0.28 + 0.72 * (1 - progress)} />

      <div
        className={cn("flex flex-1 flex-col items-center pt-[clamp(24px,8vh,48px)]", picking && "is-picking")}
      >
        <div className={cn("clock relative z-10", paused && "is-paused")}>
          <Clock text={formatClock(remainingSeconds)} />
        </div>

        <div className="status" ref={pickRef}>
          {paused && <span className="status-rest">歇&nbsp;·&nbsp;</span>}
          {idle && tasks.length > 0 ? (
            <button
              className="status-btn"
              aria-expanded={picking}
              onClick={() => setPicking((v) => !v)}
            >
              {head}
              <i className="caret" />
            </button>
          ) : (
            <span>
              {head}
              {burntText}
            </span>
          )}
          {picking && (
            <div className="picker animate-pop-in">
              <button
                className={cn(state.taskId == null && "is-active")}
                onClick={() => {
                  actions.setTaskId(null);
                  setPicking(false);
                }}
              >
                <i className="dot" />
                自在课
              </button>
              {tasks.map((t) => (
                <button
                  key={t.id}
                  className={cn(t.id === state.taskId && "is-active")}
                  onClick={() => {
                    actions.setTaskId(t.id);
                    setPicking(false);
                  }}
                >
                  <i className="dot" />
                  <span className="truncate">{t.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 时长行始终占位:起课后只淡出,山不因此长高一截 */}
        <div className={cn("choices", !idle && "is-hidden")}>
          {FOCUS_CHOICES.map((m) => {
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

        <MountainRange
          phase={state.phase}
          className="min-h-0 w-full max-h-[340px] flex-1 pt-[clamp(12px,4.4vh,30px)]"
        />

        <div className="controls">
          <div className="side">
            {!idle &&
              (confirmReset ? (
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
              ))}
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
            <span key={sealLabel} className="brush-char animate-ink-in">
              {sealLabel}
            </span>
          </button>

          <div className="side">
            {!idle && (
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
