import { cnNum } from "@/lib/format";
import { Clock } from "@/components/Clock";
import { formatClock, type useTimer } from "@/features/timer/useTimer";
import { MarkChoices, type MarkHandle } from "@/components/MarkChoices";

interface CompactBarProps {
  timer: ReturnType<typeof useTimer>;
  /** 所课之名;没绑日课时为空串 */
  subject: string;
  todayTomatoes: number;
  onExpand: () => void;
  /** 一炷一笔:小窗里只在歇着时问 */
  mark?: MarkHandle | null;
}

/** 小窗:同一个窗口收成的一条,置顶无框,只剩时间与相位。整条可拖(含数字),「展」字展开 */
export function CompactBar({
  timer,
  subject,
  todayTomatoes,
  onExpand,
  mark = null,
}: CompactBarProps) {
  const { state, remainingSeconds, progress, longBreak } = timer;
  const idle = state.phase === "idle";
  const break_ = state.phase === "break";
  const paused = state.paused;
  const phaseWord = idle
    ? "起课"
    : break_
      ? longBreak
        ? "长歇"
        : "小憩"
      : paused
        ? "小歇"
        : "专注";
  const burnt = Math.min(10, Math.floor(progress * 10));
  const line2 = idle
    ? `今日已课 ${cnNum(todayTomatoes)}炷`
    : burnt === 0
      ? break_
        ? "方歇"
        : "方起"
      : `已${break_ ? "过" : "燃"}${cnNum(burnt)}成`;

  /** 小窗里最常按的那一下:坐 / 止 / 续 / 歇 */
  const ctlLabel = idle ? "坐" : paused ? "续" : break_ ? "歇" : "止";
  const ctlTitle = idle ? "起课" : paused ? "继续" : break_ ? "歇罢" : "暂停";
  const onCtl = () => {
    if (idle) timer.actions.start(state.taskId);
    else if (paused) timer.actions.resume();
    else if (break_) timer.actions.skip();
    else timer.actions.pause();
  };

  return (
    // deep:整条子树都算拖拽区。不带值的属性只认直接点在元素本身上,按住数字就拖不动了;
    // 「展」是按钮,拖拽脚本自会放过它
    <div className="compact" data-tauri-drag-region="deep">
      <div
        className="compact-clock"
        role="timer"
        aria-label={`剩余 ${formatClock(remainingSeconds)}`}
      >
        <Clock text={formatClock(remainingSeconds)} />
      </div>
      <div className="compact-status">
        <span className="compact-phase">
          {phaseWord}
          {subject && ` · ${subject}`}
        </span>
        {break_ && mark ? (
          <span className="compact-mark" role="group" aria-label="这一炷">
            <MarkChoices value={mark.value} onPick={mark.onPick} />
          </span>
        ) : (
          <span className="compact-sub">{line2}</span>
        )}
      </div>
      <button className="compact-control" onClick={onCtl} title={ctlTitle} aria-label={ctlTitle}>
        {ctlLabel}
      </button>
      <button className="compact-expand" onClick={onExpand} title="展开窗口">
        展
      </button>
    </div>
  );
}
