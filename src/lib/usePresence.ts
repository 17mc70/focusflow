import { useEffect, useState } from "react";

/**
 * 浮层的开合过渡:关闭时先保留 DOM 一小段,让退场动画播完再卸载。
 * 初次渲染时未打开则完全不挂载。
 */
export function usePresence(open: boolean, duration = 120) {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const id = window.setTimeout(() => setMounted(false), duration);
    return () => window.clearTimeout(id);
  }, [open, mounted, duration]);

  return { show: open || mounted, closing: !open && mounted };
}
