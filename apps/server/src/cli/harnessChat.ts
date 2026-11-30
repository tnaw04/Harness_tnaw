// @effect-diagnostics nodeBuiltinImport:off -- the interactive surface uses the terminal line editor.
import * as NodeReadline from "node:readline";
import {
  CommandId,
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2RunStatus,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2TurnItem,
  type OrchestrationV2UserInputQuestion,
  type ProviderApprovalDecision,
  type ProviderUserInputAnswers,
  type RunId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Console from "effect/Console";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { cliText, type HarnessLanguage } from "./harnessLocale.ts";
import type { HarnessRpc } from "./harnessRpc.ts";
import { ThreadNeedsInputError, ThreadRunEndedError, ThreadUsageError } from "./thread.ts";

const terminalStatuses = new Set<OrchestrationV2RunStatus>([
  "completed",
  "failed",
  "cancelled",
  "interrupted",
  "rolled_back",
]);

export function assistantOutputDelta(previous: string, next: string) {
  if (next.startsWith(previous)) return next.slice(previous.length);
  return previous.startsWith(next) ? "" : `\n${next}`;
}

function optionIndex(value: string) {
  const digits = value.trim();
  return /^[1-9][0-9]*$/u.test(digits) ? Number(digits) - 1 : -1;
}

export function pickApprovalDecision(
  value: string,
  options: ReadonlyArray<{ readonly decision: ProviderApprovalDecision }>,
) {
  return options[optionIndex(value)]?.decision;
}

export function pickQuestionAnswer(value: string, question: OrchestrationV2UserInputQuestion) {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (question.multiSelect) {
    const options = trimmed.split(",").map((item) => question.options[optionIndex(item)]);
    if (options.every((option) => option !== undefined)) {
      return [...new Set(options.map((option) => option.value ?? option.label))];
    }
  } else {
    const option = question.options[optionIndex(trimmed)];
    if (option) return option.value ?? option.label;
  }
  if (question.options.length === 0 || question.allowCustomAnswer) {
    return question.multiSelect ? [trimmed] : trimmed;
  }
  return undefined;
}

type Prompt = (hint: string) => Effect.Effect<string | null>;
type RequestItem = Extract<
  OrchestrationV2TurnItem,
  { type: "approval_request" | "user_input_request" }
>;

export function createHarnessInput(editor: NodeReadline.Interface) {
  const closed = Deferred.makeUnsafe<void>();
  editor.once("close", () => {
    Deferred.doneUnsafe(closed, Effect.void);
  });
  editor.on("SIGINT", () => editor.close());
  const ask: Prompt = (hint) =>
    Effect.callback<string | null>((resume) => {
      if (Deferred.isDoneUnsafe(closed)) {
        resume(Effect.succeed(null));
        return;
      }
      // Readline is already consuming stdin. Ignore lines submitted while no question was active,
      // and clear a partial line before displaying a new question.
      // Reset both of Node's editable fields together, including in TERM=dumb.
      const buffer = editor as { line: string; cursor: number };
      buffer.line = "";
      buffer.cursor = 0;
      editor.question(hint, (answer) => resume(Effect.succeed(answer)));
    }).pipe(Effect.raceFirst(Deferred.await(closed).pipe(Effect.as(null))));
  return { ask, closed: Deferred.await(closed) };
}

function pendingRequests(projection: OrchestrationV2ThreadProjection) {
  return projection.turnItems.filter(
    (item): item is RequestItem =>
      (item.type === "approval_request" || item.type === "user_input_request") &&
      projection.runtimeRequests.some(
        (request) => request.id === item.requestId && request.status === "pending",
      ),
  );
}

const answerRequest = Effect.fn("cli.harness.answerRequest")(function* (
  rpc: HarnessRpc,
  projection: OrchestrationV2ThreadProjection,
  item: RequestItem,
  threadId: ThreadId,
  ask: Prompt,
  language: HarnessLanguage,
) {
  const request = projection.runtimeRequests.find((entry) => entry.id === item.requestId);
  if (request?.responseCapability.type === "not_resumable") return false;
  const random = yield* SecureRandom.SecureRandom;
  const response = {
    type: "runtime-request.respond",
    commandId: CommandId.make(yield* random.uuidV4()),
    threadId,
    requestId: item.requestId,
  } as const;
  if (item.type === "approval_request") {
    const options = item.options ?? [
      { decision: "accept" as const, label: cliText(language, "Cho phép lần này", "Allow once") },
      { decision: "decline" as const, label: cliText(language, "Từ chối", "Deny") },
    ];
    const choices = options.map(
      (option, index) =>
        `${index + 1}. ${option.label}${"warning" in option && option.warning ? ` (${option.warning})` : ""}`,
    );
    yield* Console.error(
      [
        cliText(language, "Agent xin quyền", "Agent requests permission"),
        item.prompt ?? item.requestKind,
        ...(item.reason ? [item.reason] : []),
        ...choices,
      ].join("\n"),
    );
    const submitted = yield* ask(
      cliText(language, "Chọn số, hoặc Enter để hoãn: ", "Choose a number, or Enter to skip: "),
    );
    const decision = submitted === null ? undefined : pickApprovalDecision(submitted, options);
    if (decision === undefined) return false;
    yield* rpc[ORCHESTRATION_V2_WS_METHODS.dispatchCommand]({ ...response, decision });
    return true;
  }

  if (item.questionAnswer !== undefined) return false;
  const answers: Record<string, ProviderUserInputAnswers[string]> = {};
  for (const question of item.questions) {
    const options = question.options.map(
      (option, index) =>
        `${index + 1}. ${option.label}${option.description ? `. ${option.description}` : ""}`,
    );
    yield* Console.error([question.question, ...options].join("\n"));
    const raw = yield* ask(
      question.multiSelect ? cliText(language, "Ví dụ 1,2 > ", "For example 1,2 > ") : "> ",
    );
    if (raw === null) return false;
    const answer = pickQuestionAnswer(raw, question);
    if (answer === undefined && (raw.trim() !== "" || question.required !== false)) return false;
    if (answer !== undefined) answers[question.id] = answer;
  }
  yield* rpc[ORCHESTRATION_V2_WS_METHODS.dispatchCommand]({ ...response, answers });
  return true;
});

const write = (text: string) =>
  Effect.sync(() => {
    process.stdout.write(text);
  });

export const watchHarnessRun = Effect.fn("cli.harness.watchRun")(function* (
  rpc: HarnessRpc,
  input: {
    readonly threadId: ThreadId;
    readonly runId: RunId;
    readonly language: HarnessLanguage;
    readonly ask?: Prompt;
  },
) {
  const { threadId, runId, ask, language } = input;
  const printed = new Map<string, string>();
  const answered = new Set<string>();
  let outcome: OrchestrationV2RunStatus | "needs-input" | undefined;

  const print = Effect.fnUntraced(function* (message: OrchestrationV2ConversationMessage) {
    if (message.role !== "assistant" || message.runId !== runId) return;
    const prior = printed.get(message.id) ?? "";
    const delta = assistantOutputDelta(prior, message.text);
    if (delta === "") return;
    if (prior === "" && printed.size > 0) yield* write("\n");
    printed.set(message.id, message.text);
    yield* write(delta);
  });

  const handleRequest = Effect.fnUntraced(function* (projection: OrchestrationV2ThreadProjection) {
    for (const item of pendingRequests(projection)) {
      if (answered.has(item.requestId)) continue;
      if (printed.size > 0) yield* write("\n");
      if (ask && (yield* answerRequest(rpc, projection, item, threadId, ask, language))) {
        answered.add(item.requestId);
      } else {
        outcome = "needs-input";
        return;
      }
    }
  });

  yield* Stream.runForEachWhile(
    rpc[ORCHESTRATION_V2_WS_METHODS.subscribeThread]({ threadId, acceptBoundedSnapshot: true }),
    (item) =>
      Effect.gen(function* () {
        if (item.kind === "snapshot") {
          for (const message of item.projection.messages) yield* print(message);
          const run = item.projection.runs.find((entry) => entry.id === runId);
          if (run && terminalStatuses.has(run.status)) outcome = run.status;
          else yield* handleRequest(item.projection);
        } else if (item.kind === "event") {
          const event = item.event;
          switch (event.type) {
            case "message.updated":
              yield* print(event.payload);
              break;
            case "run.updated":
              if (event.payload.id === runId && terminalStatuses.has(event.payload.status)) {
                outcome = event.payload.status;
              }
              break;
            case "runtime-request.updated":
              if (event.payload.status === "pending" && !answered.has(event.payload.id)) {
                yield* handleRequest(
                  yield* rpc[ORCHESTRATION_V2_WS_METHODS.getThreadProjection]({ threadId }),
                );
              }
              break;
            case "turn-item.updated":
              if (
                (event.payload.type === "approval_request" ||
                  event.payload.type === "user_input_request") &&
                !answered.has(event.payload.requestId)
              ) {
                yield* handleRequest(
                  yield* rpc[ORCHESTRATION_V2_WS_METHODS.getThreadProjection]({ threadId }),
                );
              }
              break;
          }
        }
        return outcome === undefined;
      }),
  );
  if (outcome === "completed") {
    const projection = yield* rpc[ORCHESTRATION_V2_WS_METHODS.getThreadProjection]({ threadId });
    for (const message of projection.messages) yield* print(message);
    if (ask) yield* handleRequest(projection);
  }
  if (printed.size > 0) yield* write("\n");
  if (outcome === "needs-input") return yield* new ThreadNeedsInputError({ threadId });
  if (outcome !== "completed") {
    if (outcome !== undefined) return yield* new ThreadRunEndedError({ threadId, status: outcome });
    return yield* new ThreadUsageError({
      detail: cliText(
        language,
        "Kết nối tới phiên đã đóng. Dùng --resume để mở lại.",
        "The connection to the thread closed. Use --resume to reconnect.",
      ),
    });
  }
});

export const runHarnessChat = Effect.fn("cli.harness.chat")(function* <E, R>(
  rpc: HarnessRpc,
  input: {
    readonly language: HarnessLanguage;
    readonly resume?: ThreadId | undefined;
    readonly send: (
      message: string,
      threadId: ThreadId | undefined,
    ) => Effect.Effect<{ readonly threadId: ThreadId; readonly runId: RunId | null }, E, R>;
  },
) {
  const { language } = input;
  if (!process.stdin.isTTY) {
    return yield* new ThreadUsageError({
      detail: cliText(
        language,
        "Cần terminal tương tác. Dùng -p để chạy một prompt.",
        "An interactive terminal is required. Use -p for a single prompt.",
      ),
    });
  }
  const editor = yield* Effect.acquireRelease(
    Effect.sync(() =>
      NodeReadline.createInterface({ input: process.stdin, output: process.stderr }),
    ),
    (line) => Effect.sync(() => line.close()),
  );
  const { ask, closed } = createHarnessInput(editor);
  let current = input.resume;

  const follow = (threadId: ThreadId, runId: RunId) =>
    watchHarnessRun(rpc, { threadId, runId, language, ask }).pipe(
      Effect.catchTags({
        ThreadNeedsInputError: () =>
          Console.error(
            cliText(
              language,
              "Phiên đang chờ phản hồi. Dùng /watch để xem lại.",
              "The thread is waiting for input. Use /watch to check it again.",
            ),
          ),
        ThreadRunEndedError: (error) => Console.error(error.message),
      }),
    );
  const followCurrent = Effect.fnUntraced(function* (threadId: ThreadId) {
    const projection = yield* rpc[ORCHESTRATION_V2_WS_METHODS.getThreadProjection]({ threadId });
    const active = projection.runs.findLast((run) => !terminalStatuses.has(run.status));
    if (active) return yield* follow(threadId, active.id);
    const pending = pendingRequests(projection);
    for (const item of pending) {
      if (!(yield* answerRequest(rpc, projection, item, threadId, ask, language))) return;
    }
    if (pending.length > 0) {
      const updated = yield* rpc[ORCHESTRATION_V2_WS_METHODS.getThreadProjection]({ threadId });
      const resumed = updated.runs.findLast((run) => !terminalStatuses.has(run.status));
      if (resumed) yield* follow(threadId, resumed.id);
    }
  });

  const interactive = Effect.gen(function* () {
    yield* Console.error(
      cliText(
        language,
        "Harness · /watch để theo dõi phiên, /exit để thoát.",
        "Harness · /watch to follow the thread, /exit to leave.",
      ),
    );
    if (current) {
      yield* Console.error(
        cliText(language, `Tiếp tục phiên ${current}`, `Resuming thread ${current}`),
      );
      yield* followCurrent(current);
    }
    while (true) {
      const text = (yield* ask("harness > "))?.trim();
      if (text === undefined || text === "/exit") return;
      if (text === "") continue;
      if (text === "/watch") {
        if (current) yield* followCurrent(current);
        continue;
      }
      const sent = yield* input.send(text, current);
      if (!current)
        yield* Console.error(
          cliText(language, `Phiên ${sent.threadId}`, `Thread ${sent.threadId}`),
        );
      current = sent.threadId;
      if (sent.runId) yield* follow(sent.threadId, sent.runId);
    }
  });
  yield* Effect.raceFirst(interactive, closed);
}, Effect.scoped);
