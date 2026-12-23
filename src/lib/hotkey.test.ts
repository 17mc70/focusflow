import { describe, expect, it } from "vitest";
import { DEFAULT_SHORTCUT, commonShortcutOf, shortcutLabel, shortcutOf, type KeyLike } from "./hotkey";

const key = (code: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe("shortcutOf", () => {
  it("默认组合:写成 global-hotkey 认得的样子", () => {
    expect(shortcutOf(key("Space", { ctrlKey: true, altKey: true }))).toBe("Ctrl+Alt+Space");
    expect(DEFAULT_SHORTCUT).toBe("Ctrl+Alt+Space");
  });

  it("修饰键顺序固定,末尾是键", () => {
    expect(
      shortcutOf(key("KeyK", { metaKey: true, shiftKey: true, altKey: true, ctrlKey: true })),
    ).toBe("Ctrl+Alt+Shift+Super+KeyK");
    expect(shortcutOf(key("F5", { ctrlKey: true }))).toBe("Ctrl+F5");
    expect(shortcutOf(key("NumpadEnter", { altKey: true }))).toBe("Alt+Enter");
  });

  it("只按着修饰键:不成立,等人把主键按下去", () => {
    expect(shortcutOf(key("ControlLeft", { ctrlKey: true }))).toBeNull();
    expect(shortcutOf(key("ShiftRight", { shiftKey: true }))).toBeNull();
    expect(shortcutOf(key("AltLeft", { altKey: true, ctrlKey: true }))).toBeNull();
  });

  it("不带 Ctrl / Alt / Win 的不成立——裸键会被全局占住", () => {
    expect(shortcutOf(key("KeyA"))).toBeNull();
    expect(shortcutOf(key("KeyA", { shiftKey: true }))).toBeNull();
    expect(shortcutOf(key("Space"))).toBeNull();
  });

  it("不认的键(Esc、输入法、系统键、F13 以上)不成立", () => {
    expect(shortcutOf(key("Escape", { ctrlKey: true }))).toBeNull();
    expect(shortcutOf(key("CapsLock", { ctrlKey: true }))).toBeNull();
    expect(shortcutOf(key("Convert", { altKey: true }))).toBeNull();
    expect(shortcutOf(key("F13", { ctrlKey: true }))).toBeNull();
  });
});

describe("shortcutLabel", () => {
  it("写给人看", () => {
    expect(shortcutLabel("Ctrl+Alt+Space")).toBe("Ctrl + Alt + Space");
    expect(shortcutLabel("Super+KeyD")).toBe("Win + D");
    expect(shortcutLabel("Ctrl+Shift+Digit3")).toBe("Ctrl + Shift + 3");
    expect(shortcutLabel("Alt+ArrowUp")).toBe("Alt + ↑");
    expect(shortcutLabel("Ctrl+Minus")).toBe("Ctrl + -");
  });
});

describe("commonShortcutOf", () => {
  it("拦下劫持日常操作的组合", () => {
    expect(commonShortcutOf("Ctrl+KeyC")).toBe("复制");
    expect(commonShortcutOf("Ctrl+KeyV")).toBe("粘贴");
    expect(commonShortcutOf("Ctrl+KeyA")).toBe("全选");
    expect(commonShortcutOf("Alt+F4")).toBe("关闭窗口");
  });

  it("带 Alt / Super / Shift 的与默认组合都放行", () => {
    expect(commonShortcutOf("Ctrl+Alt+KeyC")).toBeNull();
    expect(commonShortcutOf("Ctrl+Shift+KeyV")).toBeNull();
    expect(commonShortcutOf("Ctrl+Alt+Space")).toBeNull();
    expect(commonShortcutOf("Super+KeyD")).toBeNull();
    expect(commonShortcutOf("Ctrl+Alt+KeyK")).toBeNull();
  });
});
