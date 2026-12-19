import { cn } from "@/lib/utils";

/** 逐字定宽的倒计时(宋体数字不等宽,以格锁定) */
export function Clock({ text }: { text: string }) {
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
