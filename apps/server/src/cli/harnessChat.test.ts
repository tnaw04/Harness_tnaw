import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { it } from "@effect/vitest";
import {
  ORCHESTRATION_V2_WS_METHODS,
  RunId,
  RuntimeRequestId,
  ThreadId,
  type OrchestrationV2Command,
  type OrchestrationV2ThreadStreamItem,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { describe, expect, vi } from "vite-plus/test";

import {
  assistantOutputDelta,
  pickApprovalDecision,
  pickQuestionAnswer,
  watchHarnessRun,
} from "./harnessChat.ts";
import type { HarnessRpc } from "./harnessRpc.ts";

describe("Harness chat", () => {
  it("prints only the new suffix without repeating completed or stale messages", () => {
    expect(assistantOutputDelta("", "Xin")).toBe("Xin");
    expect(assistantOutputDelta("Xin", "Xin chào")).toBe(" chào");
    expect(assistantOutputDelta("Xin chào", "Xin")).toBe("");
    expect(assistantOutputDelta("Xin chào", "Xin chào")).toBe("");
  });

  it("requires a numbered choice before sending a permission decision", () => {
    const options = [{ decision: "accept" }, { decision: "decline" }] as const;
    expect(pickApprovalDecision("", options)).toBeUndefined();
    expect(pickApprovalDecision("yes", options)).toBeUndefined();
    expect(pickApprovalDecision("3", options)).toBeUndefined();
    expect(pickApprovalDecision("2", options)).toBe("decline");
  });

  it("selects the provider option value and supports multiple answers", () => {
    const question = {
      id: "q",
      header: "Question",
      question: "Select",
      options: [
        { label: "A", value: "a", description: "First" },
        { label: "B", description: "Second" },
      ],
      multiSelect: true,
      allowCustomAnswer: false,
    };
    expect(pickQuestionAnswer("1, 2, 1", question)).toEqual(["a", "B"]);
    expect(pickQuestionAnswer("unexpected", question)).toBeUndefined();
    expect(
      pickQuestionAnswer("custom", { ...question, multiSelect: false, allowCustomAnswer: true }),
    ).toBe("custom");
  });

  it.effect("answers the exact pending approval discovered on an already-running thread", () =>
    Effect.gen(function* () {
      const threadId = ThreadId.make("thread");
      const runId = RunId.make("run");
      const requestId = RuntimeRequestId.make("approval");
      const dispatch = vi.fn((_input: OrchestrationV2Command) => Effect.succeed({ sequence: 3 }));
      const projection = {
        messages: [],
        runs: [{ id: runId, status: "running" }],
        runtimeRequests: [
          { id: requestId, status: "pending", responseCapability: { type: "live" } },
        ],
        turnItems: [
          {
            type: "approval_request",
            requestId,
            requestKind: "command",
            prompt: "git status",
            options: [
              { decision: "accept", label: "Allow once" },
              { decision: "decline", label: "Deny" },
            ],
          },
        ],
      };
      const events = [
        { kind: "snapshot", snapshotSequence: 1, projection },
        {
          kind: "event",
          sequence: 2,
          event: {
            type: "run.updated",
            payload: { id: runId, status: "completed" },
          },
        },
      ] as unknown as ReadonlyArray<OrchestrationV2ThreadStreamItem>;
      const rpc = {
        [ORCHESTRATION_V2_WS_METHODS.subscribeThread]: () => Stream.fromIterable(events),
        [ORCHESTRATION_V2_WS_METHODS.getThreadProjection]: () => Effect.succeed(projection),
        [ORCHESTRATION_V2_WS_METHODS.dispatchCommand]: dispatch,
      } as unknown as HarnessRpc;

      yield* watchHarnessRun(rpc, {
        threadId,
        runId,
        ask: () => Effect.succeed("2"),
        language: "en",
      }).pipe(Effect.provide(NodeCrypto.layer));

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          type: "runtime-request.respond",
          threadId,
          requestId,
          decision: "decline",
        }),
      );
    }),
  );
});
