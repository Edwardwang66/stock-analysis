"use client";
// 设置面板:语言、时区、主题、涨跌配色集中在这里(U3),不再散落在各页页眉。
import Link from "next/link";

import { Icon } from "@/components/shell/icons";
import Dialog from "@/components/ui/Dialog";
import Segmented from "@/components/ui/Segmented";
import { setLang, useLang, useT, type Lang } from "@/lib/i18n";
import { setTheme, setUpDown, useTheme, useUpDown, type Theme, type UpDown } from "@/lib/prefs";
import { setTz, TZ_OPTIONS, useTz } from "@/lib/timefmt";

export default function SettingsDialog({ open, onClose, searchKey }: { open: boolean; onClose: () => void; searchKey: string }) {
  const t = useT();
  const lang = useLang();
  const tz = useTz();
  const theme = useTheme();
  const updown = useUpDown();
  return (
    <Dialog open={open} onClose={onClose} label={t("shell.settings")} variant="sheet">
      <div className="settings">
        <div className="settings-head">
          <h2>{t("shell.settings")}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t("shell.close")}><Icon name="close" size={18} /></button>
        </div>

        <div className="settings-row">
          <div className="settings-label">{t("shell.setting.language")}</div>
          <Segmented<Lang> label={t("shell.setting.language")} value={lang} onChange={setLang}
            options={[{ value: "en", label: "English" }, { value: "zh", label: "中文" }]} />{/* i18n-ignore: 语言自称 */}
        </div>

        <div className="settings-row">
          <div className="settings-label">
            <label htmlFor="settings-tz">{t("shell.setting.timezone")}</label>
            <p>{t("shell.setting.timezoneHint")}</p>
          </div>
          <select id="settings-tz" className="field" value={tz} onChange={(e) => setTz(e.target.value as typeof tz)}>
            {TZ_OPTIONS.map((o) => <option key={o.key} value={o.key}>{t(`tz.${o.key}`)}</option>)}
          </select>
        </div>

        <div className="settings-row">
          <div className="settings-label">{t("shell.setting.theme")}</div>
          <Segmented<Theme> label={t("shell.setting.theme")} value={theme} onChange={setTheme}
            options={[
              { value: "system", label: t("shell.setting.themeSystem") },
              { value: "light", label: t("shell.setting.themeLight") },
              { value: "dark", label: t("shell.setting.themeDark") },
            ]} />
        </div>

        <div className="settings-row">
          <div className="settings-label">
            <div>{t("shell.setting.updown")}</div>
            <p>{t("shell.setting.updownHint")}</p>
          </div>
          <Segmented<UpDown> label={t("shell.setting.updown")} value={updown} onChange={setUpDown}
            options={[
              { value: "green-up", label: <><span className="swatch swatch-green" aria-hidden="true" />{t("shell.setting.greenUp")}</> },
              { value: "red-up", label: <><span className="swatch swatch-red" aria-hidden="true" />{t("shell.setting.redUp")}</> },
            ]} />
        </div>

        <p className="settings-foot">
          {t("shell.setting.shortcuts", { search: searchKey })}{" "}
          <Link href="/help/" onClick={onClose}>{t("nav.help")} →</Link>
        </p>
      </div>
    </Dialog>
  );
}
