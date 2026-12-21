import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cnNum, formatDuration } from "@/lib/format";
import { VOW_CHOICES } from "@/lib/settings";
import { THEMES, type ThemeId } from "@/lib/useTheme";
import { InkRing } from "@/components/InkRing";

interface FooterBarProps {
  today: { tomatoes: number; seconds: number };
  /** 每次功成 +1,驱动最新一笔朱批重画;0 表示本会话尚未有功成,不播动画 */
  celebrateKey: number;
  /** 今日之约:今天打算坐几炷 */
  vow: number;
  /** 坐满了今日之约:印已落,当日的约不再改 */
  sealed: boolean;
  /** 明说了今日不坐 */
  rest: boolean;
  onVow: (vow: number) => void;
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  /** 闻声总开关(所有声音);开着时字上带朱圈 */
  soundOn: boolean;
  onToggleSound: () => void;
  /** 收成置顶小窗 */
  onCompact: () => void;
}

/** 「正」的五笔笔顺坐标(34×34 视窗,外留 3 格给朱框) */
const ZHENG_STROKES = [
  "M5 7 H29", // 一 横
  "M9 7 V27", // 丨 竖
  "M9 17 H25", // 一 中横
  "M21 17 V27", // 丨 中竖
  "M5 27 H29", // 一 底横
];

/**
 * 页脚:同一张纸的地头。记功一句(今日之约、已课几炷、计时长),正字记数,写满一个便朱框圈住,
 * 坐满今日之约落一枚「日课功成」;右侧是闻声、收窗与三种设色
 */
export function FooterBar({
  today,
  celebrateKey,
  vow,
  sealed,
  rest,
  onVow,
  theme,
  onThemeChange,
  soundOn,
  onToggleSound,
  onCompact,
}: FooterBarProps) {
  const n = today.tomatoes;
  const fulls = Math.floor(n / 5);
  const rem = n % 5;
  // 最新一笔落在哪一组、哪一笔(无新笔时为 -1)
  const lastGroup = n > 0 ? Math.floor((n - 1) / 5) : -1;
  const lastStroke = n > 0 ? (n - 1) % 5 : -1;
  const groups = fulls + (rem > 0 ? 1 : 0);
  // 本会话内刚写满的那个「正」:第五笔落下后朱框才画
  const freshFull = celebrateKey > 0 && n > 0 && rem === 0 ? fulls - 1 : -1;
  // 本会话内刚落下的那枚印:恰好在这一炷坐满
  const freshSeal = celebrateKey > 0 && sealed && n === vow;

  /** 今日之约的择词:点外面、Esc、选定即收 */
  const [picking, setPicking] = useState(false);
  const tallyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!picking) return;
    const onDown = (e: PointerEvent) => {
      if (!tallyRef.current?.contains(e.target as Node)) setPicking(false);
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

  return (
    <footer className="footer">
      <div className="tally" ref={tallyRef}>
        {rest ? (
          "今日不坐"
        ) : (
          <>
            今日之约
            {sealed ? (
              <b>{cnNum(vow)}炷</b>
            ) : (
              <button
                className="status-btn"
                aria-expanded={picking}
                onClick={() => setPicking((v) => !v)}
              >
                {cnNum(vow)}炷
                <i className="caret" />
              </button>
            )}
          </>
        )}
        {" · 已课 "}
        <b>{n}</b> 炷 · 计 <b>{formatDuration(today.seconds)}</b>

        {picking && (
          <div className="picker is-up is-row animate-pop-in">
            {VOW_CHOICES.map((c) => {
              const selected = c === vow;
              return (
                <button
                  key={c}
                  aria-pressed={selected}
                  className={cn("choice is-tight", selected && "is-selected")}
                  onClick={() => {
                    onVow(c);
                    setPicking(false);
                  }}
                >
                  <InkRing ghost />
                  {cnNum(c)}炷
                  {selected && <InkRing />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="zheng-row">
        {Array.from({ length: groups }, (_, g) => (
          <svg key={g} width="28" height="28" viewBox="-3 -3 40 40" className="shrink-0">
            {g < fulls && (
              <rect
                key={g === freshFull ? `frame-${celebrateKey}` : `frame-${g}`}
                x="0"
                y="0"
                width="34"
                height="34"
                rx="2"
                pathLength={100}
                className={
                  g === freshFull
                    ? "zheng-frame animate-frame-draw [animation-delay:0.55s]"
                    : "zheng-frame"
                }
              />
            )}
            {ZHENG_STROKES.slice(0, g === groups - 1 && rem > 0 ? rem : 5).map((d, i) => {
              const isNewest = celebrateKey > 0 && g === lastGroup && i === lastStroke;
              return (
                <path
                  key={isNewest ? `${g}-${i}-${celebrateKey}` : `${g}-${i}`}
                  d={d}
                  stroke="var(--cinnabar)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray="48"
                  className={isNewest ? "animate-zhu-draw" : undefined}
                />
              );
            })}
          </svg>
        ))}

        {/* 日课功成:四字方印。换一个 key,每次刚落下都演一遍落印 */}
        {sealed && (
          <span
            key={freshSeal ? `seal-${celebrateKey}` : "seal"}
            className={cn("seal-done", freshSeal && "animate-seal-stamp [animation-delay:0.9s]")}
            role="img"
            aria-label="日课功成"
          >
            <span>日</span>
            <span>课</span>
            <span>功</span>
            <span>成</span>
          </span>
        )}
      </div>

      <div className="themes">
        <button
          onClick={onToggleSound}
          title={soundOn ? "闻声：开着，点一下静音" : "闻声：关了，点一下出声"}
          aria-pressed={soundOn}
          className={cn("theme", soundOn && "is-active")}
        >
          闻声
          {soundOn && <InkRing />}
        </button>
        <button onClick={onCompact} title="收成置顶小窗" className="theme">
          收窗
        </button>
        {THEMES.map((t) => (
          <button
            key={t.id}
            onClick={() => onThemeChange(t.id)}
            title={`换设色：${t.label}`}
            aria-pressed={theme === t.id}
            className={cn("theme", theme === t.id && "is-active")}
          >
            {t.label}
            {theme === t.id && <InkRing />}
          </button>
        ))}
      </div>
    </footer>
  );
}
