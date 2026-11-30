import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  OrchestratorMcpProviderCapability,
  OrchestratorMcpThreadSendResult,
} from "@t3tools/contracts";
import * as NetService from "@t3tools/shared/Net";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";

import packageJson from "../../package.json" with { type: "json" };
import { projectLocationFlags } from "./config.ts";
import {
  decodeThreadId,
  finishRun,
  readMessageArgument,
  resolveProject,
  ThreadLaunchResult,
  ThreadNeedsInputError,
  ThreadProjectNotFoundError,
  ThreadServerNotRunningError,
  ThreadUsageError,
  threadIsIdle,
  titleFromMessage,
  withThreadTools,
  type ThreadTools,
} from "./thread.ts";

export type HarnessLanguage = "vi" | "en";

function cliText(language: HarnessLanguage, vietnamese: string, english: string): string {
  return language === "vi" ? vietnamese : english;
}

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

const projectFlag = Flag.String("project").pipe(Flag.optional);
const providerFlag = Flag.String("provider").pipe(Flag.optional);
const modelFlag = Flag.String("model").pipe(Flag.optional);
const resumeFlag = Flag.String("resume").pipe(Flag.optional);
const printFlag = Flag.String("print").pipe(Flag.withAlias("p"), Flag.optional);
const jsonFlag = Flag.Boolean("json").pipe(Flag.withDefault(false));
const languageFlag = Flag.Literals("lang", ["vi", "en"]).pipe(Flag.withDefault("vi"));
const encodeThreadReceipt = Schema.encodeSync(Schema.fromJsonString(ThreadLaunchResult));
const isServerNotRunning = Schema.is(ThreadServerNotRunningError);
const isProjectNotFound = Schema.is(ThreadProjectNotFoundError);
const isNeedsInput = Schema.is(ThreadNeedsInputError);

function reportHarnessError(error: unknown, language: HarnessLanguage) {
  if (isServerNotRunning(error)) {
    return Console.error(
      cliText(
        language,
        `Chưa thấy server Harness ở ${error.baseDir}. Mở app Harness rồi chạy lại.`,
        `No Harness server is running at ${error.baseDir}. Open the Harness app, then retry.`,
      ),
    );
  }
  if (isProjectNotFound(error)) {
    return Console.error(
      cliText(
        language,
        "Không tìm thấy dự án. Hãy thêm dự án trong Harness hoặc truyền --project.",
        "Project not found. Add it in Harness or pass --project.",
      ),
    );
  }
  if (isNeedsInput(error)) {
    return Console.error(
      cliText(
        language,
        `Phiên ${error.threadId} đang chờ phản hồi.`,
        `Thread ${error.threadId} is waiting for input.`,
      ),
    );
  }
  return Console.error(error instanceof Error ? error.message : String(error));
}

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
  const project = yield* resolveProject(tools, input.project);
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
      if (Option.isNone(flags.print)) {
        return yield* new ThreadUsageError({
          detail: cliText(
            flags.lang,
            "Dùng -p để gửi prompt. Xem harness --help.",
            "Pass -p to send a prompt. See harness --help.",
          ),
        });
      }
      if (
        Option.isSome(flags.resume) &&
        (Option.isSome(flags.provider) || Option.isSome(flags.model))
      ) {
        return yield* new ThreadUsageError({
          detail: cliText(
            flags.lang,
            "Phiên đã có nhà cung cấp và model.",
            "A resumed thread already has a provider and model.",
          ),
        });
      }
      const message = yield* readMessageArgument(flags.print.value);
      yield* withThreadTools(flags, (tools) =>
        Effect.gen(function* () {
          if (Option.isSome(flags.resume)) {
            const threadId = yield* decodeThreadId(flags.resume.value);
            const followWakes = yield* threadIsIdle(tools, threadId);
            const sent = yield* tools.call(
              "t3_thread_send",
              { threadId, message, mode: "queue" },
              OrchestratorMcpThreadSendResult,
            );
            return yield* finishRun(tools, {
              threadId,
              runId: sent.runId,
              json: flags.json,
              followWakes,
            });
          }
          const thread = yield* launchHarnessThread(
            tools,
            {
              project: Option.getOrElse(flags.project, () => "."),
              message,
              provider: Option.getOrUndefined(flags.provider),
              model: Option.getOrUndefined(flags.model),
            },
            flags.lang,
          );
          if (thread.runId === null) {
            return yield* Console.log(flags.json ? encodeThreadReceipt(thread) : thread.threadId);
          }
          if (!flags.json) {
            yield* Console.error(
              cliText(flags.lang, `Phiên ${thread.threadId}`, `Thread ${thread.threadId}`),
            );
          }
          return yield* finishRun(tools, {
            threadId: thread.threadId,
            runId: thread.runId,
            json: flags.json,
            followWakes: true,
          });
        }),
      );
    }).pipe(Effect.tapError((error) => reportHarnessError(error, flags.lang))),
  ),
);

export function runHarnessCli(args: ReadonlyArray<string>) {
  Command.runWith(harnessCli, { version: packageJson.version })(args).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, NetService.layer)),
    NodeRuntime.runMain,
  );
}
