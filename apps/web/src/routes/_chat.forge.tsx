import { useAtomValue } from "@effect/atom-react";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { resolveProvidersForCwd } from "@t3tools/client-runtime/providerSkills";
import { createForgeTeamAtoms, mergeForgeMembers } from "@t3tools/client-runtime/state/projects";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  isForgeProviderReady,
  resolveProjectProviderInstanceEnabled,
  type EnvironmentId,
  type ForgeMember,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { openCommandPalette } from "../commandPaletteBus";
import { sortScopedProjectsForSidebar } from "../components/Sidebar.logic";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { useProviderWorkspaceSnapshotRefresh } from "../components/chat/useProviderWorkspaceSnapshotRefresh";
import { ForgePage } from "../components/forge/ForgePage";
import { ForgeTeamDialog } from "../components/forge/ForgeTeamDialog";
import type { ForgeSceneMember } from "../components/forge/forgeSceneState";
import { Button } from "../components/ui/button";
import { SidebarInset } from "../components/ui/sidebar";
import { connectionAtomRuntime } from "../connection/runtime";
import { isElectron } from "../env";
import {
  LAST_USED_PROJECT_STORAGE_KEY,
  lastUsedProjectKeySchema,
} from "../hooks/useHandleNewThread";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { formatProviderDriverKindLabel } from "../providerModels";
import {
  useAllEnvironmentShellsBootstrapped,
  useProjects,
  useVisibleThreadShells,
} from "../state/entities";
import { useEnvironments, useEnvironmentProviders } from "../state/environments";
import { useEnvironmentQuery } from "../state/query";
import { useAtomCommand } from "../state/use-atom-command";

const forgeTeam = createForgeTeamAtoms(connectionAtomRuntime);
const noTeamPermission = Atom.make(false).pipe(Atom.withLabel("forge:no-project-permission"));
const noTeamMembers = Atom.make<readonly ForgeMember[]>([]).pipe(
  Atom.withLabel("forge:no-project-members"),
);

function ForgeWorkspaceModelProbe({
  environmentId,
  workspaceRoot,
  instanceId,
}: {
  readonly environmentId: EnvironmentId;
  readonly workspaceRoot: string;
  readonly instanceId: ProviderInstanceId;
}) {
  useProviderWorkspaceSnapshotRefresh({ environmentId, gitCwd: workspaceRoot, instanceId });
  return null;
}

