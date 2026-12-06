import {
  ForgeTeamError,
  ForgeWorkflowError,
  ForgeWorkflowStepId,
  type ForgeAdvanceWorkflowInput,
  type ForgeMember,
  type ForgePreviewWorkflowInput,
  type ForgeSaveWorkflowInput,
  type ForgeStartWorkflowInput,
  type ForgeWorkflow,
  type ForgeWorkflowPreview,
  type ForgeWorkflowRun,
  type ForgeWorkflowStep,
  type ProjectId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T } from "gt-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useSanctuaryTheme } from "../../hooks/useSanctuaryTheme";
import { randomUUID } from "../../lib/utils";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { ForgeWorkflowRuns } from "./ForgeWorkflowRuns";

interface ForgeWorkflowPanelProps {
  readonly open: boolean;
  readonly projectId: ProjectId;
  readonly workflows: readonly ForgeWorkflow[];
  readonly availableMembers: readonly Pick<ForgeMember, "id" | "name" | "revision">[];
  readonly runs?: readonly ForgeWorkflowRun[];
  readonly canEdit: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSave: (input: ForgeSaveWorkflowInput) => Promise<ForgeWorkflow>;
  readonly onPreview: (input: ForgePreviewWorkflowInput) => Promise<ForgeWorkflowPreview>;
  readonly onStart?: (input: ForgeStartWorkflowInput) => Promise<ForgeWorkflowRun>;
  readonly onAdvance?: (input: ForgeAdvanceWorkflowInput) => Promise<ForgeWorkflowRun>;
  readonly onOpenThread?: (threadId: ThreadId) => void;
  readonly canOpenThread?: (threadId: ThreadId) => boolean;
}

interface Draft {
  readonly original: ForgeWorkflow | null;
  readonly name: string;
  readonly steps: readonly ForgeWorkflowStep[];
  readonly dirty: boolean;
}

const isWorkflowError = Schema.is(ForgeWorkflowError);
const isTeamError = Schema.is(ForgeTeamError);
const selectClass = "h-8 w-full rounded-md border border-input bg-background px-2 text-sm";

function stepSignatures(steps: readonly ForgeWorkflowStep[]) {
  return JSON.stringify(
    steps.map(({ id, name, memberId, instructions, transition }) => [
      id,
      name,
      memberId,
      instructions,
      transition,
    ]),
  );
}

