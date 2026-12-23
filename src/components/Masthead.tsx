import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import solarLunar from "solarlunar-es";
import { cn } from "@/lib/utils";
import { greeting } from "@/lib/format";
import { useToday } from "@/lib/useToday";
import { solarTermOf } from "@/lib/terms";

export type ViewId = "timer" | "tasks" | "stats" | "settings";

interface MastheadProps {
  view: ViewId;
  onChange: (view: ViewId) => void;
}

const ITEMS: { id: ViewId; label: string }[] = [
  { id: "timer", label: "今日" },
  { id: "tasks", label: "日课" },
  { id: "stats", label: "检历" },
  // 凡例:历书里说明体例的那一页,这里放时长、歇、快捷键这些规矩
  { id: "settings", label: "凡例" },
];

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

/** 刊头:同一张纸的天头。刊名、两种历,一道朱线跟着页签走 */
export function Masthead({ view, onChange }: MastheadProps) {
  const now = useToday();
  /** 半分钟一跳:只为让问候语跟着时辰走;日期仍由 useToday 管 */
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const lunar = useMemo(
    () =>
      // 重载含时间戳入参(返回 number),年月日入参必返回历法对象,此处收窄
      solarLunar.solar2lunar(
        now.getFullYear(),
        now.getMonth() + 1,
        now.getDate(),
      ) as { gzYear: string; monthCn: string; dayCn: string },
    [now],
  );

  const term = useMemo(() => solarTermOf(now), [now]);

  const navRef = useRef<HTMLElement>(null);
  const [line, setLine] = useState({ left: 0, width: 0 });

  // 朱线的落点:页签宽减去末字后多出的一个字距。
  // 字体晚到或窗口缩放都会改变页签宽度,量一次不够,要跟着重量
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const el = nav.querySelector<HTMLElement>(".tab.is-active");
      if (!el) return;
      const gap = parseFloat(getComputedStyle(el).letterSpacing) || 0;
      setLine({ left: el.offsetLeft, width: Math.max(0, el.offsetWidth - gap) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [view]);

  return (
    <header className="masthead">
      <span className="brand">坐香历</span>

      <div className="dates">
        <div>
          <b>
            {lunar.gzYear}年 {lunar.monthCn}{lunar.dayCn}
          </b>
          <span className={cn("term", term.isTermDay && "is-term-day")} title="节气">
            {" "}· {term.name}
          </span>
        </div>
        <div>
          {now.getFullYear()}年{now.getMonth() + 1}月{now.getDate()}日 星期
          {WEEK[now.getDay()]} · {greeting()}
        </div>
      </div>

      <nav ref={navRef} className="tabs">
        {ITEMS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            aria-current={view === id ? "page" : undefined}
            className={cn("tab", view === id && "is-active")}
          >
            {label}
            {id === "settings" && <span className="tab-note">设置</span>}
          </button>
        ))}
        <span
          className="tab-line"
          aria-hidden
          style={{ transform: `translateX(${line.left}px) scaleX(${line.width})` }}
        />
      </nav>
    </header>
  );
}
