import { useGT } from "gt-react";

import { useSanctuaryTheme } from "../../hooks/useSanctuaryTheme";
import { useSanctuaryThemeOptionLabel } from "../forge/sanctuaryThemeCopy";
import { SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

export function SanctuaryThemeRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const setting = searchableSetting("sanctuary-theme");
  const [theme, setTheme] = useSanctuaryTheme();
  const wukongLabel = useSanctuaryThemeOptionLabel("wukong");
  const eldenLabel = useSanctuaryThemeOptionLabel("elden");

  return (
    <SettingsRow
      {...setting}
      description={gt(
        "Choose the pixel sanctuary scene for the bot room (Ancient Temple or Roundtable Hold).",
      )}
      devicePreference
      control={
        <select
          aria-label={setting.title}
          className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm sm:w-auto"
          value={theme}
          onChange={(event) => setTheme(event.currentTarget.value === "elden" ? "elden" : "wukong")}
        >
          <option value="wukong">{wukongLabel}</option>
          <option value="elden">{eldenLabel}</option>
        </select>
      }
    />
  );
}