export function ForgeWorkflowPanel({
  open,
  projectId,
  workflows,
  availableMembers,
  runs,
  canEdit,
  onOpenChange,
  onSave,
  onPreview,
  onStart,
  onAdvance,
  onOpenThread,
  canOpenThread,
}: ForgeWorkflowPanelProps) {
  const [sanctuaryTheme] = useSanctuaryTheme();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ForgeWorkflowError | ForgeTeamError | "unknown" | null>(
    null,
  );
  const [preview, setPreview] = useState<ForgeWorkflowPreview | null>(null);
  const [brief, setBrief] = useState("");
  const [pendingSave, setPendingSave] = useState<ForgeSaveWorkflowInput | null>(null);
  const [pendingStart, setPendingStart] = useState<{ key: string; requestId: string } | null>(null);
  const locked = useRef<object | null>(null);
  const startRequests = useRef(new Map<string, string>());

  function edit(original: ForgeWorkflow | null) {
    setDraft({ original, name: original?.name ?? "", steps: original?.steps ?? [], dirty: false });
    setFailure(null);
    setPreview(null);
  }

  const acknowledged =
    pendingSave === null
      ? undefined
      : workflows.find(
          (workflow) =>
            (pendingSave.id === undefined
              ? workflow.revision === 1
              : workflow.id === pendingSave.id &&
                workflow.revision === pendingSave.expectedRevision + 1) &&
            workflow.name === pendingSave.name &&
            stepSignatures(workflow.steps) === stepSignatures(pendingSave.steps),
        );
  const started =
    pendingStart === null
      ? undefined
      : runs?.find((run) => run.requestId === pendingStart.requestId);

  const acceptPersistedSave = useEffectEvent((saved: ForgeWorkflow, token: object | null) => {
    if (locked.current !== token) return;
    locked.current = null;
    setPendingSave(null);
    setBusy(false);
    edit(saved);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- schedule the server receipt reconciliation outside the form's render commit.
  useEffect(() => {
    if (!acknowledged) return;
    const token = locked.current;
    const timer = window.setTimeout(() => acceptPersistedSave(acknowledged, token), 0);
    return () => window.clearTimeout(timer);
  }, [acknowledged]);

  const acceptPersistedStart = useEffectEvent((key: string, token: object | null) => {
    if (locked.current !== token) return;
    locked.current = null;
    startRequests.current.delete(key);
    setPendingStart(null);
    setBusy(false);
    setBrief("");
    setPreview(null);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- schedule a separate form update once the server reports the exact start request.
  useEffect(() => {
    if (!started || pendingStart === null) return;
    const token = locked.current;
    const timer = window.setTimeout(() => acceptPersistedStart(pendingStart.key, token), 0);
    return () => window.clearTimeout(timer);
  }, [pendingStart, started]);

  function change(patch: Partial<Pick<Draft, "name" | "steps">>) {
    setDraft((current) => current && { ...current, ...patch, dirty: true });
    setPreview(null);
  }

  function changeStep(id: ForgeWorkflowStepId, patch: Partial<ForgeWorkflowStep>) {
    if (!draft) return;
    change({ steps: draft.steps.map((step) => (step.id === id ? { ...step, ...patch } : step)) });
  }

  function moveStep(index: number, offset: number) {
    if (!draft) return;
    const steps = [...draft.steps];
    const current = steps[index];
    const adjacent = steps[index + offset];
    if (!current || !adjacent) return;
    steps[index] = adjacent;
    steps[index + offset] = current;
    change({ steps });
  }

  async function perform<Output>(
    operation: () => Promise<Output>,
    accept: (output: Output) => void,
  ) {
    if (locked.current) return;
    const operationToken = {};
    locked.current = operationToken;
    setBusy(true);
    setFailure(null);
    try {
      const output = await operation();
      if (locked.current === operationToken) accept(output);
    } catch (error) {
      if (locked.current === operationToken) {
        setFailure(isWorkflowError(error) || isTeamError(error) ? error : "unknown");
      }
    } finally {
      if (locked.current === operationToken) {
        locked.current = null;
        setPendingSave(null);
        setPendingStart(null);
        setBusy(false);
      }
    }
  }

  const currentWorkflow =
    failure &&
    failure !== "unknown" &&
    failure._tag === "ForgeWorkflowError" &&
    failure.code === "workflow_revision_conflict"
      ? failure.currentWorkflow
      : undefined;
  const recipientsChanged =
    failure !== null &&
    failure !== "unknown" &&
    (failure.code === "workflow_recipients_changed" || failure.code === "revision_conflict");
  const eligible =
    draft !== null &&
    draft.name.trim() !== "" &&
    draft.steps.length > 0 &&
    draft.steps.every(
      (step) => step.name.trim() !== "" && availableMembers.some(({ id }) => id === step.memberId),
    );
  const canSave = canEdit && eligible && !busy && currentWorkflow === undefined;

  function save() {
    if (!draft || !canSave) return;
    const { original, name, steps } = draft;
    const input = {
      projectId,
      name: name.trim(),
      steps: steps.map((step) => ({ ...step, name: step.name.trim() })),
      ...(original ? { id: original.id, expectedRevision: original.revision } : {}),
    };
    setPendingSave(input);
    void perform(() => onSave(input), edit);
  }

  function previewSaved() {
    const original = draft?.original;
    if (!original || draft.dirty) return;
    void perform(
      () =>
        onPreview({
          projectId,
          id: original.id,
          expectedRevision: original.revision,
        }),
      setPreview,
    );
  }

  function start() {
    const text = brief.trim();
    if (!onStart || !preview || !canEdit || text === "") return;
    const expectedRecipients = preview.recipients.map((member) => ({
      memberId: member.id,
      expectedMemberRevision: member.revision,
    }));
    const { id, revision: expectedRevision } = preview.workflow;
    const key = JSON.stringify([id, expectedRevision, expectedRecipients, text]);
    const requestId = startRequests.current.get(key) ?? randomUUID();
    startRequests.current.set(key, requestId);
    setPendingStart({ key, requestId });
    void perform(
      () =>
        onStart({
          projectId,
          id,
          expectedRevision,
          expectedRecipients,
          brief: text,
          requestId,
        }),
      () => {
        startRequests.current.delete(key);
        setBrief("");
        setPreview(null);
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!locked.current) onOpenChange(next);
      }}
    >
      <DialogPopup
        data-forge-theme=""
        data-sanctuary-theme={sanctuaryTheme}
        className="max-h-[calc(100dvh-2rem)] sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>
            <T>Workflows</T>
          </DialogTitle>
          <DialogDescription>
            <T>Choose the bots, step order, and approval policy for this project.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-wrap gap-2">
            {workflows.map((workflow) => (
              <Button
                key={workflow.id}
                size="sm"
                variant="outline"
                disabled={busy}
                aria-pressed={draft?.original?.id === workflow.id}
                onClick={() => edit(workflow)}
              >
                {workflow.name}
              </Button>
            ))}
            {canEdit ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => edit(null)}>
                <T>New workflow</T>
              </Button>
            ) : null}
          </div>
          {draft === null ? null : (
            <form
              className="mt-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              <fieldset className="space-y-3" disabled={!canEdit || busy}>
                <label className="block space-y-1 text-sm">
                  <span>
                    <T>Workflow name</T>
                  </span>
                  <Input
                    required
                    maxLength={60}
                    value={draft.name}
                    onChange={(event) => change({ name: event.currentTarget.value })}
                  />
                </label>
                {draft.steps.map((step, index) => (
                  <fieldset className="space-y-2 rounded-md border border-border p-3" key={step.id}>
                    <label className="block space-y-1 text-sm">
                      <span>
                        <T>Step name</T>
                      </span>
                      <Input
                        required
                        maxLength={60}
                        value={step.name}
                        onChange={(event) =>
                          changeStep(step.id, { name: event.currentTarget.value })
                        }
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-sm">
                        <span>
                          <T>Recipient</T>
                        </span>
                        <select
                          className={selectClass}
                          required
                          value={step.memberId}
                          onChange={(event) => {
                            const member = availableMembers.find(
                              ({ id }) => id === event.currentTarget.value,
                            );
                            if (member) changeStep(step.id, { memberId: member.id });
                          }}
                        >
                          {!availableMembers.some(({ id }) => id === step.memberId) ? (
                            <option value={step.memberId} disabled>
                              <T>Unavailable bot</T>
                            </option>
                          ) : null}
                          {availableMembers.map(({ id, name }) => (
                            <option key={id} value={id}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1 text-sm">
                        <span>
                          <T>Next step</T>
                        </span>
                        <select
                          className={selectClass}
                          value={step.transition}
                          onChange={(event) =>
                            changeStep(step.id, {
                              transition:
                                event.currentTarget.value === "manual" ? "manual" : "automatic",
                            })
                          }
                        >
                          <option value="manual">
                            <T>Wait for approval</T>
                          </option>
                          <option value="automatic">
                            <T>Continue automatically</T>
                          </option>
                        </select>
                      </label>
                    </div>
                    <label className="block space-y-1 text-sm">
                      <span>
                        <T>Step instructions</T>
                      </span>
                      <Textarea
                        value={step.instructions}
                        maxLength={4000}
                        onChange={(event) =>
                          changeStep(step.id, { instructions: event.currentTarget.value })
                        }
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={index === 0}
                        onClick={() => moveStep(index, -1)}
                      >
                        <T>Move step up</T>
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={index === draft.steps.length - 1}
                        onClick={() => moveStep(index, 1)}
                      >
                        <T>Move step down</T>
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() =>
                          change({ steps: draft.steps.filter(({ id }) => id !== step.id) })
                        }
                      >
                        <T>Remove step</T>
                      </Button>
                    </div>
                  </fieldset>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={availableMembers.length === 0}
                  onClick={() => {
                    const first = availableMembers[0];
                    if (!first) return;
                    change({
                      steps: [
                        ...draft.steps,
                        {
                          id: ForgeWorkflowStepId.make(randomUUID()),
                          name: "",
                          memberId: first.id,
                          instructions: "",
                          transition: "manual",
                        },
                      ],
                    });
                  }}
                >
                  <T>Add step</T>
                </Button>
              </fieldset>
              {failure ? (
                <div role="alert" className="space-y-1 text-sm text-destructive-foreground">
                  {currentWorkflow ? (
                    <>
                      <p>
                        <T>This workflow changed in another window.</T>
                      </p>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => edit(currentWorkflow)}
                      >
                        <T>Load latest version</T>
                      </Button>
                    </>
                  ) : failure !== "unknown" &&
                    failure._tag === "ForgeTeamError" &&
                    (failure.code === "member_archived" ||
                      failure.code === "member_not_found" ||
                      failure.code === "model_unavailable") ? (
                    <p>
                      <T>A selected bot or model is unavailable.</T>
                    </p>
                  ) : recipientsChanged ? (
                    <p>
                      <T>A recipient changed. Preview the workflow again.</T>
                    </p>
                  ) : (
                    <p>
                      <T>Could not update this workflow.</T>
                    </p>
                  )}
                </div>
              ) : null}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || draft.original === null || draft.dirty}
                  onClick={previewSaved}
                >
                  <T>Preview workflow</T>
                </Button>
                {canEdit ? (
                  <Button type="submit" size="sm" disabled={!canSave}>
                    <T>Save workflow</T>
                  </Button>
                ) : null}
              </div>
              {preview ? (
                <ol className="list-decimal space-y-1 ps-5 text-sm">
                  {preview.workflow.steps.map((step, index) => {
                    const member = preview.recipients[index];
                    return (
                      <li key={step.id}>
                        {step.name}
                        {member ? (
                          <p className="text-muted-foreground">
                            {member.name} · {member.roleLabel} · {member.modelSelection.instanceId}{" "}
                            · {member.modelSelection.model}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              ) : null}
              {preview && onStart && canEdit ? (
                <div className="space-y-2">
                  <label className="block space-y-1 text-sm">
                    <span>
                      <T>Workflow task</T>
                    </span>
                    <Textarea
                      value={brief}
                      maxLength={8000}
                      disabled={busy}
                      onChange={(event) => setBrief(event.currentTarget.value)}
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || brief.trim() === ""}
                    onClick={start}
                  >
                    <T>Start workflow</T>
                  </Button>
                </div>
              ) : null}
            </form>
          )}
          {runs && onAdvance && onOpenThread ? (
            <ForgeWorkflowRuns
              runs={runs}
              availableMembers={availableMembers}
              canOperate={canEdit}
              onAdvance={onAdvance}
              onOpenThread={onOpenThread}
              {...(canOpenThread === undefined ? {} : { canOpenThread })}
            />
          ) : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
