import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { openCommandPalette } from "../commandPaletteBus";
import { sortScopedProjectsForSidebar } from "../components/Sidebar.logic";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { ForgePage } from "../components/forge/ForgePage";
import { SidebarInset } from "../components/ui/sidebar";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import {
  useAllEnvironmentShellsBootstrapped,
  useProjects,
  useVisibleThreadShells,
} from "../state/entities";

function ForgeRouteView() {
  const gt = useGT();
  const { project: projectKey } = Route.useSearch();
  const navigate = Route.useNavigate();
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const choices = sortScopedProjectsForSidebar(
    projects.filter((project) => project.archivedAt == null),
    threads,
    "updated_at",
  ).map((project) => ({
    key: scopedProjectKey(scopeProjectRef(project.environmentId, project.id)),
    project,
  }));
  const selected = choices.find((choice) => choice.key === projectKey) ?? choices[0];
  const area = workspaceAreaProps("home", 1, gt("The Forge"));

  return (
    <SidebarInset {...area} role="main" className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader electron />
      <ForgePage
        projectName={selected?.project.title ?? null}
        projectSelectorSlot={
          selected && (
            <select
              aria-label={gt("Project")}
              className="max-w-56 rounded-md border border-forge-border bg-forge-bg px-2.5 py-1 text-xs font-medium text-forge-ink focus-visible:outline-2 focus-visible:outline-forge-ember"
              value={selected.key}
              onChange={(event) =>
                void navigate({ to: "/forge", search: { project: event.currentTarget.value } })
              }
            >
              {choices.map(({ key, project }) => (
                <option key={key} value={key}>
                  {project.title}
                </option>
              ))}
            </select>
          )
        }
        members={[]}
        handoffs={[]}
        initialReducedMotion={window.matchMedia("(prefers-reduced-motion: reduce)").matches}
        syncState={bootstrapped ? "ready" : "syncing"}
        onOpenProject={() => openCommandPalette({ open: "add-project" })}
        onOpenSessions={() =>
          void navigate({
            to: "/",
            search: { view: "sessions", ...(selected ? { project: selected.key } : {}) },
          })
        }
        onOpenSettings={() => void navigate({ to: "/settings/general" })}
      />
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/forge")({
  validateSearch: (search: Record<string, unknown>): { project?: string } =>
    typeof search.project === "string" ? { project: search.project } : {},
  beforeLoad: () => {
    if (!isElectron) throw redirect({ to: "/", replace: true });
  },
  component: ForgeRouteView,
});
