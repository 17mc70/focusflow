import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cnNum, formatDuration } from "@/lib/format";
import type { Task } from "@/lib/types";

interface TasksViewProps {
  tasks: Task[];
  onAdd: (title: string) => void;
  onToggle: (task: Task) => void;
  onRename: (id: number, title: string) => void;
  onRemove: (id: number) => void;
}

/** 日课簿:朱勾勾课、底线记入、双击改题,已竟的折成一行 */
export function TasksView({ tasks, onAdd, onToggle, onRename, onRemove }: TasksViewProps) {
  const [title, setTitle] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  /** 待确认删除的日课 id */
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  /** 已竟的折成一行,点开才展开 */
  const [showDone, setShowDone] = useState(false);
  /** 刚勾竟、正在演朱勾与朱线的行:等动画播完再随库里的状态一起收走 */
  const [leaving, setLeaving] = useState<{ task: Task; index: number }[]>([]);
  const timersRef = useRef<number[]>([]);
  useEffect(
    () => () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    },
    [],
  );

  const todo = tasks.filter((t) => t.status === "todo");
  const finished = tasks.filter((t) => t.status === "done");
  const totalFocus = tasks.reduce((sum, t) => sum + t.focus_seconds, 0);

  const handleToggle = (t: Task, index: number) => {
    if (leaving.some((x) => x.task.id === t.id)) return;
    if (t.status === "done") {
      onToggle(t);
      return;
    }
    // 同一 key 的行原地转成已竟,让勾与朱线真的画出来;库里的更新照常在后台走
    setLeaving((prev) => [...prev, { task: { ...t, status: "done" }, index }]);
    onToggle(t);
    const timer = window.setTimeout(() => {
      setLeaving((prev) => prev.filter((x) => x.task.id !== t.id));
      timersRef.current = timersRef.current.filter((id) => id !== timer);
    }, 520);
    timersRef.current.push(timer);
  };

  const leavingIds = new Set(leaving.map((x) => x.task.id));
  const todoDisplay: Task[] = todo.filter((t) => !leavingIds.has(t.id));
  leaving.forEach(({ task, index }) => {
    todoDisplay.splice(Math.min(index, todoDisplay.length), 0, task);
  });
  const finishedDisplay = finished.filter((t) => !leavingIds.has(t.id));

  const renderRow = (t: Task, index: number) => {
    const done = t.status === "done";
    return (
      <li
        key={t.id}
        className="group flex items-center gap-3.5 border-b border-ink/15 py-3.5 transition-colors hover:border-ink/30"
      >
        <button
          className={cn("tick", done && "is-done")}
          onClick={() => handleToggle(t, index)}
          title={done ? "标记未竟" : "功成"}
          aria-label={done ? "标记未竟" : "功成"}
          aria-pressed={done}
        >
          <svg viewBox="0 0 18 18" width="18" height="18">
            <circle cx="9" cy="9" r="7.5" className="tick-ring" />
            <path
              d="M3.6 9.8 C5.4 11 6.4 12.2 7.3 13.6 C9 9.6 11.6 6.6 15 4.4"
              pathLength={100}
              className="tick-mark"
            />
          </svg>
        </button>

        {editingId === t.id ? (
          <input
            autoFocus
            aria-label="日课名称"
            className="ink-input is-inline min-w-0 flex-1"
            value={draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onBlur={() => {
              onRename(t.id, draft);
              setEditingId(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onRename(t.id, draft);
                setEditingId(null);
              }
              if (e.key === "Escape") setEditingId(null);
            }}
          />
        ) : (
          <span
            className={cn("task-title", done && "is-done")}
            role="button"
            tabIndex={0}
            onDoubleClick={() => {
              setEditingId(t.id);
              setDraft(t.title);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "F2" || e.key === " ") {
                e.preventDefault();
                setEditingId(t.id);
                setDraft(t.title);
              }
            }}
            title={`${t.title} · 双击、回车或空格可改`}
          >
            <span className="relative inline-block max-w-full truncate align-bottom">
              <i className="strike" aria-hidden />
              {t.title}
            </span>
          </span>
        )}

        {t.focus_seconds > 0 && (
          <span className="shrink-0 text-[12px] tracking-[0.1em] text-muted-foreground">
            {formatDuration(t.focus_seconds)}
          </span>
        )}
        {confirmingId === t.id ? (
          <span className="confirm shrink-0">
            <button
              className="confirm-yes"
              onClick={() => {
                onRemove(t.id);
                setConfirmingId(null);
              }}
            >
              果删
            </button>
            <button className="confirm-no" onClick={() => setConfirmingId(null)}>
              罢了
            </button>
          </span>
        ) : (
          <button
            onClick={() => setConfirmingId(t.id)}
            title="删"
            aria-label={`删 ${t.title}`}
            className="ghost-delete"
          >
            删
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="animate-in-up relative mx-auto flex h-full w-full max-w-[560px] flex-col gap-5 overflow-y-auto px-8 py-8">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[20px] font-bold tracking-[0.35em]">日课簿</h1>
        {totalFocus > 0 && (
          <span className="text-[12px] tracking-[0.15em] text-muted-foreground">
            累计 {formatDuration(totalFocus)}
          </span>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onAdd(title);
          setTitle("");
        }}
      >
        <input
          aria-label="新增日课"
          className="ink-input"
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          placeholder="今日何课？写罢回车"
          maxLength={100}
        />
      </form>

      {tasks.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center">
          <p className="text-[12px] tracking-[0.25em] text-muted-foreground">日课尚空 · 可径自起课</p>
        </div>
      ) : (
        <ul className="flex flex-col pb-4">
          {todoDisplay.map((t, i) => renderRow(t, i))}

          {finished.length > 0 && (
            <li className="border-b border-ink/15">
              <button
                className="flex w-full items-center py-3.5 text-[12px] tracking-[0.2em] text-muted-foreground transition-colors hover:text-ink"
                aria-expanded={showDone}
                onClick={() => setShowDone((v) => !v)}
              >
                已竟{cnNum(finished.length)}课
                <i className={cn("caret transition-transform duration-300", showDone && "rotate-180")} />
              </button>
            </li>
          )}

          {showDone && finishedDisplay.map((t, i) => renderRow(t, i))}
        </ul>
      )}
    </div>
  );
}
