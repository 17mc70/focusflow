import { cn } from "@/lib/utils";
import { InkRing } from "@/components/InkRing";
import { MARKS } from "@/lib/practice";
import type { SessionMark } from "@/lib/types";

/** 一炷一笔在外面已经记下的那个字,与改点它的办法 */
export interface MarkHandle {
  value: SessionMark | null;
  onPick: (mark: SessionMark) => void;
}

/** 一炷一笔的三个字:定、散、昏。择词的手法与今日页选时长一样 */
export function MarkChoices({ value, onPick, lead }: MarkHandle & { lead?: string }) {
  return (
    <>
      {lead && <span className="mark-lead">{lead}</span>}
      {MARKS.map((m) => {
        const selected = m.value === value;
        return (
          <button
            key={m.value}
            aria-pressed={selected}
            className={cn("choice is-tight", selected && "is-selected")}
            onClick={() => onPick(m.value)}
          >
            <InkRing ghost />
            {m.label}
            {selected && <InkRing />}
          </button>
        );
      })}
    </>
  );
}
