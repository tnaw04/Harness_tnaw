import * as NodeSocket from "@effect/platform-node/NodeSocket";
import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION_TEXT,
  WsRpcGroup,
} from "@t3tools/contracts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as References from "effect/References";
import { GlobalFlag } from "effect/cli";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as ServerConfig from "../config.ts";
import { readLiveServerRuntimeState } from "../serverRuntimeState.ts";
import { resolveCliAuthConfig } from "./config.ts";
import { ThreadServerNotRunningError } from "./thread.ts";

const makeRpc = RpcClient.make(WsRpcGroup, { disableTracing: true });
export type HarnessRpc = Effect.Success<typeof makeRpc>;

export const withHarnessRpc = Effect.fn("cli.harness.rpc")(function* <A, E, R>(
  flags: { readonly baseDir: Option.Option<string>; readonly json: boolean },
  run: (rpc: HarnessRpc) => Effect.Effect<A, E, R>,
) {
  const logLevel = yield* GlobalFlag.LogLevel;
  const config = yield* resolveCliAuthConfig(flags, logLevel, { quietLogs: flags.json });
  return yield* Effect.gen(function* () {
    const running = yield* readLiveServerRuntimeState(config.serverRuntimeStatePath);
    if (Option.isNone(running)) {
      return yield* new ThreadServerNotRunningError({ baseDir: config.baseDir });
    }

    const auth = yield* EnvironmentAuth.EnvironmentAuth;
    const session = yield* Effect.acquireRelease(
      auth.issueSession({
        scopes: [AuthOrchestrationReadScope, AuthOrchestrationOperateScope],
        subject: "cli",
        label: "Harness CLI",
        ttl: Duration.hours(8),
      }),
      ({ sessionId }) => auth.revokeSession(sessionId).pipe(Effect.ignore),
    );
    const url = new URL("/ws", running.value.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set(ORCHESTRATION_PROTOCOL_QUERY_PARAM, ORCHESTRATION_PROTOCOL_VERSION_TEXT);
    const protocol = RpcClient.layerProtocolSocket({
      retryTransientErrors: false,
      pingTimeout: "20 seconds",
    }).pipe(
      Layer.provide(
        NodeSocket.layerWebSocket(url.href, {
          openTimeout: "5 seconds",
          headers: { authorization: `Bearer ${session.token}` },
        }),
      ),
      Layer.provide(RpcSerialization.layerJson),
    );
    return yield* makeRpc.pipe(Effect.flatMap(run), Effect.provide(protocol));
  }).pipe(
    Effect.scoped,
    Effect.provideService(References.MinimumLogLevel, flags.json ? "Error" : config.logLevel),
    Effect.provide(EnvironmentAuth.layerRuntime.pipe(Layer.provide(ServerConfig.layer(config)))),
  );
});
