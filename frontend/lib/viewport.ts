"use client";
// 视口宽度相关的判断。断点与 app/globals.css 里手机样式用的 640px 一致。
import { useEffect, useState } from "react";

const PHONE_QUERY = "(max-width: 640px)";

/** 当前是否手机宽度。挂载前(静态 HTML 与水合)还不知道,返回 null;之后随窗口宽度变化更新。 */
export function useIsPhone(): boolean | null {
  const [phone, setPhone] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return phone;
}
