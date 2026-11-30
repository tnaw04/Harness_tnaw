import {
  EnvironmentId,
  ForgeMemberId,
  ForgeTeamError,
  NodeId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  WS_METHODS,
  type ForgeHandoff,
  type ForgeMember,
  type ForgeWatchProjectInput,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import * as TestClock from "effect/testing/TestClock";

import {
  AVAILABLE_CONNECTION_STATE,
  PrimaryConnectionTarget,
  type PreparedConnection,
} from "../connection/model.ts";
import { EnvironmentRegistry } from "../connection/registry.ts";
import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import type { RpcSession } from "../rpc/session.ts";
import { applyForgeHandoffUpdate, createForgeTeamAtoms, mergeForgeMembers } from "./team.ts";

const member: ForgeMember = {
  id: ForgeMemberId.make("installer"),
  projectId: ProjectId.make("test-project"),
  name: "Installer",
  roleLabel: "Setup",
  instructions: "",
  spriteId: "iron",
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  revision: 1,
  archivedAt: null,
};

const handoff: ForgeHandoff = {
  id: NodeId.make("handoff"),
  sourceThreadId: ThreadId.make("source"),
  targetThreadId: ThreadId.make("target"),
  sourceMemberId: member.id,
  targetMemberId: ForgeMemberId.make("reviewer"),
  sourceLabel: "Installer",
  targetLabel: "Reviewer",
  goalSummary: "Check",
  status: "active",
  createdAt: "2026-11-30T10:00:00Z",
  updatedAt: "2026-11-30T10:00:00Z",
};

it("keeps acknowledged changes visible through stale or failed roster reloads", () => {
  const changed = { ...member, roleLabel: "Check", revision: 2 };
  const archived = { ...changed, revision: 3, archivedAt: "2026-11-30T10:00:00Z" };

  expect(mergeForgeMembers([], [changed])).toEqual([changed]);
  expect(mergeForgeMembers([member], [changed])).toEqual([changed]);
  expect(mergeForgeMembers([changed], [archived])).toEqual([archived]);
  expect(mergeForgeMembers([archived], [changed])).toEqual([archived]);
});

it("keeps history quiet, ignores duplicate updates, and replaces invalid cursors", () => {
  const snapshot = applyForgeHandoffUpdate(
    { cursor: 0, handoffs: [] },
    {
      type: "reset",
      sequence: 5,
      handoffs: [handoff],
    },
  );
  expect(snapshot.handoffs[0]?.live).toBe(false);
  const completed = applyForgeHandoffUpdate(snapshot, {
    type: "handoff",
    sequence: 7,
    live: true,
    handoff: { ...handoff, status: "completed" },
  });
  expect(completed.handoffs[0]).toMatchObject({ status: "completed", live: false });
  expect(
    applyForgeHandoffUpdate(completed, {
      type: "handoff",
      sequence: 6,
      live: true,
      handoff,
    }),
  ).toBe(completed);
  const started = applyForgeHandoffUpdate(completed, {
    type: "handoff",
    sequence: 8,
    live: true,
    handoff: { ...handoff, id: NodeId.make("new") },
  });
  expect(started.handoffs[0]).toMatchObject({ live: true, sequence: 8 });
  expect(
    applyForgeHandoffUpdate(started, {
      type: "reset",
      sequence: 2,
      handoffs: [handoff],
    }),
  ).toEqual({ cursor: 2, handoffs: [{ ...handoff, live: false, sequence: 0 }] });
});

it("retains older active work when handoff history is full", () => {
  const history = Array.from({ length: 100 }, (_, index): ForgeHandoff => ({
    ...handoff,
    id: NodeId.make(`settled-${index}`),
    status: "completed",
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
  }));
  const snapshot = applyForgeHandoffUpdate(
    { cursor: 0, handoffs: [] },
    { type: "reset", sequence: 100, handoffs: [handoff, ...history] },
  );
  const next = applyForgeHandoffUpdate(snapshot, {
    type: "handoff",
    sequence: 101,
    live: false,
    handoff: { ...history[0]!, id: NodeId.make("new-settled") },
  });
  expect(next.handoffs).toHaveLength(101);
  expect(next.handoffs.at(-1)).toMatchObject({ id: handoff.id, status: "active" });
  expect(next.handoffs[0]?.id).toBe("new-settled");

  const settled = applyForgeHandoffUpdate(next, {
    type: "handoff",
    sequence: 102,
    live: false,
    handoff: { ...handoff, status: "completed" },
  });
  expect(settled.handoffs).toHaveLength(100);
  expect(settled.handoffs.some(({ id }) => id === handoff.id)).toBe(false);
});

it.effect("resumes Forge activity at its cursor after a persistence failure", () =>
  Effect.gen(function* () {
    const receivedSnapshot = yield* Deferred.make<void>();
    const failFirstSubscription = yield* Deferred.make<void>();
    const failed = yield* Deferred.make<unknown>();
    const unexpectedRetry = yield* Deferred.make<void>();
    const cursors: number[] = [];
    const missingProject = new ForgeTeamError({ code: "project_not_found" });
    const session = {
      client: {
        [WS_METHODS.forgeWatchProject]: ({ afterSequence }: ForgeWatchProjectInput) => {
          cursors.push(afterSequence);
          if (cursors.length > 2) Deferred.doneUnsafe(unexpectedRetry, Exit.void);
          return afterSequence === 0
            ? Stream.concat(
                Stream.make({ type: "reset" as const, sequence: 5, handoffs: [handoff] }),
                Stream.fromEffect(
                  Deferred.await(failFirstSubscription).pipe(
                    Effect.andThen(Effect.fail(new ForgeTeamError({ code: "persistence" }))),
                  ),
                ),
              )
            : Stream.fail(missingProject);
        },
      },
    } as unknown as RpcSession;
    const environmentId = EnvironmentId.make("forge-environment");
    const supervisor = EnvironmentSupervisor.of({
      target: new PrimaryConnectionTarget({
        environmentId,
        label: "Forge",
        httpBaseUrl: "https://forge.example.test",
        wsBaseUrl: "wss://forge.example.test",
      }),
      state: yield* SubscriptionRef.make(AVAILABLE_CONNECTION_STATE),
      session: yield* SubscriptionRef.make(Option.some(session)),
      prepared: yield* SubscriptionRef.make(Option.none<PreparedConnection>()),
      connect: Effect.void,
      disconnect: Effect.void,
      retryNow: Effect.void,
    });
    const environmentRegistry = EnvironmentRegistry.of({
      followStream: (_id: EnvironmentId, stream: Stream.Stream<unknown>) =>
        Stream.provideService(stream, EnvironmentSupervisor, supervisor),
    } as unknown as EnvironmentRegistry["Service"]);
    const runtime = Atom.runtime(
      Layer.mergeAll(
        Layer.succeed(EnvironmentRegistry, environmentRegistry),
        Layer.succeed(Clock.Clock, yield* Clock.Clock),
      ),
    );
    const atom = createForgeTeamAtoms(runtime).watchProject({
      environmentId,
      input: { projectId: member.projectId },
    });
    const registry = AtomRegistry.make();
    const unsubscribe = registry.subscribe(atom, (result) => {
      if (AsyncResult.isSuccess(result)) Deferred.doneUnsafe(receivedSnapshot, Exit.void);
      if (AsyncResult.isFailure(result)) {
        Deferred.doneUnsafe(failed, Exit.succeed(Cause.squash(result.cause)));
      }
    });
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        unsubscribe();
        registry.dispose();
      }),
    );
    yield* Deferred.await(receivedSnapshot);
    yield* Deferred.succeed(failFirstSubscription, undefined);
    yield* TestClock.adjust("1 minute");
    const failure = yield* Effect.raceFirst(
      Deferred.await(failed),
      Deferred.await(unexpectedRetry).pipe(Effect.as(null)),
    );
    expect(failure).toBe(missingProject);
    expect(cursors).toEqual([0, 5]);
  }),
);