function ForgeRouteView() {
  const gt = useGT();
  const { project: projectKey } = Route.useSearch();
  const navigate = Route.useNavigate();
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const [editingProject, setEditingProject] = useState<string | null>(null);
  const [rememberedProject, rememberProject] = useLocalStorage(
    LAST_USED_PROJECT_STORAGE_KEY,
    null,
    lastUsedProjectKeySchema,
  );
  const { environments } = useEnvironments();
  const choices = sortScopedProjectsForSidebar(
    projects.filter((project) => project.archivedAt == null),
    threads,
    "updated_at",
  ).map((project) => ({
    key: scopedProjectKey(scopeProjectRef(project.environmentId, project.id)),
    project,
  }));
  const selected =
    choices.find((choice) => choice.key === projectKey) ??
    choices.find((choice) => choice.key === rememberedProject) ??
    choices[0];
  const project = selected?.project;
  const environment = environments.find((entry) => entry.environmentId === project?.environmentId);
  const providerCatalog = useEnvironmentProviders();
  const providers = resolveProvidersForCwd(
    (project && providerCatalog.get(project.environmentId)) ?? [],
    project?.workspaceRoot,
  );
  const availableProviders = providers.filter(
    (provider) =>
      isForgeProviderReady(provider) &&
      project !== undefined &&
      environment?.serverConfig != null &&
      resolveProjectProviderInstanceEnabled(
        environment.serverConfig.settings,
        project.id,
        provider.instanceId,
      ),
  );
  const query = useEnvironmentQuery(
    project && environment
      ? forgeTeam.readProject({
          environmentId: project.environmentId,
          input: { projectId: project.id },
        })
      : null,
  );
  const canEdit = useAtomValue(
    project ? forgeTeam.upsertMember.permissionAtom(project.environmentId) : noTeamPermission,
  );
  const upsert = useAtomCommand(forgeTeam.upsertMember, { reportFailure: false });
  const archive = useAtomCommand(forgeTeam.archiveMember, { reportFailure: false });
  const confirmed = useAtomValue(
    project ? forgeTeam.confirmedMembersAtom(project.environmentId, project.id) : noTeamMembers,
  );
  const connected = environment?.connection.phase === "connected";
  const members = mergeForgeMembers(query.data?.members ?? [], confirmed);
  const workspaceInstances = new Set(
    members
      .filter((member) => member.archivedAt === null)
      .map((member) => member.modelSelection.instanceId)
      .filter((instanceId) =>
        availableProviders.some((provider) => provider.instanceId === instanceId),
      ),
  );
  const sceneMembers = members.map<ForgeSceneMember>((member) => {
    const { instanceId, model } = member.modelSelection;
    const provider = providers.find((entry) => entry.instanceId === instanceId);
    const available = availableProviders.find((entry) => entry.instanceId === instanceId);
    const modelEntry = provider?.models.find((entry) => entry.slug === model);
    const configured = available !== undefined && modelEntry !== undefined;
    return {
      id: member.id,
      name: member.name,
      roleLabel: member.roleLabel,
      instructions: member.instructions,
      spriteId: member.spriteId,
      providerLabel:
        provider?.displayName ??
        (provider ? formatProviderDriverKindLabel(provider.driver) : instanceId),
      modelLabel: modelEntry?.name ?? model,
      status: configured ? "idle" : "misconfigured",
      archivedAt: member.archivedAt,
      sessions: [],
      activeSessionCount: 0,
      ...(configured ? {} : { configError: gt("The selected provider or model is unavailable.") }),
    };
  });
  const area = workspaceAreaProps("home", 1, gt("The Forge"));

  function openProviderSettings(instanceId?: ProviderInstanceId) {
    if (!project) return;
    setEditingProject(null);
    void navigate({
      to: "/settings/providers",
      search: { environmentId: project.environmentId, ...(instanceId ? { instanceId } : {}) },
    });
  }

  return (
    <SidebarInset {...area} role="main" className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader electron className="bg-forge-surface" />
      <ForgePage
        projectName={selected?.project.title ?? null}
        projectSelectorSlot={
          selected && (
            <select
              aria-label={gt("Project")}
              className="max-w-56 rounded-md border border-forge-border bg-forge-bg px-2.5 py-1 text-xs font-medium text-forge-ink focus-visible:outline-2 focus-visible:outline-forge-ember"
              value={selected.key}
              onChange={(event) => {
                const key = event.currentTarget.value;
                setEditingProject(null);
                rememberProject(key);
                void navigate({ to: "/forge", search: { project: key } });
              }}
            >
              {choices.map(({ key, project }) => {
                const duplicate = choices.some(
                  (other) => other.key !== key && other.project.title === project.title,
                );
                const machine = environments.find(
                  (entry) => entry.environmentId === project.environmentId,
                );
                return (
                  <option key={key} value={key}>
                    {duplicate
                      ? `${project.title} · ${machine?.label ?? project.environmentId}`
                      : project.title}
                  </option>
                );
              })}
            </select>
          )
        }
        members={sceneMembers}
        handoffs={[]}
        initialReducedMotion={window.matchMedia("(prefers-reduced-motion: reduce)").matches}
        syncState={
          !bootstrapped || (connected && query.isPending)
            ? "syncing"
            : environment && !connected
              ? "disconnected"
              : "ready"
        }
        topBarExtraSlot={
          query.error && connected ? (
            <Button size="xs" variant="outline" onClick={query.refresh}>
              <T>Reload team</T>
            </Button>
          ) : null
        }
        onOpenProject={() => openCommandPalette({ open: "add-project" })}
        {...(selected && query.isSuccess
          ? { onOpenTeamConfig: () => setEditingProject(selected.key) }
          : {})}
        onFixMemberConnection={(member) => {
          openProviderSettings(
            members.find((entry) => entry.id === member.id)?.modelSelection.instanceId,
          );
        }}
        onOpenSessions={() =>
          void navigate({
            to: "/",
            search: { view: "sessions", ...(selected ? { project: selected.key } : {}) },
          })
        }
        onOpenSettings={() => void navigate({ to: "/settings/general" })}
      />
      {project && connected
        ? [...workspaceInstances].map((instanceId) => (
            <ForgeWorkspaceModelProbe
              key={instanceId}
              environmentId={project.environmentId}
              workspaceRoot={project.workspaceRoot}
              instanceId={instanceId}
            />
          ))
        : null}
      {selected && project ? (
        <ForgeTeamDialog
          key={selected.key}
          open={editingProject === selected.key}
          projectId={project.id}
          environment={{ id: project.environmentId, workspaceRoot: project.workspaceRoot }}
          members={members}
          providers={availableProviders}
          canEdit={connected && canEdit && query.isSuccess && !query.isPending}
          onOpenChange={(open) => setEditingProject(open ? selected.key : null)}
          onSave={async (input) => {
            const result = await upsert({ environmentId: project.environmentId, input });
            if (result._tag === "Failure") throw squashAtomCommandFailure(result);
            return result.value;
          }}
          onArchive={async (input) => {
            const result = await archive({ environmentId: project.environmentId, input });
            if (result._tag === "Failure") throw squashAtomCommandFailure(result);
            return result.value;
          }}
          onOpenProviders={openProviderSettings}
        />
      ) : null}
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
