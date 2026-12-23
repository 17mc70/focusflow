import { cn } from "@/lib/utils";
import { InkRing } from "@/components/InkRing";
import { QUIET_NOTE, SOUND_CHOICES, type SoundKind } from "@/lib/soundscape";

interface SoundViewProps {
  /** 上一次选的那一声 */
  kind: SoundKind;
  /** 响着没有(总开关与山声都开着) */
  on: boolean;
  onPick: (kind: SoundKind) => void;
  onStop: () => void;
}

/** 山声:五行白噪音 + 静。今日页页脚的浮层里随手换,专注中也能换 */
export function SoundView({ kind, on, onPick, onStop }: SoundViewProps) {
  const current = on ? SOUND_CHOICES.find((c) => c.value === kind) : undefined;
  return (
    <>
      <div className="sound-grid" role="group" aria-label="山声">
        {SOUND_CHOICES.map((c) => {
          const selected = on && c.value === kind;
          return (
            <button
              key={c.value}
              aria-pressed={selected}
              title={c.note}
              className={cn("choice is-tight", selected && "is-selected")}
              onClick={() => (selected ? onStop() : onPick(c.value))}
            >
              <InkRing ghost />
              {c.label}
              {selected && <InkRing />}
            </button>
          );
        })}
        <button
          aria-pressed={!on}
          title={QUIET_NOTE}
          className={cn("choice is-tight", !on && "is-selected")}
          onClick={onStop}
        >
          <InkRing ghost />
          静
          {!on && <InkRing />}
        </button>
      </div>
      <p className="mt-1.5 px-1.5 text-[12px] tracking-[0.15em] text-muted-foreground">
        {current?.note ?? QUIET_NOTE}
      </p>
    </>
  );
}
