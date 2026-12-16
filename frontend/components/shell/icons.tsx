// 外壳用的线性图标(20px 网格,继承文字颜色)。不用表情符号做界面图标:它们在各平台长得不一样,也不跟随主题。
import type { ReactNode, SVGProps } from "react";

const PATHS: Record<string, ReactNode> = {
  home: <><path d="M3 9.5 10 3l7 6.5" /><path d="M5 8.5V16a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.5" /></>,
  desk: <><rect x="3" y="3" width="14" height="14" rx="2" /><path d="M3 8h14M8 8v9" /></>,
  screener: <><path d="M3 5h14M5.5 10h9M8 15h4" /></>,
  tracker: <><circle cx="10" cy="10" r="7" /><circle cx="10" cy="10" r="3" /><path d="M10 1.5V4M10 16v2.5" /></>,
  intel: <><path d="M3 15l4-5 3 3 5-7" /><path d="M3 17.5h14" /></>,
  reports: <><path d="M6 2.5h6l3 3V16a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 5 16V4a1.5 1.5 0 0 1 1-1.5Z" /><path d="M8 9h4M8 12.5h4" /></>,
  portfolio: <><rect x="2.5" y="6" width="15" height="10.5" rx="2" /><path d="M7 6V4.5A1.5 1.5 0 0 1 8.5 3h3A1.5 1.5 0 0 1 13 4.5V6M2.5 11h15" /></>,
  alerts: <><path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 1.5h-13L5 14Z" /><path d="M8.5 17.5a1.6 1.6 0 0 0 3 0" /></>,
  sources: <><ellipse cx="10" cy="5" rx="6.5" ry="2.5" /><path d="M3.5 5v5c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V5M3.5 10v5c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-5" /></>,
  help: <><circle cx="10" cy="10" r="7.5" /><path d="M7.8 7.8a2.3 2.3 0 1 1 3.3 2.1c-.7.4-1.1.9-1.1 1.6" /><path d="M10 14.2v.1" /></>,
  search: <><circle cx="9" cy="9" r="5.5" /><path d="m13.2 13.2 3.8 3.8" /></>,
  settings: <><path d="M3 6h7M14 6h3M3 14h3M10 14h7" /><circle cx="12" cy="6" r="2" /><circle cx="8" cy="14" r="2" /></>,
  more: <><circle cx="4.5" cy="10" r="1.2" /><circle cx="10" cy="10" r="1.2" /><circle cx="15.5" cy="10" r="1.2" /></>,
  close: <path d="m5 5 10 10M15 5 5 15" />,
  chevron: <path d="m7.5 4.5 5 5.5-5 5.5" />,
  enter: <path d="M16 4v5a2 2 0 0 1-2 2H5m3-3-3 3 3 3" />,
  symbol: <><path d="M3 16V4M3 16h14" /><path d="M6.5 13V9M10 13V6M13.5 13v-3" /></>,
  action: <path d="M11 2.5 4.5 11H10l-1 6.5L15.5 9H10l1-6.5Z" />,
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {PATHS[name]}
    </svg>
  );
}
