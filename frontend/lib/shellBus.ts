// 外壳里的面板(命令面板、设置)由任意位置打开:发一个窗口事件,AppShell 监听。
export const OPEN_PALETTE = "ui:open-palette";
export const OPEN_SETTINGS = "ui:open-settings";

export function openPalette(): void { window.dispatchEvent(new CustomEvent(OPEN_PALETTE)); }
export function openSettings(): void { window.dispatchEvent(new CustomEvent(OPEN_SETTINGS)); }
