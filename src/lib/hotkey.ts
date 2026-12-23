/** 默认的全局快捷键。Rust 侧(lib.rs 的 TOGGLE_SHORTCUT)与它必须一致 */
export const DEFAULT_SHORTCUT = "Ctrl+Alt+Space";

export interface KeyLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** 认得的键(键名即 KeyboardEvent.code)与写给人看的名字;Super 只是修饰键,不出现在这里 */
const KEY_NAMES: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Space: "Space",
  Enter: "Enter",
  Tab: "Tab",
  Backspace: "Backspace",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Insert: "Insert",
  Delete: "Delete",
  PrintScreen: "PrtSc",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
};
const SUPER = "Win";

/** 字母、数字、F1–F12 与 KEY_NAMES 里的键 */
function keyOf(code: string): string | null {
  if (/^(Key[A-Z]|Digit\d|F([1-9]|1[0-2]))$/.test(code)) return code;
  if (code === "NumpadEnter") return "Enter";
  return code in KEY_NAMES ? code : null;
}

/**
 * 按下的这一下 → 组合键串(global-hotkey 的写法),比如 Ctrl+Alt+Space。
 * 只按着修饰键、或者不带 Ctrl / Alt / Win 的,都不成立——
 * 裸键会被全局占住,别处就打不出这个字了
 */
export function shortcutOf(e: KeyLike): string | null {
  const key = keyOf(e.code);
  if (!key) return null;
  if (!e.ctrlKey && !e.altKey && !e.metaKey) return null;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super");
  return [...mods, key].join("+");
}

/** 组合键串 → 写给人看:Ctrl+Alt+Space → Ctrl + Alt + Space */
export function shortcutLabel(shortcut: string): string {
  return shortcut
    .split("+")
    .map((token) => KEY_NAMES[token] ?? (token === "Super" ? SUPER : token.replace(/^(Key|Digit)/, "")))
    .join(" + ");
}

/** 一占就劫持日常操作的常用组合:录制时拦下,别为一炷香把全系统的复制粘贴改了 */
const COMMON_CTRL: Record<string, string> = {
  KeyA: "全选",
  KeyC: "复制",
  KeyV: "粘贴",
  KeyX: "剪切",
  KeyZ: "撤销",
  KeyY: "重做",
  KeyS: "保存",
  KeyF: "查找",
  KeyP: "打印",
  KeyW: "关闭",
  KeyQ: "退出",
  KeyN: "新建",
  KeyO: "打开",
  KeyT: "新建标签页",
};

/** 常用组合返回它的用途;不是常用组合(null)才可当全局快捷键 */
export function commonShortcutOf(shortcut: string): string | null {
  if (shortcut === "Alt+F4") return "关闭窗口";
  const parts = shortcut.split("+");
  if (parts.length === 2 && parts[0] === "Ctrl") return COMMON_CTRL[parts[1]] ?? null;
  return null;
}
