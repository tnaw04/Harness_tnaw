import {
  WS_METHODS,
  type ForgeMember,
  type EnvironmentId,
  type ProjectId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { scopedProjectKey, scopeProjectRef } from "../environment/scoped.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "../state/runtime.ts";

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
      project.assignments.every((assignment) => assignment.launchStatus !== "queued"),
  });
  const assign = createEnvironmentRpcCommand(runtime, {
    label: "forge:assign",
    tag: WS_METHODS.forgeAssign,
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
  return { readProject, confirmedMembersAtom, upsertMember, archiveMember, assign };
}
