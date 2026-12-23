import { memo, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import "./mountain-scene.css";

/** 画幅只认这三种相位;与计时状态机的 Phase 同构 */
export type ScenePhase = "idle" | "focus" | "break";

type Knot = [number, number];

/* 三重山的峰谷:一主峰偏侧、长尾低伏,远山圆润,近山尖峭。y 越小山越高 */
const FAR: Knot[] = [
  [0, 96], [70, 84], [160, 14], [210, 62], [280, 108], [350, 112], [430, 50],
  [480, 26], [540, 76], [620, 120], [720, 124], [800, 66], [840, 22], [890, 70],
  [950, 106], [1000, 94],
];
const MID: Knot[] = [
  [0, 140], [40, 128], [120, 62], [200, 132], [260, 150], [330, 98], [400, 44],
  [470, 120], [540, 152], [640, 104], [700, 70], [770, 134], [840, 152],
  [920, 108], [960, 124], [1000, 116],
];
const NEAR: Knot[] = [
  [0, 170], [70, 150], [140, 130], [220, 166], [300, 184], [380, 162],
  [470, 186], [560, 140], [640, 170], [720, 184], [820, 138], [900, 166],
  [1000, 178],
];

/** 近山三处峰顶的松:[x, 山脊 y, 树高, 倾角] */
const PINES: [number, number, number, number][] = [
  [136, 134, 15, -5], [146, 131, 22, 3], [156, 135, 13, 8],
  [556, 144, 14, -6], [566, 141, 21, 2], [576, 145, 12, 7],
  [812, 142, 14, 5], [822, 139, 20, -4], [832, 144, 12, -8],
];

/** 把峰谷连成山脊:峰尖谷圆。s 越大峰越尖(0 圆顶,1 折角);坡上的点顺弦直过 */
export function ridgePath(k: Knot[], s: number): string {
  const n = k.length;
  const isPeak = (i: number) =>
    i > 0 && i < n - 1 && k[i][1] < k[i - 1][1] && k[i][1] < k[i + 1][1];
  const isDip = (i: number) =>
    i > 0 && i < n - 1 && k[i][1] > k[i - 1][1] && k[i][1] > k[i + 1][1];
  /** 该点朝 toward 那一段的控制点:落在弦上;峰顶再按圆度扳向水平 */
  const ctrl = (i: number, toward: number): [number, number] => {
    const [x, y] = k[i];
    const dx = k[toward][0] - x;
    const dy = k[toward][1] - y;
    const chord = Math.hypot(dx, dy) || 1;
    const round = isPeak(i) ? 1 - s : isDip(i) ? 0.8 : 0;
    const ux = (dx / chord) * (1 - round) + (Math.sign(dx) || 1) * round;
    const uy = (dy / chord) * (1 - round);
    const m = Math.hypot(ux, uy) || 1;
    return [x + (ux / m) * (chord / 3), y + (uy / m) * (chord / 3)];
  };
  let d = `M${k[0][0]} ${k[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const c1 = ctrl(i, i + 1);
    const c2 = ctrl(i + 1, i);
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${k[i + 1][0]} ${k[i + 1][1]}`;
  }
  return d;
}

/** 三条山脊的路径只算一次:峰谷是常量,不随每次渲染重建 */
const FAR_PATH = ridgePath(FAR, 0.5);
const MID_PATH = ridgePath(MID, 0.8);
const NEAR_PATH = ridgePath(NEAR, 0.85);

/** 一株远松:瘦长的一点浓墨,微微倾斜,不画枝干 */
function Pine({ x, y, h, lean }: { x: number; y: number; h: number; lean: number }) {
  return (
    <path
      d="M0 0 C-2 -3 -3.6 -7 -3.3 -11 C-3 -15 -1.6 -18.6 0 -20 C1.6 -18.6 3 -15 3.3 -11 C3.6 -7 2 -3 0 0 Z"
      transform={`translate(${x} ${y}) rotate(${lean}) scale(${h / 20})`}
      fill="var(--pine)"
    />
  );
}

/** 墨入纸的滤镜:先沿边缘轻微位移出毛边(warp),再乘一层噪声明暗,做出宣纸吃墨不匀的斑驳 */
export function InkWashFilter({ id, warp = false }: { id: string; warp?: boolean }) {
  return (
    <filter id={id} x="-5%" y="-30%" width="110%" height="160%">
      {warp && (
        <>
          <feTurbulence type="fractalNoise" baseFrequency="0.025 0.09" numOctaves="2" seed="11" result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale="7" xChannelSelector="R" yChannelSelector="G" result="shape" />
        </>
      )}
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="5" result="wash" />
      <feColorMatrix
        in="wash"
        type="matrix"
        values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.8 0.4"
        result="washA"
      />
      <feComposite
        in={warp ? "shape" : "SourceGraphic"}
        in2="washA"
        operator="arithmetic"
        k1="1"
        k2="0"
        k3="0"
        k4="0"
      />
    </filter>
  );
}

