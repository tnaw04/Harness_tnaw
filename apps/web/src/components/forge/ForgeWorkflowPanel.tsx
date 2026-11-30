import {
  ForgeTeamError,
  ForgeWorkflowError,
  ForgeWorkflowStepId,
  type ForgeMemberId,
  type ForgePreviewWorkflowInput,
  type ForgeSaveWorkflowInput,
  type ForgeWorkflow,
  type ForgeWorkflowPreview,
  type ForgeWorkflowStep,
  type ProjectId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T } from "gt-react";
import { useRef, useState } from "react";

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

interface ForgeWorkflowPanelProps {
  readonly open: boolean;
  readonly projectId: ProjectId;
  readonly workflows: readonly ForgeWorkflow[];
  readonly availableMembers: readonly { readonly id: ForgeMemberId; readonly name: string }[];
  readonly canEdit: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSave: (input: ForgeSaveWorkflowInput) => Promise<ForgeWorkflow>;
  readonly onPreview: (input: ForgePreviewWorkflowInput) => Promise<ForgeWorkflowPreview>;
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

export function ForgeWorkflowPanel({
  open,
  projectId,
  workflows,
  availableMembers,
  canEdit,
  onOpenChange,
  onSave,
  onPreview,
}: ForgeWorkflowPanelProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ForgeWorkflowError | ForgeTeamError | "unknown" | null>(
    null,
  );
  const [preview, setPreview] = useState<ForgeWorkflowPreview | null>(null);
  const locked = useRef(false);

  function edit(original: ForgeWorkflow | null) {
    setDraft({ original, name: original?.name ?? "", steps: original?.steps ?? [], dirty: false });
    setFailure(null);
    setPreview(null);
  }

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

  async function perform(operation: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await operation();
    } catch (error) {
      setFailure(isWorkflowError(error) || isTeamError(error) ? error : "unknown");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const currentWorkflow =
    failure && failure !== "unknown" && failure._tag === "ForgeWorkflowError"
      ? failure.currentWorkflow
      : undefined;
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
    void perform(async () =>
      edit(
        await onSave({
          projectId,
          name: name.trim(),
          steps: steps.map((step) => ({ ...step, name: step.name.trim() })),
          ...(original ? { id: original.id, expectedRevision: original.revision } : {}),
        }),
      ),
    );
  }

  function previewSaved() {
    const original = draft?.original;
    if (!original || draft.dirty) return;
    void perform(async () =>
      setPreview(
        await onPreview({
          projectId,
          id: original.id,
          expectedRevision: original.revision,
        }),
      ),
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!locked.current) onOpenChange(next);
      }}
    >
      <DialogPopup data-forge-theme="" className="sm:max-w-2xl">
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
            </form>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
