import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import appCss from "../../index.css?inline";
import { render } from "../../../test/render";
import { removeLocalStorageItem } from "../../hooks/useLocalStorage";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
import { SanctuaryThemeRow } from "../settings/SanctuaryThemeRow";
import { StandalonePageHeader } from "../ui/standalone-page";
import { SidebarProvider } from "../ui/sidebar";
import { SidebarBrandWidthProbe, SidebarChromeFooter, SidebarChromeHeader } from "./SidebarChrome";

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

describe("SidebarChromeHeader & StandalonePageHeader Harness_tnaw branding", () => {
  it("renders the Harness_tnaw starfish mascot and wordmark within the minimum sidebar width and removes T3 labels", async () => {
    await page.viewport(1024, 768);
    const widths: number[] = [];

    await using screen = await render(
      <>
        <style>{appCss}</style>
        <SidebarProvider>
          <SidebarChromeHeader isElectron />
          <SidebarBrandWidthProbe isElectron onWidthChange={(width) => widths.push(width)} />
        </SidebarProvider>
      </>,
    );

    const homeLink = screen.getByRole("link", { name: "Harness_tnaw home" });
    await expect.element(homeLink).toBeVisible();
    await expect.element(homeLink).toHaveTextContent("Harness_tnaw");

    const icon = homeLink
      .element()
      .querySelector<HTMLImageElement>('img[data-slot="harness-brand-icon"]');
    expect(icon).not.toBeNull();
    await vi.waitFor(() => {
      expect(icon?.complete).toBe(true);
      expect(icon?.naturalWidth).toBe(64);
      expect(icon?.naturalHeight).toBe(64);
    });

    expect(screen.container.querySelector('[aria-label="T3"]')).toBeNull();
    expect(screen.container.querySelector('[aria-label="T3 Code home"]')).toBeNull();
    expect(homeLink.element().getBoundingClientRect().width).toBeLessThanOrEqual(130);

    await vi.waitFor(() => {
      const measured = widths.at(-1) ?? 0;
      expect(measured).toBeGreaterThan(0);
      expect(measured).toBeLessThanOrEqual(256);
    });
  });

  it("renders the Harness_tnaw starfish mascot and wordmark on standalone page headers", async () => {
    await using screen = await render(
      <StandalonePageHeader title="Sign in" description="Connect" />,
    );

    const brand = screen.getByRole("img", { name: "Harness_tnaw" });
    await expect.element(brand).toBeVisible();
    await expect.element(brand).toHaveTextContent("Harness_tnaw");
    const icon = brand
      .element()
      .querySelector<HTMLImageElement>('img[data-slot="harness-brand-icon"]');
    expect(icon).not.toBeNull();
    await vi.waitFor(() => {
      expect(icon?.complete).toBe(true);
      expect(icon?.naturalWidth).toBe(64);
      expect(icon?.naturalHeight).toBe(64);
    });
  });
});
