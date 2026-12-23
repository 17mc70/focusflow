/** 数据写入失败时的轻声提示:不弹框、不打断,只在页脚上方浮一行,数秒后自退 */
type Listener = (message: string) => void;

const listeners = new Set<Listener>();

/** 浏览器预览里没有原生通道:数据库与命令都会失败,不该把失败当异常弹给看预览的人 */
export const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function reportPersistError(message = "这一下没能落库，稍后再试") {
  for (const listener of listeners) listener(message);
}

export function subscribePersistError(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
