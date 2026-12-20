import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { DEFAULT_SHORTCUT } from "./hotkey";

/** Rust 侧的偏好(settings.json):开机自启与全局快捷键。启动时就要用,所以不放在 localStorage */
export interface NativeSettings {
  autostart: boolean;
  shortcut: string;
}

const FALLBACK: NativeSettings = { autostart: true, shortcut: DEFAULT_SHORTCUT };

/** 浏览器预览里没有原生通道:就地改、不落盘,界面照样可以看 */
const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** 凡例页正在录新的快捷键。这期间按下旧快捷键不该真的去起课——全局快捷键并不会把按键吞掉 */
let capturing = false;
export const shortcutCapture = {
  begin: () => {
    capturing = true;
  },
  end: () => {
    capturing = false;
  },
  active: () => capturing,
};

export function useNativeSettings() {
  const [native, setNative] = useState<NativeSettings>(FALLBACK);

  // 托盘里勾选开机自启也会改这份偏好,所以除了启动时读一次,还要听着它变
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    invoke<NativeSettings>("get_settings")
      .then((s) => {
        if (!disposed) setNative(s);
      })
      .catch(() => {
        /* 浏览器预览 */
      });
    listen<NativeSettings>("settings-changed", (e) => setNative(e.payload))
      .then((off) => {
        if (disposed) off();
        else unlisten = off;
      })
      .catch(() => {
        /* 浏览器预览 */
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  /** 改不成就把错误抛给凡例页去说;预览里没有通道,就当改成了 */
  const setAutostart = useCallback(
    (on: boolean) =>
      invoke<NativeSettings>("set_autostart", { enabled: on })
        .then(setNative)
        .catch((e: unknown) => {
          if (inTauri()) throw e;
          setNative((v) => ({ ...v, autostart: on }));
        }),
    [],
  );

  const setShortcut = useCallback(
    (shortcut: string) =>
      invoke<NativeSettings>("set_shortcut", { shortcut })
        .then(setNative)
        .catch((e: unknown) => {
          if (inTauri()) throw e;
          setNative((v) => ({ ...v, shortcut }));
        }),
    [],
  );

  return { native, setAutostart, setShortcut };
}
