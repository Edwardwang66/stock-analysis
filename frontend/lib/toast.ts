// 轻量提示(toast):代替 alert()。任何地方调用 toast("…"),由外壳里的 <Toaster/> 显示。
// 带 action 时可用来做「撤销」。
export interface ToastItem {
  id: number;
  message: string;
  tone: "info" | "success" | "error";
  actionLabel?: string;
  onAction?: () => void;
}

type Listener = (items: ToastItem[]) => void;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((fn) => fn(items));

export function subscribeToasts(fn: Listener): () => void {
  listeners.add(fn);
  fn(items);
  return () => { listeners.delete(fn); };
}

export function dismissToast(id: number): void {
  items = items.filter((it) => it.id !== id);
  emit();
}

export function toast(message: string, opts: Partial<Omit<ToastItem, "id" | "message">> = {}): number {
  const id = nextId++;
  items = [...items.slice(-2), { id, message, tone: opts.tone ?? "info", actionLabel: opts.actionLabel, onAction: opts.onAction }];
  emit();
  if (typeof window !== "undefined") window.setTimeout(() => dismissToast(id), opts.actionLabel ? 7000 : 4000);
  return id;
}
