import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { DesktopStartupPageRow } from "./DesktopStartupPageRow";
import { removeLocalStorageItem } from "../../hooks/useLocalStorage";

it("defaults to Ancient Temple and restores the chosen startup page after remount", async () => {
  const key = "harness:desktop-startup-page";
  removeLocalStorageItem(key);
  using _cleanup = { [Symbol.dispose]: () => removeLocalStorageItem(key) };
  const select = page.getByRole("combobox", { name: "Startup page" });
  {
    await using _screen = await render(<DesktopStartupPageRow />);
    await expect.element(select).toHaveValue("forge");
    const templeOption = select.getByRole("option", { name: "Ancient Temple", exact: true });
    await expect.element(templeOption).toBeInTheDocument();
    await expect.element(templeOption).toHaveAttribute("value", "forge");
    await select.selectOptions("sessions");
  }
  await using _screen = await render(<DesktopStartupPageRow />);
  await expect.element(select).toHaveValue("sessions");
});
