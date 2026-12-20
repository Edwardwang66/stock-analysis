// 判断「这个标签页里是不是从站内别的页面点过来的」,给返回按钮用。
// 站内跳转(router.push)会让 history.length 变大;地址栏状态用的是 replaceState,不会。
// 所以记下应用加载时的长度,之后变大了就说明有上一页可回。
let initialLength: number | null = null;

/** 应用挂载时调用一次。 */
export function markAppLoaded(): void {
  if (initialLength == null && typeof window !== "undefined") initialLength = window.history.length;
}

export function canGoBack(): boolean {
  return typeof window !== "undefined" && initialLength != null && window.history.length > initialLength;
}
