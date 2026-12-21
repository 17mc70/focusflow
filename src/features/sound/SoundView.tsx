import { cn } from "@/lib/utils";
import { InkRing } from "@/components/InkRing";
import { QUIET_NOTE, SOUND_CHOICES, type SoundKind } from "@/lib/soundscape";

interface SoundViewProps {
  /** 上一次选的那一声 */
  kind: SoundKind;
  /** 响着没有 */
  on: boolean;
  onPick: (kind: SoundKind) => void;
  onStop: () => void;
}

/** 山声:五行白噪音。点一个即响,再点它或点「静」停下 */
export function SoundView({ kind, on, onPick, onStop }: SoundViewProps) {
  const current = on ? SOUND_CHOICES.find((c) => c.value === kind) : undefined;
  return (
    <div className="animate-in-up relative mx-auto flex h-full w-full max-w-[560px] flex-col overflow-y-auto px-8 py-8">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[20px] font-bold tracking-[0.35em]">山声</h1>
        <span className="text-[11px] tracking-[0.15em] text-muted-foreground">点一个即响 · 再点即停</span>
      </div>

      <div
        className="mt-10 flex flex-wrap items-center justify-center gap-x-1 gap-y-2"
        role="group"
        aria-label="山声"
      >
        {SOUND_CHOICES.map((c) => {
          const selected = on && c.value === kind;
          return (
            <button
              key={c.value}
              aria-pressed={selected}
              className={cn("choice", selected && "is-selected")}
              onClick={() => (selected ? onStop() : onPick(c.value))}
            >
              <InkRing ghost />
              {c.label}
              {selected && <InkRing />}
            </button>
          );
        })}
        <span className="mx-3 h-4 w-px bg-ink/20" aria-hidden />
        <button
          aria-pressed={!on}
          className={cn("choice", !on && "is-selected")}
          onClick={onStop}
        >
          <InkRing ghost />
          静
          {!on && <InkRing />}
        </button>
      </div>

      {/* 选中的那一声的一句小注 */}
      <p className="mt-8 text-center text-[13px] tracking-[0.2em]">{current?.note ?? QUIET_NOTE}</p>

      <p className="mt-8 text-center text-[12px] leading-[2] tracking-[0.18em] text-muted-foreground">
        响着的时候，计时的雨让位；引磬与磬照响
        <br />
        专注里选中的这一声随进度渐收，越近尾声越轻
      </p>
    </div>
  );
}
