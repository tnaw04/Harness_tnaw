import {
  ForgeAssignInput,
  type ForgeMember,
  type ForgeProject,
  ForgeTeamError,
  type ForgeWorkflow,
  ForgeWorkflowError,
  type ForgeWorkflowRun,
  WS_METHODS,
} from "@t3tools/contracts";
import * as Console from "effect/Console";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Argument, Command, Flag } from "effect/cli";

import { projectLocationFlags } from "./config.ts";
import { cliText, reportHarnessError, type HarnessLanguage } from "./harnessLocale.ts";
import { resolveHarnessProject } from "./harnessProject.ts";
import { withHarnessRpc, type HarnessRpc } from "./harnessRpc.ts";
import { ensureHarnessServer } from "./harnessServer.ts";
import { ThreadUsageError, withThreadTools } from "./thread.ts";

const flags = {
  ...projectLocationFlags,
  project: Flag.String("project").pipe(
    Flag.withDescription("ID hoặc đường dẫn dự án. Project ID or path."),
    Flag.withDefault("."),
  ),
  json: Flag.Boolean("json").pipe(Flag.withDefault(false)),
  lang: Flag.Literals("lang", ["vi", "en"]).pipe(Flag.withDefault("vi")),
};
const botFlag = Flag.String("bot").pipe(
  Flag.withDescription("ID hoặc tên chính xác của bot. Exact bot ID or name."),
);
const briefArgument = Argument.String("brief").pipe(
  Argument.withDescription("Nội dung giao việc. Task brief."),
);
const nameArgument = Argument.String("name").pipe(
  Argument.withDescription("ID hoặc tên chính xác của luồng. Exact workflow ID or name."),
);
const runArgument = Argument.String("runId").pipe(
  Argument.withDescription("ID lần chạy. Workflow run ID."),
);

interface ForgeFlags {
  readonly baseDir: Option.Option<string>;
  readonly project: string;
  readonly json: boolean;
  readonly lang: HarnessLanguage;
}
type ForgeSnapshot = typeof ForgeProject.Type;
type ForgeAction = "approve" | "retry" | "stop";

const validBrief = Schema.is(ForgeAssignInput.fields.brief);
const isForgeTeamError = Schema.is(ForgeTeamError);
const isForgeWorkflowError = Schema.is(ForgeWorkflowError);
const teamErrors = {
  project_not_found: ["Không tìm thấy dự án.", "Project not found."],
  member_not_found: ["Không tìm thấy bot.", "Bot not found."],
  member_archived: ["Bot đã được lưu trữ.", "Bot has been archived."],
  revision_conflict: [
    "Bot đã thay đổi. Hãy kiểm tra lại đội.",
    "The bot changed. Check the team again.",
  ],
  model_unavailable: ["Model của bot hiện không khả dụng.", "The bot's model is unavailable."],
  request_conflict: ["Mã yêu cầu đã được sử dụng.", "The request ID is already in use."],
  assignment_not_found: ["Không tìm thấy việc đã giao.", "Assignment not found."],
  persistence: ["Không thể lưu thay đổi Cổ Tự.", "Could not save the Ancient Temple change."],
} as const satisfies Record<ForgeTeamError["code"], readonly [string, string]>;
const workflowErrors = {
  workflow_not_found: ["Không tìm thấy luồng.", "Workflow not found."],
  workflow_revision_conflict: [
    "Luồng đã thay đổi. Hãy xem lại bản xem trước.",
    "The workflow changed. Preview it again.",
  ],
  workflow_recipients_changed: [
    "Bot nhận việc đã thay đổi. Hãy xem lại bản xem trước.",
    "The recipients changed. Preview the workflow again.",
  ],
  duplicate_step: ["Luồng có bước trùng.", "The workflow has duplicate steps."],
  run_not_found: ["Không tìm thấy lần chạy.", "Workflow run not found."],
  run_revision_conflict: [
    "Lần chạy đã thay đổi. Hãy kiểm tra với workflow status.",
    "The run changed. Check it with workflow status.",
  ],
  invalid_run_action: [
    "Thao tác không hợp lệ ở trạng thái hiện tại.",
    "This action is invalid for the current run status.",
  ],
} as const satisfies Record<ForgeWorkflowError["code"], readonly [string, string]>;

function localized(language: HarnessLanguage, [vi, en]: readonly [string, string]) {
  return cliText(language, vi, en);
}

