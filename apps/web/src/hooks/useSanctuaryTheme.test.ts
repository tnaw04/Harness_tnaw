import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { removeLocalStorageItem, writeLocalStorageValue } from "./useLocalStorage";
import {
  DEFAULT_SANCTUARY_THEME,
  SANCTUARY_THEME_STORAGE_KEY,
  SanctuaryThemeSchema,
  useSanctuaryTheme,
} from "./useSanctuaryTheme";

function SanctuaryThemeProbe() {
  const [theme] = useSanctuaryTheme();
  return createElement("span", null, theme);
}

afterEach(() => {
  removeLocalStorageItem(SANCTUARY_THEME_STORAGE_KEY);
});

describe("useSanctuaryTheme", () => {
  it("defaults to wukong and reads valid stored elden preference", () => {
    expect(DEFAULT_SANCTUARY_THEME).toBe("wukong");
    expect(renderToStaticMarkup(createElement(SanctuaryThemeProbe))).toBe("<span>wukong</span>");

    writeLocalStorageValue(
      SANCTUARY_THEME_STORAGE_KEY,
      "elden",
      DEFAULT_SANCTUARY_THEME,
      SanctuaryThemeSchema,
    );
    expect(renderToStaticMarkup(createElement(SanctuaryThemeProbe))).toBe("<span>elden</span>");
  });
});
