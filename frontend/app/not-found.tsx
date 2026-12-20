"use client";
// 404:外壳里已经有完整的导航和搜索,这里只说明情况并给两个最常用的去处。
import Link from "next/link";

import { useT } from "@/lib/i18n";
import { openPalette } from "@/lib/shellBus";

export default function NotFound() {
  const t = useT();
  return (
    <div className="container" style={{ textAlign: "center", paddingTop: 72 }}>
      <div className="header" style={{ justifyContent: "center" }}><h1>404</h1></div>
      <p style={{ color: "var(--muted)", margin: "4px 0 20px" }}>{t("notFound.message")}</p>
      <p style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
        <Link className="btn" href="/">{t("notFound.board")}</Link>
        <button type="button" className="btn subtle" onClick={openPalette}>{t("shell.search.open")}</button>
        <Link className="btn subtle" href="/help/">{t("notFound.help")}</Link>
      </p>
    </div>
  );
}
