import { useGT } from "gt-react";
import { useDesktopStartupPage } from "../../hooks/useDesktopStartupPage";
import { useSanctuaryTheme } from "../../hooks/useSanctuaryTheme";
import { useSanctuaryCopy } from "../forge/sanctuaryThemeCopy";
import { SettingsRow } from "./settingsLayout";

export function DesktopStartupPageRow() {
  const gt = useGT();
  const [page, setPage] = useDesktopStartupPage();
  const [sanctuaryTheme] = useSanctuaryTheme();
  const sanctuaryCopy = useSanctuaryCopy(sanctuaryTheme);
  const label = gt("Startup page");
  return (
    <SettingsRow
      title={label}
      description={gt("Choose what opens when you start the desktop app.")}
      devicePreference
      control={
        <select
          aria-label={label}
          className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm sm:w-auto"
          value={page}
          onChange={(event) =>
            setPage(event.currentTarget.value === "sessions" ? "sessions" : "forge")
          }
        >
          <option value="forge">{sanctuaryCopy.roomTitle}</option>
          <option value="sessions">{gt("Sessions")}</option>
        </select>
      }
    />
  );
}
