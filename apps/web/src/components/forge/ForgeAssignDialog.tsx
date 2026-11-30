import {
  ForgeTeamError,
  type ForgeAssignmentId,
  type ForgeAssignmentReceipt,
  type ForgeAssignInput,
  type ForgeMember,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T } from "gt-react";
import { type FormEvent, useRef, useState } from "react";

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
import { Textarea } from "../ui/textarea";
import { ForgePixelSprite } from "./ForgeScene";

interface ForgeAssignDialogProps {
  readonly member: ForgeMember;
  readonly providerLabel: string;
  readonly modelLabel: string;
  readonly workspaceRoot: string;
  readonly initialBrief?: string;
  readonly retryOf?: ForgeAssignmentId;
  readonly enabled: boolean;
  readonly onClose: () => void;
  readonly onAssign: (input: ForgeAssignInput) => Promise<ForgeAssignmentReceipt>;
  readonly onAccepted: (receipt: ForgeAssignmentReceipt) => void;
}

const isTeamError = Schema.is(ForgeTeamError);

export function ForgeAssignDialog({
  member,
  providerLabel,
  modelLabel,
  workspaceRoot,
  initialBrief = "",
  retryOf,
  enabled,
  onClose,
  onAssign,
  onAccepted,
}: ForgeAssignDialogProps) {
  const [brief, setBrief] = useState(initialBrief);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ForgeTeamError["code"] | "unknown" | null>(null);
  const pending = useRef(false);
  const submission = useRef<{ brief: string; id: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = brief.trim();
    if (!enabled || pending.current || text === "") return;
    const draft =
      submission.current?.brief === text ? submission.current : { brief: text, id: randomUUID() };
    submission.current = draft;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    let accepted: ForgeAssignmentReceipt | null = null;
    try {
      accepted = await onAssign({
        projectId: member.projectId,
        memberId: member.id,
        expectedMemberRevision: member.revision,
        requestId: draft.id,
        brief: draft.brief,
        ...(retryOf === undefined ? {} : { retryOf }),
      });
    } catch (error) {
      setFailure(isTeamError(error) ? error.code : "unknown");
    }
    pending.current = false;
    setBusy(false);
    if (accepted !== null) onAccepted(accepted);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending.current) onClose();
      }}
    >
      <DialogPopup data-forge-theme="">
        <DialogHeader>
          <DialogTitle>
            <T>Assign task</T>
          </DialogTitle>
          <DialogDescription>{workspaceRoot}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex items-center gap-3">
            <ForgePixelSprite spriteId={member.spriteId} frame={0} scale={1} />
            <div className="min-w-0">
              <p className="font-medium">{member.name}</p>
              <p className="text-sm text-muted-foreground">
                {member.roleLabel} · {providerLabel} · {modelLabel}
              </p>
            </div>
          </div>
          {member.instructions ? (
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">
              {member.instructions}
            </p>
          ) : null}
          <form className="space-y-3" onSubmit={(event) => void submit(event)}>
            <label className="block space-y-1">
              <span className="text-sm font-medium">
                <T>Task brief</T>
              </span>
              <Textarea
                required
                maxLength={8000}
                disabled={busy}
                value={brief}
                onChange={(event) => setBrief(event.currentTarget.value)}
              />
            </label>
            {failure !== null ? (
              <p role="alert" className="text-sm text-destructive-foreground">
                {failure === "revision_conflict" || failure === "member_archived" ? (
                  <T>The bot configuration changed. Reopen the task to use the current settings.</T>
                ) : failure === "model_unavailable" ? (
                  <T>The selected provider or model is unavailable.</T>
                ) : (
                  <T>Could not confirm the task. Send the same brief again to retry.</T>
                )}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
                <T>Cancel</T>
              </Button>
              <Button type="submit" disabled={busy || !enabled || !brief.trim()}>
                <T>Send task</T>
              </Button>
            </div>
          </form>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
