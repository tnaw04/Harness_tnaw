import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  OrchestratorMcpProviderCapability,
  OrchestratorMcpThreadSendResult,
  type ThreadId,
} from "@t3tools/contracts";
import * as NetService from "@t3tools/shared/Net";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";

import packageJson from "../../package.json" with { type: "json" };
import { projectLocationFlags } from "./config.ts";
import { runHarnessChat, watchHarnessRun } from "./harnessChat.ts";
import { harnessForgeCommands } from "./harnessForge.ts";
import { cliText, reportHarnessError, type HarnessLanguage } from "./harnessLocale.ts";
import { resolveHarnessProject } from "./harnessProject.ts";
import { withHarnessRpc } from "./harnessRpc.ts";
import { ensureHarnessServer, harnessServerCommand } from "./harnessServer.ts";
import {
  decodeThreadId,
  finishRun,
  readMessageArgument,
  ThreadLaunchResult,
  ThreadUsageError,
  threadIsIdle,
  titleFromMessage,
  withThreadTools,
  type ThreadTools,
} from "./thread.ts";

const { providerInstanceId, driverKind, models } = OrchestratorMcpProviderCapability.fields;
const Capabilities = Schema.Struct({
  providers: Schema.Array(Schema.Struct({ providerInstanceId, driverKind, models })),
});

const resolveHarnessModel = Effect.fn("cli.harness.model")(function* (
  tools: ThreadTools,
  provider: string | undefined,
  model: string | undefined,
  language: HarnessLanguage,
) {
  if (provider === undefined && model === undefined) return undefined;
  const { providers } = yield* tools.call(
    "orchestrator_capabilities",
    model === undefined ? {} : { search: model },
    Capabilities,
  );
  const exact = providers.find(({ providerInstanceId }) => providerInstanceId === provider);
  // The launch service validates an explicit model against this project's workspace snapshot.
  if (exact && model !== undefined) return { instanceId: exact.providerInstanceId, model };
  const driver =
    provider === "agy" ? "antigravity" : provider === "claude" ? "claudeAgent" : provider;
  const candidates = exact
    ? [exact]
    : providers.filter((entry) => provider === undefined || entry.driverKind === driver);
  const matching = candidates.filter((entry) =>
    model === undefined ? entry.models.length > 0 : entry.models.some(({ id }) => id === model),
  );
  if (matching.length !== 1) {
    const requested = [provider, model].filter(Boolean).join(" / ");
    return yield* new ThreadUsageError({
      detail:
        matching.length > 1
          ? cliText(
              language,
              "Có nhiều kết nối phù hợp. Hãy dùng ID kết nối với --provider.",
              "More than one connection matches. Use its instance ID with --provider.",
            )
          : cliText(
              language,
              `Không tìm thấy nhà cung cấp hoặc model khả dụng cho ${requested}.`,
              `No available provider or model matches ${requested}.`,
            ),
    });
  }
  const selected = matching[0]!;
  return { instanceId: selected.providerInstanceId, model: model ?? selected.models[0]!.id };
});

const projectFlag = Flag.String("project").pipe(
  Flag.withDescription("ID hoặc đường dẫn dự án. Mặc định là thư mục hiện tại."),
  Flag.optional,
);
const providerFlag = Flag.String("provider").pipe(
  Flag.withDescription("ID kết nối provider hoặc loại CLI, ví dụ codex, claude, agy."),
  Flag.optional,
);
const modelFlag = Flag.String("model").pipe(
  Flag.withDescription("ID model trong danh sách của provider."),
  Flag.optional,
);
const resumeFlag = Flag.String("resume").pipe(
  Flag.withDescription("Tiếp tục phiên Harness theo ID."),
  Flag.optional,
);
const printFlag = Flag.String("print").pipe(
  Flag.withAlias("p"),
  Flag.withDescription("Gửi một prompt rồi thoát. Dùng - để đọc prompt từ stdin."),
  Flag.optional,
);
const jsonFlag = Flag.Boolean("json").pipe(
  Flag.withDescription("Ghi một đối tượng JSON ra stdout khi chạy với -p."),
  Flag.withDefault(false),
);
const languageFlag = Flag.Literals("lang", ["vi", "en"]).pipe(
  Flag.withDescription("Ngôn ngữ thông báo. Mặc định vi."),
  Flag.withDefault("vi"),
);
const encodeThreadReceipt = Schema.encodeSync(Schema.fromJsonString(ThreadLaunchResult));
const launchHarnessThread = Effect.fn("cli.harness.launch")(function* (
  tools: ThreadTools,
  input: {
    project: string;
    message: string;
    provider?: string | undefined;
    model?: string | undefined;
  },
  language: HarnessLanguage,
) {
  const project = yield* resolveHarnessProject(tools, input.project);
  const modelSelection = yield* resolveHarnessModel(tools, input.provider, input.model, language);
  return yield* tools.call(
    "t3_thread_launch",
    {
      projectId: project.id,
      title: titleFromMessage(input.message),
      message: input.message,
      ...(modelSelection === undefined ? {} : { modelSelection }),
    },
    ThreadLaunchResult,
  );
});