function reportForgeError(error: unknown, language: HarnessLanguage) {
  if (isForgeWorkflowError(error)) {
    return Console.error(localized(language, workflowErrors[error.code]));
  }
  if (isForgeTeamError(error)) {
    return Console.error(localized(language, teamErrors[error.code]));
  }
  return reportHarnessError(error, language);
}

const withForgeProject = Effect.fn("cli.harness.forgeProject")(function* <A, E, R>(
  options: ForgeFlags,
  use: (rpc: HarnessRpc, snapshot: ForgeSnapshot) => Effect.Effect<A, E, R>,
) {
  return yield* Effect.gen(function* () {
    const sessionFlags = yield* ensureHarnessServer(options);
    const { id: projectId } = yield* withThreadTools(sessionFlags, (tools) =>
      resolveHarnessProject(tools, options.project),
    );
    return yield* withHarnessRpc(sessionFlags, (rpc) =>
      rpc[WS_METHODS.forgeReadProject]({ projectId }).pipe(
        Effect.flatMap((snapshot) => use(rpc, snapshot)),
      ),
    );
  }).pipe(Effect.tapError((error) => reportForgeError(error, options.lang)));
});

function parseBrief(value: string, language: HarnessLanguage) {
  const brief = value.trim();
  return validBrief(brief)
    ? Effect.succeed(brief)
    : Effect.fail(
        new ThreadUsageError({
          detail: cliText(
            language,
            "Nội dung giao việc phải có từ 1 đến 8.000 ký tự.",
            "The brief must contain 1 to 8,000 characters.",
          ),
        }),
      );
}

function activeMembers(project: ForgeSnapshot) {
  return project.members.filter((member) => member.archivedAt === null);
}

const resolveBot = Effect.fn("cli.harness.forgeBot")(function* (
  project: ForgeSnapshot,
  selector: string,
  language: HarnessLanguage,
) {
  const exactId = project.members.find((member) => member.id === selector);
  const matches =
    exactId === undefined
      ? activeMembers(project).filter((member) => member.name === selector)
      : exactId.archivedAt === null
        ? [exactId]
        : [];
  const [bot, ...others] = matches;
  if (bot === undefined) {
    return yield* new ThreadUsageError({
      detail: cliText(
        language,
        `Không tìm thấy bot đang hoạt động “${selector}”.`,
        `No active bot matches “${selector}”.`,
      ),
    });
  }
  if (others.length > 0) {
    return yield* new ThreadUsageError({
      detail: cliText(
        language,
        `Có nhiều bot tên “${selector}”. Dùng ID với --bot.`,
        `More than one bot is named “${selector}”. Use an ID with --bot.`,
      ),
    });
  }
  return bot;
});

function toRecipient(member: ForgeMember) {
  return { memberId: member.id, expectedMemberRevision: member.revision };
}

const previewNamedWorkflow = Effect.fn("cli.harness.forgePreview")(function* (
  rpc: HarnessRpc,
  project: ForgeSnapshot,
  name: string,
  language: HarnessLanguage,
) {
  const exact = project.workflows.find((item) => item.id === name);
  const [workflow, ...others] = exact
    ? [exact]
    : project.workflows.filter((item) => item.name === name);
  if (workflow === undefined) {
    return yield* new ThreadUsageError({
      detail: cliText(
        language,
        `Không tìm thấy luồng “${name}”.`,
        `No workflow matches “${name}”.`,
      ),
    });
  }
  if (others.length > 0) {
    return yield* new ThreadUsageError({
      detail: cliText(
        language,
        `Có nhiều luồng tên “${name}”. Hãy dùng ID của luồng.`,
        `More than one workflow is named “${name}”. Use the workflow ID.`,
      ),
    });
  }
  return yield* rpc[WS_METHODS.forgePreviewWorkflow]({
    projectId: project.projectId,
    id: workflow.id,
    expectedRevision: workflow.revision,
  });
});

function renderWorkflow(workflow: ForgeWorkflow) {
  return `${workflow.name} (${workflow.id})`;
}

const runStatuses = {
  running: ["Đang chạy", "Running"],
  awaiting_approval: ["Chờ duyệt", "Awaiting approval"],
  blocked: ["Bị chặn", "Blocked"],
  failed: ["Thất bại", "Failed"],
  completed: ["Hoàn tất", "Completed"],
  stopped: ["Đã dừng", "Stopped"],
} as const satisfies Record<ForgeWorkflowRun["status"], readonly [string, string]>;
const attemptStatuses = {
  running: runStatuses.running,
  succeeded: runStatuses.completed,
  failed: runStatuses.failed,
  blocked: runStatuses.blocked,
  stopped: runStatuses.stopped,
} as const satisfies Record<
  ForgeWorkflowRun["attempts"][number]["status"],
  readonly [string, string]
