import * as Schema from "effect/Schema";

import { useLocalStorage } from "./useLocalStorage";

export const SANCTUARY_THEME_STORAGE_KEY = "harness:sanctuary-theme";
export const SanctuaryThemeSchema = Schema.Literals(["wukong", "elden"]);
export type SanctuaryThemeId = typeof SanctuaryThemeSchema.Type;
export const DEFAULT_SANCTUARY_THEME: SanctuaryThemeId = "wukong";

export function useSanctuaryTheme() {
  return useLocalStorage(
    SANCTUARY_THEME_STORAGE_KEY,
    DEFAULT_SANCTUARY_THEME,
    SanctuaryThemeSchema,
  );
}