export const harnessCli = Command.make("harness", {
  ...projectLocationFlags,
  print: printFlag,
  project: projectFlag,
  provider: providerFlag,
  model: modelFlag,
  resume: resumeFlag,
  json: jsonFlag,
  lang: languageFlag,
}).pipe(
  Command.withDescription(
    "Điều khiển agent trong Harness từ terminal. Control Harness agents from the terminal.",
  ),
  Command.withHandler((flags) =>
    Effect.gen(function* () {
      if (flags.json && Option.isNone(flags.print)) {
        return yield* new ThreadUsageError({
          detail: cliText(
            flags.lang,
            "--json cần một prompt qua -p.",
            "--json requires a prompt with -p.",
          ),
        });
      }
      if (
        Option.isSome(flags.resume) &&
        (Option.isSome(flags.provider) ||
          Option.isSome(flags.model) ||
          Option.isSome(flags.project))
      ) {
        return yield* new ThreadUsageError({
          detail: cliText(
            flags.lang,
            "Phiên đã có dự án, nhà cung cấp và model. Bỏ --project, --provider và --model khi dùng --resume.",
            "A resumed thread already has a project, provider and model. Omit --project, --provider and --model with --resume.",
          ),
        });
      }
      const resume = Option.isSome(flags.resume)
        ? yield* decodeThreadId(flags.resume.value)
        : undefined;
      const sessionFlags = yield* ensureHarnessServer(flags);
      yield* withThreadTools(sessionFlags, (tools) =>
        Effect.gen(function* () {
          const send = (message: string, threadId: ThreadId | undefined) =>
            threadId === undefined
              ? launchHarnessThread(
                  tools,
                  {
                    project: Option.getOrElse(flags.project, () => "."),
                    message,
                    provider: Option.getOrUndefined(flags.provider),
                    model: Option.getOrUndefined(flags.model),
                  },
                  flags.lang,
                )
              : tools.call(
                  "t3_thread_send",
                  { threadId, message, mode: "queue" },
                  OrchestratorMcpThreadSendResult,
                );
          if (Option.isNone(flags.print)) {
            return yield* withHarnessRpc(sessionFlags, (rpc) =>
              runHarnessChat(rpc, { language: flags.lang, resume, send }),
            );
          }
          const message = yield* readMessageArgument(flags.print.value);
          const followWakes =
            flags.json && (resume === undefined || (yield* threadIsIdle(tools, resume)));
          const thread = yield* send(message, resume);
          if (thread.runId === null) {
            return yield* Console.log(
              flags.json && "projectId" in thread ? encodeThreadReceipt(thread) : thread.threadId,
            );
          }
          const turn = { threadId: thread.threadId, runId: thread.runId };
          if (flags.json) {
            return yield* finishRun(tools, { ...turn, json: true, followWakes });
          }
          yield* Console.error(
            cliText(flags.lang, `Phiên ${thread.threadId}`, `Thread ${thread.threadId}`),
          );
          return yield* withHarnessRpc(sessionFlags, (rpc) =>
            watchHarnessRun(rpc, { ...turn, language: flags.lang }),
          );
        }),
      );
    }).pipe(Effect.tapError((error) => reportHarnessError(error, flags.lang))),
  ),
  Command.withSubcommands([...harnessForgeCommands, harnessServerCommand]),
);

export function runHarnessCli(args: ReadonlyArray<string>) {
  Command.runWith(harnessCli, { version: packageJson.version })(args).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, NetService.layer)),
    Effect.provideService(Logger.LogToStderr, true),
    NodeRuntime.runMain({ disableErrorReporting: true }),
  );
}
