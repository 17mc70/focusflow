import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/format";
import { THEMES, type ThemeId } from "@/lib/useTheme";
import { InkRing } from "@/components/InkRing";

interface FooterBarProps {
  today: { tomatoes: number; seconds: number };
  /** 每次功成 +1,驱动最新一笔朱批重画;0 表示本会话尚未有功成,不播动画 */
  celebrateKey: number;
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  /** 听雨开关;开着时字上带朱圈 */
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

/** 页脚:同一张纸的地头。记功一句,正字记数,写满一个便朱框圈住;右侧是听雨、收窗与三种设色 */
export function FooterBar({
  today,
  celebrateKey,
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

  return (
    <footer className="footer">
      <div className="tally">
        今日已课 <b>{n}</b> 炷 · 计 <b>{formatDuration(today.seconds)}</b>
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
      </div>

      <div className="themes">
        <button
          onClick={onToggleSound}
          title={soundOn ? "听雨：正在落雨，点一下静音" : "听雨：起课落雨，段毕一声磬"}
          aria-pressed={soundOn}
          className={cn("theme", soundOn && "is-active")}
        >
          听雨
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
