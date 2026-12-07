import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { removeLocalStorageItem } from "../../hooks/useLocalStorage";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
import { SanctuaryThemeRow } from "../settings/SanctuaryThemeRow";
import { SidebarProvider } from "../ui/sidebar";
import { SidebarChromeFooter } from "./SidebarChrome";

// The sanctuary navigation button in the utility menu only renders in the desktop app.
vi.mock("../../env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../env")>()),
  isElectron: true,
}));

describe("SidebarChromeFooter sanctuary theme label", () => {
  it("updates the Forge utility button label live from Ancient Temple to Roundtable Hold and restores on remount", async () => {
    const previous = localStorage.getItem(SANCTUARY_THEME_STORAGE_KEY);
    removeLocalStorageItem(SANCTUARY_THEME_STORAGE_KEY);
    using _cleanup = {
      [Symbol.dispose]() {
        if (previous === null) removeLocalStorageItem(SANCTUARY_THEME_STORAGE_KEY);
        else localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, previous);
      },
    };

    const themeSelect = page.getByRole("combobox", { name: "Sanctuary theme" });

    {
      await using screen = await render(
        <SidebarProvider>
          <SidebarChromeFooter />
          <SanctuaryThemeRow />
        </SidebarProvider>,
      );

      await expect.element(screen.getByRole("button", { name: "Ancient Temple" })).toBeVisible();
      await themeSelect.selectOptions("elden");

      await expect.element(screen.getByRole("button", { name: "Roundtable Hold" })).toBeVisible();
      await expect
        .element(screen.getByRole("button", { name: "Ancient Temple" }))
        .not.toBeInTheDocument();
    }

    await using remounted = await render(
      <SidebarProvider>
        <SidebarChromeFooter />
      </SidebarProvider>,
    );
    await expect.element(remounted.getByRole("button", { name: "Roundtable Hold" })).toBeVisible();
  });
});