/** 小憩开始那一下放鸟;人不在场(窗口藏着/减少动态效果)就不放,回来也不补 */
function useBirdKey(phase: ScenePhase, still: boolean): number {
  const prev = useRef(phase);
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (!still && phase === "break" && prev.current === "focus") {
      setKey((k) => k + 1);
    }
    prev.current = phase;
  }, [phase, still]);
  return key;
}

interface RangeProps {
  phase: ScenePhase;
  className?: string;
  /** 淡版:只留远山与中山,给日课簿、检历页底当背景,不垫在文字下面 */
  faint?: boolean;
  /** 窗口藏着或减少动态效果:不放鸟 */
  still?: boolean;
}

/** 空山画幅:月 → 远山 → 雾 → 中山 → 雾 → 近山 → 归鸟。外层是弹性带,高度随窗口让位 */
export const MountainRange = memo(function MountainRange({
  phase,
  className,
  faint = false,
  still = false,
}: RangeProps) {
  const id = useId();
  const birdKey = useBirdKey(phase, still);

  const far = FAR_PATH;
  const mid = MID_PATH;
  const near = NEAR_PATH;

  return (
    <div className={className} aria-hidden>
      <div className="range h-full">
        {!faint && <div className="moon" />}

        <svg className="ridge ridge-far" viewBox="0 0 1000 208" preserveAspectRatio="none">
          <defs>
            <linearGradient id={`${id}-far`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--ridge-far)" />
              <stop offset="0.38" stopColor="var(--ridge-far)" />
              <stop offset="0.8" stopColor="var(--ridge-far)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${far} L1000 208 L0 208 Z`} fill={`url(#${id}-far)`} />
        </svg>

        <div className="mist mist-a scene-anim" />

        <svg className="ridge ridge-mid" viewBox="0 0 1000 208" preserveAspectRatio="none">
          <defs>
            <linearGradient id={`${id}-mid`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--ridge-mid)" />
              <stop offset="0.32" stopColor="var(--ridge-mid)" />
              <stop offset="0.62" stopColor="var(--ridge-mid)" stopOpacity="0" />
            </linearGradient>
            <InkWashFilter id={`${id}-wash`} />
          </defs>
          <path
            d={`${mid} L1000 208 L0 208 Z`}
            fill={`url(#${id}-mid)`}
            filter={`url(#${id}-wash)`}
          />
        </svg>

        {!faint && (
          <>
            <div className="mist mist-b scene-anim" />

            <svg className="ridge ridge-near" viewBox="0 0 1000 208" preserveAspectRatio="none">
              <defs>
                <linearGradient id={`${id}-near`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--ridge-near)" />
                  <stop offset="0.38" stopColor="var(--ridge-near)" />
                  <stop offset="0.86" stopColor="var(--ridge-near)" stopOpacity="0" />
                </linearGradient>
                <InkWashFilter id={`${id}-ink`} warp />
              </defs>
              <g filter={`url(#${id}-ink)`}>
                <path d={`${near} L1000 208 L0 208 Z`} fill={`url(#${id}-near)`} />
                {/* 勾线:山脊一道浓墨,渲染之上见笔 */}
                <path d={near} fill="none" stroke="var(--pine)" strokeWidth="1.6" strokeOpacity="0.4" />
                {PINES.map(([x, y, h, lean]) => (
                  <Pine key={`${x}-${y}`} x={x} y={y} h={h} lean={lean} />
                ))}
              </g>
            </svg>

            {birdKey > 0 && (
              <div key={birdKey} className="bird scene-anim">
                <svg className="scene-anim" viewBox="0 0 14 7" width="14" height="7">
                  <path
                    d="M0.6 6 Q3.6 -0.5 7 4.6 Q10.4 -0.5 13.4 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
});

interface RainProps {
  /** 0~1,随专注进度由密转疏 */
  intensity: number;
  /** 专注且未暂停时才让雨丝真的下落;其余相位停住,别空转 */
  active?: boolean;
}

/** 新雨:盖住整页的一层雨丝 */
export function Rain({ intensity, active = true }: RainProps) {
  return (
    <div
      className="rain"
      aria-hidden
      data-active={active ? "true" : "false"}
      style={{ "--rain-now": intensity } as CSSProperties & Record<"--rain-now", number>}
    >
      <i className="scene-anim" />
      <i className="scene-anim" />
      <i className="scene-anim" />
      <i className="scene-anim" />
    </div>
  );
}
