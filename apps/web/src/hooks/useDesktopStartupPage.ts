import * as Schema from "effect/Schema";
import { useLocalStorage } from "./useLocalStorage";

const startupPage = Schema.Literals(["forge", "sessions"]);

export function useDesktopStartupPage() {
  return useLocalStorage("harness:desktop-startup-page", "forge", startupPage);
}
