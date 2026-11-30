import {
  ForgeTeamError,
  WS_METHODS,
  type ForgeHandoff,
  type ForgeHandoffUpdate,
  type ForgeMember,
  type EnvironmentId,
  type ProjectId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { scopedProjectKey, scopeProjectRef } from "../environment/scoped.ts";
import { subscribeDynamic } from "../rpc/client.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
  createEnvironmentSubscriptionAtomFamily,
} from "../state/runtime.ts";

interface ForgeActivityItem extends ForgeHandoff {
  readonly live: boolean;
  readonly sequence: number;
}

interface ForgeActivityState {
  readonly cursor: number;
  readonly handoffs: readonly ForgeActivityItem[];
}

const isForgeTeamError = Schema.is(ForgeTeamError);
const forgeActivityRetry = Schedule.spaced("1 second").pipe(
  Schedule.while(({ input }) => isForgeTeamError(input) && input.code === "persistence"),
);

export function applyForgeHandoffUpdate(
  prior: ForgeActivityState,
  update: ForgeHandoffUpdate,
): ForgeActivityState {
  if (update.type === "reset") {
    return {
      cursor: update.sequence,
      handoffs: update.handoffs.map((handoff) => ({ ...handoff, live: false, sequence: 0 })),
    };
  }
  if (update.sequence <= prior.cursor) return prior;
  const last = prior.handoffs.find((item) => item.id === update.handoff.id);
  const handoff = {
    ...update.handoff,
    live: last?.live ?? update.live,
    sequence: last?.sequence ?? update.sequence,
  };
  let settledCount = 0;
  return {
    cursor: update.sequence,
    handoffs: [...prior.handoffs.filter((item) => item.id !== handoff.id), handoff]
      .sort(
        (left, right) =>
          right.createdAt.localeCompare(left.createdAt) ||
          right.sequence - left.sequence ||
          left.id.localeCompare(right.id),
      )
      .filter((item) => {
        if (item.status === "active") return true;
        settledCount += 1;
        return settledCount <= 100;
      }),
  };
}

export function mergeForgeMembers(
  fetched: readonly ForgeMember[],
  confirmed: readonly ForgeMember[],
): readonly ForgeMember[] {
  if (confirmed.length === 0) return fetched;
  const rows = new Map(fetched.map((member) => [member.id, member]));
  for (const member of confirmed) {
    const current = rows.get(member.id);
    if (!current || current.revision < member.revision) rows.set(member.id, member);
  }
  return [...rows.values()];
}

export function createForgeTeamAtoms<R, E>(runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>) {
  const confirmedMembers = Atom.family((key: string) =>
    Atom.make<readonly ForgeMember[]>([]).pipe(
      Atom.setIdleTTL(60_000),
      Atom.withLabel(`forge:confirmed-members:${key}`),
    ),
  );
  const confirmedMembersAtom = (environmentId: EnvironmentId, projectId: ProjectId) =>
    confirmedMembers(scopedProjectKey(scopeProjectRef(environmentId, projectId)));
  const readProject = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:forge:read-project",
    tag: WS_METHODS.forgeReadProject,
    staleTimeMs: 5_000,
    idleTtlMs: 60_000,
    refreshIntervalMs: 1_500,
    isFinal: (project) =>
      project.assignments.every((assignment) => assignment.launchStatus !== "queued") &&
      project.workflowRuns.every((run) => run.status !== "running"),
  });
  const watchProject = createEnvironmentSubscriptionAtomFamily(runtime, {
    label: "forge:watch-project",
    idleTtlMs: 0,
    subscribe: ({ projectId }: { readonly projectId: ProjectId }) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const view = yield* Ref.make<ForgeActivityState>({ cursor: 0, handoffs: [] });
          return subscribeDynamic(WS_METHODS.forgeWatchProject, () =>
            Ref.get(view).pipe(Effect.map(({ cursor }) => ({ projectId, afterSequence: cursor }))),
          ).pipe(
            Stream.retry(forgeActivityRetry),
            Stream.mapEffect((update) =>
              Ref.updateAndGet(view, (prior) => applyForgeHandoffUpdate(prior, update)),
            ),
            Stream.map((state) => state.handoffs),
          );
        }),
      ),
  });
  const assign = createEnvironmentRpcCommand(runtime, {
    label: "forge:assign",
    tag: WS_METHODS.forgeAssign,
  });
  const saveWorkflow = createEnvironmentRpcCommand(runtime, {
    label: "forge:save-workflow",
    tag: WS_METHODS.forgeSaveWorkflow,
    onSettled: ({ environmentId, input }, registry) =>
      Effect.sync(() =>
        registry.refresh(readProject({ environmentId, input: { projectId: input.projectId } })),
      ),
  });
  const previewWorkflow = createEnvironmentRpcCommand(runtime, {
    label: "forge:preview-workflow",
    tag: WS_METHODS.forgePreviewWorkflow,
  });
  const startWorkflow = createEnvironmentRpcCommand(runtime, {
    label: "forge:start-workflow",
    tag: WS_METHODS.forgeStartWorkflow,
    onSettled: ({ environmentId, input }, registry) =>
      Effect.sync(() =>
        registry.refresh(readProject({ environmentId, input: { projectId: input.projectId } })),
      ),
  });
  const advanceWorkflow = createEnvironmentRpcCommand(runtime, {
    label: "forge:advance-workflow",
    tag: WS_METHODS.forgeAdvanceWorkflow,
    onSettled: ({ environmentId, input }, registry) =>
      Effect.sync(() =>
        registry.refresh(readProject({ environmentId, input: { projectId: input.projectId } })),
      ),
  });
  const upsertMember = createEnvironmentRpcCommand(runtime, {
    label: "forge:upsert-member",
    tag: WS_METHODS.forgeUpsertMember,
    onSuccess: ({ environmentId, input }, registry, saved) =>
      Effect.sync(() => {
        const atom = confirmedMembersAtom(environmentId, input.projectId);
        registry.set(atom, mergeForgeMembers(registry.get(atom), [saved]));
      }),
    onSettled: ({ environmentId, input }, registry) =>
      Effect.sync(() =>
        registry.refresh(readProject({ environmentId, input: { projectId: input.projectId } })),
      ),
  });
  const archiveMember = createEnvironmentRpcCommand(runtime, {
    label: "forge:archive-member",
    tag: WS_METHODS.forgeArchiveMember,
    onSuccess: ({ environmentId, input }, registry, saved) =>
      Effect.sync(() => {
        const atom = confirmedMembersAtom(environmentId, input.projectId);
        registry.set(atom, mergeForgeMembers(registry.get(atom), [saved]));
      }),
    onSettled: ({ environmentId, input }, registry) =>
      Effect.sync(() =>
        registry.refresh(readProject({ environmentId, input: { projectId: input.projectId } })),
      ),
  });
  return {
    readProject,
    watchProject,
    confirmedMembersAtom,
    upsertMember,
    archiveMember,
    assign,
    saveWorkflow,
    previewWorkflow,
    startWorkflow,
    advanceWorkflow,
  };
}
