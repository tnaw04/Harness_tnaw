import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { WS_METHODS } from "@t3tools/contracts";
import * as NetService from "@t3tools/shared/Net";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { Command } from "effect/cli";
import { vi } from "vite-plus/test";

import { harnessCli } from "./harness.ts";
import * as HarnessRpc from "./harnessRpc.ts";
import * as HarnessServer from "./harnessServer.ts";
import * as ThreadCli from "./thread.ts";

it.effect("refreshes an empty provider catalog before dispatching the first prompt", () =>
  Effect.gen(function* () {
    let catalogReady = false;
    const launch = vi.fn();
    const tools: ThreadCli.ThreadTools = {
      call: (name, input, schema) =>
        Effect.suspend(() => {
          let payload: unknown;
          if (name === "t3_project_list") {
            payload = {
              projects: [{ id: "project", title: "Demo", workspaceRoot: "/demo" }],
              nextCursor: null,
            };
          } else if (name === "orchestrator_capabilities") {
            payload = {
              providers: catalogReady
                ? [
                    {
                      providerInstanceId: "codex",
                      driverKind: "codex",
                      models: [{ id: "test-model" }],
                    },
                  ]
                : [],
            };
          } else if (name === "t3_thread_launch") {
            launch(input);
            payload = { threadId: "thread", projectId: "project", runId: null };
          }
          return Schema.decodeEffect(schema)(payload).pipe(
            Effect.mapError(
              () =>
                new ThreadCli.ThreadToolFailedError({
                  tool: name,
                  detail: "Unexpected fixture request.",
                }),
            ),
          );
        }),
    };
    const rpc = {
      [WS_METHODS.serverRefreshProviders]: () =>
        Effect.sync(() => {
          catalogReady = true;
          return { providers: [] };
        }),
    } as unknown as HarnessRpc.HarnessRpc;
    const server = vi
      .spyOn(HarnessServer, "ensureHarnessServer")
      .mockImplementation((flags) => Effect.succeed(flags));
    const thread = vi
      .spyOn(ThreadCli, "withThreadTools")
      .mockImplementation(
        <A, E, R>(
          _flags: Parameters<typeof ThreadCli.withThreadTools>[0],
          use: (value: ThreadCli.ThreadTools) => Effect.Effect<A, E, R>,
        ) => use(tools),
      );
    const socket = vi
      .spyOn(HarnessRpc, "withHarnessRpc")
      .mockImplementation(
        <A, E, R>(
          _flags: Parameters<typeof HarnessRpc.withHarnessRpc>[0],
          use: (value: HarnessRpc.HarnessRpc) => Effect.Effect<A, E, R>,
        ) => use(rpc),
      );
    try {
      yield* Command.runWith(harnessCli, { version: "0.0.0" })([
        "--project",
        "project",
        "--provider",
        "codex",
        "-p",
        "hello",
        "--json",
      ]);
      expect(launch).toHaveBeenCalledOnce();
      expect(launch).toHaveBeenCalledWith(
        expect.objectContaining({
          modelSelection: { instanceId: "codex", model: "test-model" },
        }),
      );
    } finally {
      socket.mockRestore();
      thread.mockRestore();
      server.mockRestore();
    }
  }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, NetService.layer))),
);
