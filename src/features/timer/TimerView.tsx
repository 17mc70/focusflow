import { useEffect, useRef, useState } from "react";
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
}: TimerViewProps) {
  const { state, remainingSeconds, progress, longBreak, focusChoices, actions, now } = timer;
  const idle = state.phase === "idle";
  const break_ = state.phase === "break";
  const paused = state.paused;

  /** 首启题记:从没起过课时,天光里写两行小字;起过第一炷就收起。「起过」由 App 记,这里只读 */
  const [intro, setIntro] = useState(() => localStorage.getItem(ONBOARDED_KEY) !== "1");
  useEffect(() => {
    if (idle) return;
    setIntro(false);
  }, [idle]);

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
      {/* 藏着时雨势固定不动:数字不再逐帧变化,图层就不再重绘;唤回后自己过渡回真实雨势 */}
      <Rain
        intensity={
          still
            ? state.phase === "focus" && !paused
              ? 1
              : 0
            : rainIntensity(state.phase, paused, progress) * gustAt(now)
        }
      />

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

        {/* 时长行始终占位:起课后只淡出,山不因此长高一截。
            一炷一笔歇着时浮在它淡出的位置,山同样不动 */}
        <div className="choices-slot">
          <div className={cn("choices", !idle && "is-hidden")}>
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
            <div className="mark animate-ink-in">
              <MarkChoices lead="这一炷" value={mark.value} onPick={mark.onPick} />
            </div>
          )}
        </div>

        {intro && idle && (
          <p className="intro animate-ink-in">
            点「坐」或按空格，起一炷；{hotkey}，在任何窗口里都管用
            <br />
            关窗不退，藏进托盘；时长与快捷键，在「凡例」里改
          </p>
        )}

        <MountainRange
          phase={state.phase}
          className="min-h-0 w-full max-h-[340px] flex-1 pt-[clamp(12px,4.4vh,30px)]"
        />

        <div className="controls">
          <div className="side">
            {idle ? (
              // 歇完了还没起下一炷:那一笔挪到这里,仍可改点
              mark && <MarkChoices value={mark.value} onPick={mark.onPick} />
            ) : confirmReset ? (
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
            )}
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
