// @effect-diagnostics nodeBuiltinImport:off -- test a real readline input and output pair.
import * as NodeReadline from "node:readline";
import * as NodeStream from "node:stream";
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
  createHarnessInput,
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

  it.effect("reads only input entered after the displayed question and closes on Ctrl+C", () =>
    Effect.gen(function* () {
      const source = new NodeStream.PassThrough();
      const output = new NodeStream.PassThrough();
      const editor = NodeReadline.createInterface({ input: source, output, terminal: false });
      const input = createHarnessInput(editor);
      source.write("1\n");
      output.once("data", () => {
        queueMicrotask(() => {
          source.write("2\n");
        });
      });
      expect(yield* input.ask("Approval > ")).toBe("2");
      editor.emit("SIGINT");
      yield* input.closed;
      expect(yield* input.ask("Next > ")).toBeNull();
    }),
  );

  it.effect.each(["xterm", "dumb"])(
    "clears partially typed input before approval in TERM=%s",
    (term) =>
      Effect.gen(function* () {
        vi.stubEnv("TERM", term);
        const source = new NodeStream.PassThrough();
        const output = new NodeStream.PassThrough();
        const editor = NodeReadline.createInterface({ input: source, output, terminal: true });
        try {
          const input = createHarnessInput(editor);
          editor.write("1");
          editor.write(null, { name: "home" });
          if (term === "xterm") expect(editor.cursor).toBe(0);
          expect(editor.line).toBe("1");
          output.once("data", () => {
            queueMicrotask(() => editor.write(null, { name: "return" }));
          });
          expect(yield* input.ask("Approval > ")).toBe("");
        } finally {
          editor.close();
          vi.unstubAllEnvs();
        }
      }),
  );

  it.effect.each([false, true])(
    "answers the exact approval when the details arrive late = %s",
    (late) =>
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
        const empty = { ...projection, turnItems: [], runtimeRequests: [] };
        const events = [
          { kind: "snapshot", snapshotSequence: 1, projection: late ? empty : projection },
          ...(late
            ? [
                {
                  kind: "event",
                  sequence: 2,
                  event: {
                    type: "runtime-request.updated",
                    payload: projection.runtimeRequests[0],
                  },
                },
                {
                  kind: "event",
                  sequence: 3,
                  event: { type: "turn-item.updated", payload: projection.turnItems[0] },
                },
              ]
            : []),
          {
            kind: "event",
            sequence: 4,
            event: {
              type: "run.updated",
              payload: { id: runId, status: "completed" },
            },
          },
        ] as unknown as ReadonlyArray<OrchestrationV2ThreadStreamItem>;
        const details = vi.fn(() => Effect.succeed(projection));
        if (late) details.mockReturnValueOnce(Effect.succeed({ ...projection, turnItems: [] }));
        const rpc = {
          [ORCHESTRATION_V2_WS_METHODS.subscribeThread]: () => Stream.fromIterable(events),
          [ORCHESTRATION_V2_WS_METHODS.getThreadProjection]: details,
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
