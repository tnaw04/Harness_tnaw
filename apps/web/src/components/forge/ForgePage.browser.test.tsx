import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { LAST_USED_PROJECT_STORAGE_KEY } from "../../hooks/useHandleNewThread";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
import { getRouter } from "../../router";

const state = vi.hoisted(() => ({
  projects: [] as Array<ReturnType<typeof makeProject>>,
  openCommandPalette: vi.fn(),
}));

vi.mock(import("../../env"), async (original) => ({
  ...(await original()),
  isElectron: true,
}));
vi.mock(import("../../routes/__root"), async () => {
  const { createRootRoute, Outlet } = await import("@tanstack/react-router");
  return {
    Route: createRootRoute({
      beforeLoad: () => ({ authGateState: { status: "authenticated" } as const }),
      component: Outlet,
    }),
  } as never;
});
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProjects: () => state.projects as never,
  useVisibleThreadShells: () => [],
  useAllEnvironmentShellsBootstrapped: () => true,
}));
vi.mock(import("../../commandPaletteBus"), async (original) => ({
  ...(await original()),
  openCommandPalette: state.openCommandPalette,
}));
vi.mock(import("../NoProjectsHero"), () => ({
  NoProjectsHero: () => <p>Existing sessions landing</p>,
}));
vi.mock(import("../ThreadRouteView"), () => ({
  ThreadRouteView: ({ target }) => (
    <output>{target.kind === "server" ? target.threadRef.threadId : target.draftId}</output>
  ),
}));
vi.mock(import("../promptLinks/ThreadLinkPrompt"), () => ({
  ThreadLinkPrompt: () => null,
}));

function makeProject(environmentId: string, title: string, updatedAt: string) {
  return {
    environmentId: EnvironmentId.make(environmentId),
    id: ProjectId.make("shared-project-id"),
    title,
    updatedAt,
    createdAt: updatedAt,
    archivedAt: null,
  };
}

async function openRoute(path: string, projects: typeof state.projects = []) {
  state.projects = projects;
  state.openCommandPalette.mockClear();
  const router = getRouter(createMemoryHistory({ initialEntries: [path] }));
  await router.load();
  const screen = await render(<RouterProvider router={router} />, { router: false });
  return { router, screen };
}

describe("Forge desktop navigation", () => {
  it("opens the Forge from desktop home and opens the existing add-project flow", async () => {
    const { router, screen } = await openRoute("/");
    await using rendered = screen;

    const openProject = rendered.getByRole("button", { name: "Open project" });
    await expect.element(rendered.getByRole("main", { name: "Ancient Temple" })).toBeVisible();
    await expect.element(rendered.getByRole("heading", { name: "Ancient Temple" })).toBeVisible();
    await expect.element(openProject).toBeVisible();
    expect(router.state.location.pathname).toBe("/forge");
    await userEvent.click(openProject);
    expect(state.openCommandPalette).toHaveBeenCalledWith({ open: "add-project" });

    await userEvent.click(rendered.getByRole("button", { name: "Sessions" }));
    await expect.element(rendered.getByText("Existing sessions landing")).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
  });

  it("selects the newest project, then switches environments without mixing project IDs", async () => {
    const older = makeProject("work-laptop", "Testing workspace", "2026-11-28T07:00:00Z");
    const newer = makeProject("main-laptop", "Main workspace", "2026-11-29T07:00:00Z");
    const { router, screen } = await openRoute("/", [older, newer]);
    await using rendered = screen;
    const project = rendered.getByRole("combobox", { name: "Project" });
    await expect
      .element(project)
      .toHaveValue(scopedProjectKey(scopeProjectRef(newer.environmentId, newer.id)));
    await expect
      .element(rendered.getByText("No bots configured for this project yet"))
      .toBeVisible();

    const olderKey = scopedProjectKey(scopeProjectRef(older.environmentId, older.id));
    (project.element() as HTMLElement).focus();
    await project.selectOptions(olderKey);
    await expect.element(project).toHaveValue(olderKey);
    await expect.element(project).toHaveFocus();
    expect(router.state.location.search).toMatchObject({ project: olderKey });
  });

  it("keeps a direct thread link on the existing thread screen", async () => {
    const { router, screen } = await openRoute("/environment-1/thread-1");
    await using rendered = screen;
    await expect.element(rendered.getByRole("status")).toHaveTextContent("thread-1");
    expect(router.state.location.pathname).toBe("/environment-1/thread-1");
  });

  it("honors a selected project in a Forge link", async () => {
    const project = makeProject("machine-a", "Selected workspace", "2026-11-28T07:00:00Z");
    const other = makeProject("machine-b", "Newer workspace", "2026-11-29T07:00:00Z");
    const key = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
    const { screen } = await openRoute(`/forge?project=${encodeURIComponent(key)}`, [
      project,
      other,
    ]);
    await using rendered = screen;
    await expect.element(rendered.getByRole("combobox", { name: "Project" })).toHaveValue(key);
  });

  it("opens the last-used project and labels same-title copies by machine", async () => {
    const remembered = makeProject("laptop", "Harness", "2026-11-28T07:00:00Z");
    const newer = makeProject("desktop", "Harness", "2026-11-29T07:00:00Z");
    const key = scopedProjectKey(scopeProjectRef(remembered.environmentId, remembered.id));
    const previous = localStorage.getItem(LAST_USED_PROJECT_STORAGE_KEY);
    using _resetProject = {
      [Symbol.dispose]() {
        if (previous === null) localStorage.removeItem(LAST_USED_PROJECT_STORAGE_KEY);
        else localStorage.setItem(LAST_USED_PROJECT_STORAGE_KEY, previous);
      },
    };
    localStorage.setItem(LAST_USED_PROJECT_STORAGE_KEY, JSON.stringify(key));
    const { screen } = await openRoute("/", [remembered, newer]);
    await using rendered = screen;
    const selector = rendered.getByRole("combobox", { name: "Project" });
    await expect.element(selector).toHaveValue(key);
    await expect
      .element(selector.getByRole("option", { name: "Harness · laptop" }))
      .toBeInTheDocument();
    await expect
      .element(selector.getByRole("option", { name: "Harness · desktop" }))
      .toBeInTheDocument();
  });

  it("renders Roundtable Hold landmark and heading on /forge when elden sanctuary theme is stored", async () => {
    const previous = localStorage.getItem(SANCTUARY_THEME_STORAGE_KEY);
    localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, JSON.stringify("elden"));
    using _cleanup = {
      [Symbol.dispose]() {
        if (previous === null) localStorage.removeItem(SANCTUARY_THEME_STORAGE_KEY);
        else localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, previous);
      },
    };

    const { screen } = await openRoute("/forge");
    await using rendered = screen;
    await expect.element(rendered.getByRole("main", { name: "Roundtable Hold" })).toBeVisible();
    await expect.element(rendered.getByRole("heading", { name: "Roundtable Hold" })).toBeVisible();
  });
});
