import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { removeLocalStorageItem } from "../../hooks/useLocalStorage";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
import { DesktopStartupPageRow } from "./DesktopStartupPageRow";
import { SanctuaryThemeRow } from "./SanctuaryThemeRow";

it("defaults to Ancient Temple, switches live to Roundtable Hold syncing DesktopStartupPageRow, and restores after remount", async () => {
  removeLocalStorageItem(SANCTUARY_THEME_STORAGE_KEY);
  using _cleanup = { [Symbol.dispose]: () => removeLocalStorageItem(SANCTUARY_THEME_STORAGE_KEY) };

  const themeSelect = page.getByRole("combobox", { name: "Sanctuary theme" });
  const startupSelect = page.getByRole("combobox", { name: "Startup page" });

  {
    await using _screen = await render(
      <div>
        <DesktopStartupPageRow />
        <SanctuaryThemeRow />
      </div>,
    );
    await expect.element(themeSelect).toHaveValue("wukong");
    await expect
      .element(startupSelect.getByRole("option", { name: "Ancient Temple", exact: true }))
      .toHaveAttribute("value", "forge");

    await themeSelect.selectOptions("elden");

    await expect.element(themeSelect).toHaveValue("elden");
    await expect
      .element(startupSelect.getByRole("option", { name: "Roundtable Hold", exact: true }))
      .toHaveAttribute("value", "forge");
  }

  await using _remounted = await render(
    <div>
      <DesktopStartupPageRow />
      <SanctuaryThemeRow />
    </div>,
  );
  await expect.element(themeSelect).toHaveValue("elden");
  await expect
    .element(startupSelect.getByRole("option", { name: "Roundtable Hold", exact: true }))
    .toHaveAttribute("value", "forge");
});

it("recovers cleanly to Ancient Temple when localStorage holds an invalid or corrupt theme value", async () => {
  using _cleanup = { [Symbol.dispose]: () => removeLocalStorageItem(SANCTUARY_THEME_STORAGE_KEY) };

  localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, JSON.stringify("bloodborne"));
  {
    await using _screen = await render(<SanctuaryThemeRow />);
    await expect
      .element(page.getByRole("combobox", { name: "Sanctuary theme" }))
      .toHaveValue("wukong");
  }

  localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, "{invalid");
  await using _corrupt = await render(<SanctuaryThemeRow />);
  await expect
    .element(page.getByRole("combobox", { name: "Sanctuary theme" }))
    .toHaveValue("wukong");
});