>;

function renderRun(language: HarnessLanguage, run: ForgeWorkflowRun) {
  const { workflow } = run.workflowSnapshot;
  const stepName = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;
  const label = cliText(language, "Lần chạy", "Run");
  return [
    `${label} ${run.id} · ${workflow.name} · ${localized(language, runStatuses[run.status])}`,
    `${cliText(language, "Bước hiện tại", "Current step")} · ${stepName(run.currentStepId)}`,
    ...run.attempts.map((attempt) =>
      [
        `${stepName(attempt.stepId)} · ${attempt.member.name} · #${attempt.attempt} · ${localized(language, attemptStatuses[attempt.status])}`,
        attempt.threadId === null
          ? null
          : `${cliText(language, "Phiên", "Thread")} ${attempt.threadId}`,
        attempt.resultSummary,
        attempt.error,
      ]
        .filter((line) => line !== null)
        .join("\n"),
    ),
  ].join("\n");
}

function print(options: ForgeFlags, data: unknown, text: () => string) {
  return Console.log(options.json ? JSON.stringify(data) : text());
}

const teamListCommand = Command.make("list", flags).pipe(
  Command.withDescription("Xem đội bot đang hoạt động. List active project bots."),
  Command.withHandler((options) =>
    withForgeProject(options, (_rpc, project) => {
      const members = activeMembers(project);
      return print(options, { projectId: project.projectId, members }, () =>
        members.length === 0
          ? cliText(options.lang, "Chưa có bot trong dự án.", "No bots in this project.")
          : members
              .map((member) => `${member.name} (${member.id}) · ${member.roleLabel}`)
              .join("\n"),
      );
    }),
  ),
);
const teamCommand = Command.make("team").pipe(
  Command.withDescription("Xem đội của dự án. Inspect the project team."),
  Command.withSubcommands([teamListCommand]),
);

const assignCommand = Command.make("assign", {
  ...flags,
  bot: botFlag,
  brief: briefArgument,
}).pipe(
  Command.withDescription("Giao việc cho bot trong dự án. Assign work to a project bot."),
  Command.withHandler((options) =>
    withForgeProject(options, (rpc, project) =>
      Effect.gen(function* () {
        const brief = yield* parseBrief(options.brief, options.lang);
        const bot = yield* resolveBot(project, options.bot, options.lang);
        const random = yield* SecureRandom.SecureRandom;
        const receipt = yield* rpc[WS_METHODS.forgeAssign]({
          projectId: project.projectId,
          ...toRecipient(bot),
          requestId: yield* random.uuidV4(),
          brief,
        });
        yield* print(options, receipt, () =>
          cliText(
            options.lang,
            `Đã giao việc ${receipt.assignmentId} cho ${bot.name} · Phiên ${receipt.threadId}`,
            `Assigned ${receipt.assignmentId} to ${bot.name} · Thread ${receipt.threadId}`,
          ),
        );
      }),
    ),
  ),
);

const workflowListCommand = Command.make("list", flags).pipe(
  Command.withDescription("Xem các luồng trong dự án. List project workflows."),
  Command.withHandler((options) =>
    withForgeProject(options, (_rpc, { projectId, workflows }) =>
      print(options, { projectId, workflows }, () =>
        workflows.length === 0
          ? cliText(options.lang, "Chưa có luồng trong dự án.", "No workflows in this project.")
          : workflows.map(renderWorkflow).join("\n"),
      ),
    ),
  ),
);

const workflowPreviewCommand = Command.make("preview", { ...flags, name: nameArgument }).pipe(
  Command.withDescription("Xem trước các bước và bot nhận việc. Preview steps and recipients."),
  Command.withHandler((options) =>
    withForgeProject(options, (rpc, project) =>
      Effect.gen(function* () {
        const preview = yield* previewNamedWorkflow(rpc, project, options.name, options.lang);
        yield* print(options, preview, () =>
          [
            renderWorkflow(preview.workflow),
            ...preview.workflow.steps.map((step) => {
              const bot = preview.recipients.find((member) => member.id === step.memberId);
              const transition =
                step.transition === "manual"
                  ? cliText(options.lang, "Duyệt thủ công", "Manual approval")
                  : cliText(options.lang, "Tự động", "Automatic");
              return `${step.name} · ${bot?.name ?? step.memberId} · ${transition}`;
            }),
          ].join("\n"),
        );
      }),
    ),
  ),
);

