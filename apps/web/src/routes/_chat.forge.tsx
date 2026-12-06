import { useAtomValue } from "@effect/atom-react";
import {
  scopedProjectKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { resolveProvidersForCwd } from "@t3tools/client-runtime/providerSkills";
import { createForgeTeamAtoms, mergeForgeMembers } from "@t3tools/client-runtime/state/projects";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  ForgeAssignmentId,
  ThreadId,
  isForgeProviderReady,
  resolveProjectProviderInstanceEnabled,
  type EnvironmentId,
  type ForgeMember,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { AsyncResult, Atom } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";

import { openCommandPalette } from "../commandPaletteBus";
import { sortScopedProjectsForSidebar } from "../components/Sidebar.logic";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { useProviderWorkspaceSnapshotRefresh } from "../components/chat/useProviderWorkspaceSnapshotRefresh";
import {
  ForgeAssignDialog,
  type ForgeAssignRecipient,
} from "../components/forge/ForgeAssignDialog";
import { ForgePage } from "../components/forge/ForgePage";
import { ForgeTeamDialog } from "../components/forge/ForgeTeamDialog";
import { ForgeWorkflowPanel } from "../components/forge/ForgeWorkflowPanel";
import { useSanctuaryCopy } from "../components/forge/sanctuaryThemeCopy";
import {
  isForgeSessionActive,
  resolveAggregatedMemberStatus,
  type ForgeMemberSessionItem,
  type ForgeSceneMember,
} from "../components/forge/forgeSceneState";
import {
  toForgeAssignmentSession,
  toForgeHandoffSession,
} from "../components/forge/forgeAssignmentView";
import { Button } from "../components/ui/button";
import { SidebarInset } from "../components/ui/sidebar";
import { toastManager } from "../components/ui/toast";
import { connectionAtomRuntime } from "../connection/runtime";
import { isElectron } from "../env";
import {
  LAST_USED_PROJECT_STORAGE_KEY,
  lastUsedProjectKeySchema,
} from "../hooks/useHandleNewThread";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { LIVE_REFRESH_MIN_INTERVAL_MS, useLiveRefresh } from "../hooks/useLiveRefresh";
import { useSanctuaryTheme } from "../hooks/useSanctuaryTheme";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { formatProviderDriverKindLabel } from "../providerModels";
import { useRightPanelStore } from "../rightPanelStore";
import {
  useAllEnvironmentShellsBootstrapped,
  useProjects,
  useThreadShells,
} from "../state/entities";
import { useEnvironments, useEnvironmentProviders } from "../state/environments";
import { useEnvironmentQuery } from "../state/query";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { buildThreadRouteParams } from "../threadRoutes";

const forgeTeam = createForgeTeamAtoms(connectionAtomRuntime);
const noTeamPermission = Atom.make(false).pipe(Atom.withLabel("forge:no-project-permission"));
const noTeamMembers = Atom.make<readonly ForgeMember[]>([]).pipe(
  Atom.withLabel("forge:no-project-members"),
);
const noActivity = Atom.make(AsyncResult.initial()).pipe(
  Atom.withLabel("forge:no-project-activity"),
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
  const [sanctuaryTheme] = useSanctuaryTheme();
  const sanctuaryCopy = useSanctuaryCopy(sanctuaryTheme);
  const { project: projectKey } = Route.useSearch();
  const navigate = Route.useNavigate();
  const projects = useProjects();
  const threads = useThreadShells();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const [editingProject, setEditingProject] = useState<string | null>(null);
  const [workflowProject, setWorkflowProject] = useState<string | null>(null);
  const draftOrder = useRef(0);
  const [taskDraft, setTaskDraft] = useState<{
    projectKey: string;
    memberId: string;
    order: number;
    previous?: ForgeMemberSessionItem;
  } | null>(null);
  const [lastAccepted, setLastAccepted] = useState<{
    projectKey: string;
    assignmentId: ForgeAssignmentId;
    order: number;
  } | null>(null);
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
  const activity = useAtomValue(
    project && environment
      ? forgeTeam.watchProject({
          environmentId: project.environmentId,
          input: { projectId: project.id },
        })
      : noActivity,
  );
  const acceptedAssignment =
    lastAccepted !== null && lastAccepted.projectKey === selected?.key
      ? query.data?.assignments.find(
          (assignment) => assignment.assignmentId === lastAccepted.assignmentId,
        )
      : undefined;
  const handoffs =
    activity._tag === "Success"
      ? activity.value
      : (query.data?.handoffs ?? []).map((handoff) => ({ ...handoff, sequence: 0, live: false }));
  const canEdit = useAtomValue(
    project ? forgeTeam.upsertMember.permissionAtom(project.environmentId) : noTeamPermission,
  );
  const canAssign = useAtomValue(
    project ? forgeTeam.assign.permissionAtom(project.environmentId) : noTeamPermission,
  );
  const canEditWorkflow = useAtomValue(
    project ? forgeTeam.saveWorkflow.permissionAtom(project.environmentId) : noTeamPermission,
  );
  const upsert = useAtomCommand(forgeTeam.upsertMember, { reportFailure: false });
  const archive = useAtomCommand(forgeTeam.archiveMember, { reportFailure: false });
  const assign = useAtomCommand(forgeTeam.assign, { reportFailure: false });
  const saveWorkflow = useAtomCommand(forgeTeam.saveWorkflow, { reportFailure: false });
  const previewWorkflow = useAtomCommand(forgeTeam.previewWorkflow, { reportFailure: false });
  const startWorkflow = useAtomCommand(forgeTeam.startWorkflow, { reportFailure: false });
  const advanceWorkflow = useAtomCommand(forgeTeam.advanceWorkflow, { reportFailure: false });
  const interruptTurn = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const confirmed = useAtomValue(
    project ? forgeTeam.confirmedMembersAtom(project.environmentId, project.id) : noTeamMembers,
  );
  const connected = environment?.connection.phase === "connected";
  // The normal query stops polling at a settled or approval-gated run. A different
  // client can start or approve work on this project even while its Forge is idle.
  useLiveRefresh(query.isPending ? null : query.refresh, {
    enabled: connected && selected !== undefined,
    key: `forge:${selected?.key ?? ""}`,
    intervalMs: LIVE_REFRESH_MIN_INTERVAL_MS,
    refreshWhileIdle: true,
  });
  const members = mergeForgeMembers(query.data?.members ?? [], confirmed);
  const threadsById = new Map(
    threads
      .filter(
        (thread) =>
          thread.environmentId === project?.environmentId && thread.projectId === project.id,
      )
      .map((thread) => [thread.id, thread]),
  );
  const sessionsByMember = new Map<string, ForgeMemberSessionItem[]>();
  const addSession = (memberId: string, session: ForgeMemberSessionItem) => {
    const sessions = sessionsByMember.get(memberId);
    if (sessions) sessions.push(session);
    else sessionsByMember.set(memberId, [session]);
  };
  const launchFailure = gt("Could not start the assigned session.");
  for (const assignment of query.data?.assignments ?? []) {
    const session = toForgeAssignmentSession(
      assignment,
      threadsById.get(assignment.threadId),
      launchFailure,
    );
    addSession(assignment.member.id, session);
  }
  for (const handoff of handoffs) {
    if (handoff.targetMemberId !== null) {
      addSession(
        handoff.targetMemberId,
        toForgeHandoffSession(handoff, threadsById.get(handoff.targetThreadId)),
      );
    }
  }
  const workspaceInstances = new Set(
    members
      .filter((member) => member.archivedAt === null)
      .map((member) => member.modelSelection.instanceId)
      .filter((instanceId) =>
        availableProviders.some((provider) => provider.instanceId === instanceId),
      ),
  );
  const sceneMembers: ForgeSceneMember[] = [];
  const recipients: ForgeAssignRecipient[] = [];
  for (const member of members) {
    const { instanceId, model } = member.modelSelection;
    const provider = providers.find((entry) => entry.instanceId === instanceId);
    const available = availableProviders.find((entry) => entry.instanceId === instanceId);
    const modelEntry = provider?.models.find((entry) => entry.slug === model);
    const configured = available !== undefined && modelEntry !== undefined;
    const sessions =
      sessionsByMember
        .get(member.id)
        ?.sort(
          (left, right) =>
            right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id),
        ) ?? [];
    const configError = configured ? null : gt("The selected provider or model is unavailable.");
    const providerLabel =
      provider?.displayName ??
      (provider ? formatProviderDriverKindLabel(provider.driver) : instanceId);
    const modelLabel = modelEntry?.name ?? model;
    if (member.archivedAt === null && configured) {
      recipients.push({ member, providerLabel, modelLabel });
    }
    sceneMembers.push({
      id: member.id,
      name: member.name,
      roleLabel: member.roleLabel,
      instructions: member.instructions,
      spriteId: member.spriteId,
      providerLabel,
      modelLabel,
      status: resolveAggregatedMemberStatus(sessions, configError),
      archivedAt: member.archivedAt,
      sessions,
      activeSessionCount: sessions.filter((session) => isForgeSessionActive(session.status)).length,
      configError,
    });
  }
  const area = workspaceAreaProps("home", 1, sanctuaryCopy.roomTitle);

  function openProviderSettings(instanceId?: ProviderInstanceId) {
    if (!project) return;
    setEditingProject(null);
    void navigate({
      to: "/settings/providers",
      search: { environmentId: project.environmentId, ...(instanceId ? { instanceId } : {}) },
    });
  }

  function openTaskDraft(member: ForgeSceneMember, previous?: ForgeMemberSessionItem) {
    if (!selected) return;
    setTaskDraft({
      projectKey: selected.key,
      memberId: member.id,
      order: ++draftOrder.current,
      ...(previous === undefined ? {} : { previous }),
    });
  }

  function openForgeThread(threadId: string, mode?: "chat" | "diff" | "approval") {
    if (!project) return;
    const ref = scopeThreadRef(project.environmentId, ThreadId.make(threadId));
    if (mode === "diff") useRightPanelStore.getState().open(ref, "diff");
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  }

  return (
    <SidebarInset {...area} role="main" className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader
        electron
        data-forge-theme=""
        data-sanctuary-theme={sanctuaryTheme}
        className="bg-forge-surface"
      />
      <ForgePage
        projectName={selected?.project.title ?? null}
        projectScopeKey={selected?.key ?? "default"}
        projectSelectorSlot={
          selected && (
            <select
              aria-label={gt("Project")}
              className="max-w-56 rounded-md border border-forge-border bg-forge-bg px-2.5 py-1 text-xs font-medium text-forge-ink focus-visible:outline-2 focus-visible:outline-forge-ember"
              value={selected.key}
              onChange={(event) => {
                const key = event.currentTarget.value;
                setEditingProject(null);
                setWorkflowProject(null);
                setTaskDraft(null);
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
        handoffs={handoffs}
        showWorkflowAction
        onOpenWorkflows={() => {
          setWorkflowProject(selected?.key ?? null);
          if (connected && !query.isPending) query.refresh();
        }}
        {...(acceptedAssignment
          ? {
              focusSession: {
                memberId: acceptedAssignment.member.id,
                sessionId: acceptedAssignment.assignmentId,
              },
            }
          : {})}
        initialReducedMotion={window.matchMedia("(prefers-reduced-motion: reduce)").matches}
        syncState={
          !bootstrapped || (connected && query.isPending)
            ? "syncing"
            : environment && !connected
              ? "disconnected"
              : "ready"
        }
        canPruneDismissedErrors={query.isSuccess}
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
        {...(canAssign
          ? {
              onAssignMember: (member: ForgeSceneMember) => openTaskDraft(member),
              ...(recipients.length > 0 ? { onRetrySession: openTaskDraft } : {}),
              onStopSession: (_member: ForgeSceneMember, session: ForgeMemberSessionItem) => {
                if (!project) return;
                void interruptTurn({
                  environmentId: project.environmentId,
                  input: { threadId: ThreadId.make(session.threadId) },
                }).then((result) => {
                  if (result._tag === "Failure") {
                    toastManager.add({ type: "error", title: gt("Could not stop the session.") });
                  }
                });
              },
            }
          : {})}
        onOpenThread={openForgeThread}
        onOpenSessions={() =>
          void navigate({
            to: "/",
            search: { view: "sessions", ...(selected ? { project: selected.key } : {}) },
          })
        }
        onOpenSettings={() => void navigate({ to: "/settings/general" })}
      />
      {selected && project && taskDraft?.projectKey === selected.key ? (
        <ForgeAssignDialog
          key={taskDraft.order}
          recipients={
            taskDraft.previous
              ? recipients
              : recipients.filter(({ member }) => member.id === taskDraft.memberId)
          }
          initialMemberId={taskDraft.memberId}
          workspaceRoot={project.workspaceRoot}
          assignments={query.data?.assignments ?? []}
          onReconcile={query.refresh}
          enabled={connected && canAssign && query.isSuccess}
          {...(taskDraft.previous
            ? {
                initialBrief: taskDraft.previous.goal,
                retryOf: ForgeAssignmentId.make(taskDraft.previous.id),
              }
            : {})}
          onClose={() => setTaskDraft((current) => (current === taskDraft ? null : current))}
          onAssign={async (input) => {
            const result = await assign(
              { environmentId: project.environmentId, input },
              { signal: AbortSignal.timeout(15_000) },
            );
            if (result._tag === "Failure") {
              query.refresh();
              throw squashAtomCommandFailure(result);
            }
            return result.value;
          }}
          onAccepted={(receipt) => {
            setTaskDraft((current) => (current === taskDraft ? null : current));
            setLastAccepted((current) =>
              current !== null && current.order > taskDraft.order
                ? current
                : {
                    projectKey: taskDraft.projectKey,
                    assignmentId: receipt.assignmentId,
                    order: taskDraft.order,
                  },
            );
            toastManager.add({ type: "success", title: gt("Task added to the queue.") });
            query.refresh();
          }}
        />
      ) : null}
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
      {selected && project && workflowProject === selected.key ? (
        <ForgeWorkflowPanel
          key={`workflows:${selected.key}`}
          open
          projectId={project.id}
          workflows={query.data?.workflows ?? []}
          runs={query.data?.workflowRuns ?? []}
          availableMembers={members.filter((member) => member.archivedAt === null)}
          canEdit={connected && canEditWorkflow && query.isSuccess}
          onOpenChange={(open) => setWorkflowProject(open ? selected.key : null)}
          onSave={async (input) => {
            const result = await saveWorkflow({ environmentId: project.environmentId, input });
            if (result._tag === "Failure") throw squashAtomCommandFailure(result);
            return result.value;
          }}
          onPreview={async (input) => {
            const result = await previewWorkflow({ environmentId: project.environmentId, input });
            if (result._tag === "Failure") throw squashAtomCommandFailure(result);
            return result.value;
          }}
          onStart={async (input) => {
            const result = await startWorkflow(
              { environmentId: project.environmentId, input },
              { signal: AbortSignal.timeout(15_000) },
            );
            if (result._tag === "Failure") throw squashAtomCommandFailure(result);
            return result.value;
          }}
          onAdvance={async (input) => {
            const result = await advanceWorkflow(
              { environmentId: project.environmentId, input },
              { signal: AbortSignal.timeout(15_000) },
            );
            if (result._tag === "Failure") throw squashAtomCommandFailure(result);
            return result.value;
          }}
          onOpenThread={openForgeThread}
          canOpenThread={(threadId) => threadsById.has(threadId)}
        />
      ) : null}
      {selected && project ? (
        <ForgeTeamDialog
          key={`team:${selected.key}`}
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
