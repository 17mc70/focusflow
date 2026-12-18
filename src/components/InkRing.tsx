/** 一圈手绘感的朱圈,套在选中的字上。ghost 为悬停时浮出的淡墨圈 */
const RING =
  "M78 6 C56 1 18 3 8 13 C-1 24 21 38 52 37 C81 36 99 27 96 15 C93 7 80 4 66 4";

export function InkRing({ ghost = false }: { ghost?: boolean }) {
  return (
    <svg
      className={ghost ? "ink-ring is-ghost" : "ink-ring"}
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d={RING} pathLength={100} className={ghost ? undefined : "animate-ring-draw"} />
    </svg>
  );
}