const workflowRunCommand = Command.make("run", {
  ...flags,
  name: nameArgument,
  brief: Argument.optional(briefArgument),
}).pipe(
  Command.withDescription("Bắt đầu một lần chạy luồng. Start a workflow run."),
  Command.withHandler((options) =>
    withForgeProject(options, (rpc, project) =>
      Effect.gen(function* () {
        const preview = yield* previewNamedWorkflow(rpc, project, options.name, options.lang);
        const brief = yield* parseBrief(
          Option.getOrElse(options.brief, () => preview.workflow.name),
          options.lang,
        );
        const random = yield* SecureRandom.SecureRandom;
        const run = yield* rpc[WS_METHODS.forgeStartWorkflow]({
          projectId: project.projectId,
          id: preview.workflow.id,
          expectedRevision: preview.workflow.revision,
          expectedRecipients: preview.recipients.map(toRecipient),
          requestId: yield* random.uuidV4(),
          brief,
        });
        yield* print(options, run, () => renderRun(options.lang, run));
      }),
    ),
  ),
);

const findRun = Effect.fn("cli.harness.forgeRun")(function* (
  project: ForgeSnapshot,
  runId: string,
  language: HarnessLanguage,
) {
  const run = project.workflowRuns.find(({ id }) => id === runId);
  if (run === undefined) {
    return yield* new ThreadUsageError({
      detail: cliText(
        language,
        `Không tìm thấy lần chạy “${runId}”.`,
        `No workflow run matches “${runId}”.`,
      ),
    });
  }
  return run;
});

const workflowStatusCommand = Command.make("status", { ...flags, runId: runArgument }).pipe(
  Command.withDescription("Xem trạng thái theo ID lần chạy. Read status by workflow run ID."),
  Command.withHandler((options) =>
    withForgeProject(options, (_rpc, project) =>
      findRun(project, options.runId, options.lang).pipe(
        Effect.flatMap((run) => print(options, run, () => renderRun(options.lang, run))),
      ),
    ),
  ),
);

const advanceWorkflow = Effect.fn("cli.harness.forgeAdvance")(function* (
  rpc: HarnessRpc,
  project: ForgeSnapshot,
  options: ForgeFlags & { readonly runId: string },
  action: ForgeAction,
  bot: Option.Option<string>,
) {
  const current = yield* findRun(project, options.runId, options.lang);
  const random = yield* SecureRandom.SecureRandom;
  const input = {
    projectId: project.projectId,
    runId: current.id,
    expectedRevision: current.revision,
    requestId: yield* random.uuidV4(),
  };
  const run = yield* rpc[WS_METHODS.forgeAdvanceWorkflow](
    action === "stop"
      ? { ...input, action }
      : {
          ...input,
          action,
          ...(Option.isNone(bot)
            ? {}
            : {
                replacement: toRecipient(yield* resolveBot(project, bot.value, options.lang)),
              }),
        },
  );
  yield* print(options, run, () => renderRun(options.lang, run));
});

function workflowReviewCommand(action: "approve" | "retry", description: string) {
  return Command.make(action, {
    ...flags,
    runId: runArgument,
    bot: Flag.optional(botFlag),
  }).pipe(
    Command.withDescription(description),
    Command.withHandler((options) =>
      withForgeProject(options, (rpc, project) =>
        advanceWorkflow(rpc, project, options, action, options.bot),
      ),
    ),
  );
}

const workflowStopCommand = Command.make("stop", { ...flags, runId: runArgument }).pipe(
  Command.withDescription("Dừng một lần chạy. Stop a workflow run."),
  Command.withHandler((options) =>
    withForgeProject(options, (rpc, project) =>
      advanceWorkflow(rpc, project, options, "stop", Option.none()),
    ),
  ),
);

const workflowCommand = Command.make("workflow").pipe(
  Command.withDescription("Chạy và duyệt luồng Cổ Tự. Run and approve Ancient Temple workflows."),
  Command.withSubcommands([
    workflowListCommand,
    workflowPreviewCommand,
    workflowRunCommand,
    workflowStatusCommand,
    workflowReviewCommand("approve", "Duyệt để luồng tiếp tục. Approve a workflow run."),
    workflowReviewCommand("retry", "Chạy lại bước hiện tại. Retry the current step."),
    workflowStopCommand,
  ]),
);

export const harnessForgeCommands = [teamCommand, assignCommand, workflowCommand] as const;
