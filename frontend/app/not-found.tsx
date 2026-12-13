"use client";
import Link from "next/link";

import { useT } from "@/lib/i18n";

export default function NotFound() {
  const t = useT();
  return (
    <div className="container" style={{ textAlign: "center", paddingTop: 80 }}>
      <h1 style={{ fontSize: 40, margin: 0 }}>404</h1>
      <p style={{ color: "var(--muted)" }}>{t("notFound.message")}</p>
      <p style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
        <Link className="btn" href="/">📈 {t("notFound.board")}</Link>
        <Link className="btn" href="/desk/">📋 {t("notFound.desk")}</Link>
        <Link className="btn" href="/reports/">📜 {t("notFound.reports")}</Link>
        <Link className="btn" href="/tracker/">🎯 {t("notFound.tracker")}</Link>
        <Link className="btn" href="/help/">❓ {t("notFound.help")}</Link>
      </p>
    </div>
  );
}
