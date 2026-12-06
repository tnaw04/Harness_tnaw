import {
  ForgeTeamError,
  type ForgeAssignment,
  type ForgeAssignmentId,
  type ForgeAssignmentReceipt,
  type ForgeAssignInput,
  type ForgeMember,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T } from "gt-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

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
import { Textarea } from "../ui/textarea";
import { ForgePixelSprite } from "./ForgeScene";

export interface ForgeAssignRecipient {
  readonly member: ForgeMember;
  readonly providerLabel: string;
  readonly modelLabel: string;
}

interface ForgeAssignDialogProps {
  readonly recipients: readonly ForgeAssignRecipient[];
  readonly initialMemberId: string;
  readonly workspaceRoot: string;
  readonly initialBrief?: string;
  readonly retryOf?: ForgeAssignmentId;
  readonly assignments?: readonly Pick<
    ForgeAssignment,
    "requestId" | "assignmentId" | "threadId"
  >[];
  readonly onReconcile?: () => void;
  readonly enabled: boolean;
  readonly onClose: () => void;
  readonly onAssign: (input: ForgeAssignInput) => Promise<ForgeAssignmentReceipt>;
  readonly onAccepted: (receipt: ForgeAssignmentReceipt) => void;
}

const isTeamError = Schema.is(ForgeTeamError);

export function ForgeAssignDialog({
  recipients,
  initialMemberId,
  workspaceRoot,
  initialBrief = "",
  retryOf,
  assignments,
  onReconcile,
  enabled,
  onClose,
  onAssign,
  onAccepted,
}: ForgeAssignDialogProps) {
  const [sanctuaryTheme] = useSanctuaryTheme();
  const [memberId, setMemberId] = useState(initialMemberId);
  const [brief, setBrief] = useState(initialBrief);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ForgeTeamError["code"] | "unknown" | null>(null);
  const pending = useRef<{ readonly requestId: string } | null>(null);
  const requests = useRef(
    new Map<string, Pick<ForgeAssignInput, "requestId" | "expectedMemberRevision">>(),
  );
  const recipient = recipients.find((entry) => entry.member.id === memberId);
  const snapshotReceipt = assignments?.find((entry) => entry.requestId === requestId);
  const busy = requestId !== null && snapshotReceipt === undefined;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- accept the server's durable receipt when the assignment RPC reply is unavailable.
  useEffect(() => {
    if (!snapshotReceipt || pending.current?.requestId !== snapshotReceipt.requestId) return;
    pending.current = null;
    onAccepted({ assignmentId: snapshotReceipt.assignmentId, threadId: snapshotReceipt.threadId });
  }, [snapshotReceipt, onAccepted]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- poll for the durable receipt only while this dialog has an in-flight request.
  useEffect(() => {
    if (!busy || !onReconcile) return;
    // An assignment can be durable before its response reaches this window.
    const timer = window.setInterval(onReconcile, 1_500);
    return () => window.clearInterval(timer);
  }, [busy, onReconcile]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = brief.trim();
    if (!enabled || pending.current || text === "" || !recipient) return;
    const { member } = recipient;
    const requestKey = JSON.stringify([member.id, text]);
    const request = requests.current.get(requestKey) ?? {
      requestId: randomUUID(),
      expectedMemberRevision: member.revision,
    };
    requests.current.set(requestKey, request);
    const attempt = { requestId: request.requestId };
    pending.current = attempt;
    setRequestId(attempt.requestId);
    setFailure(null);
    let accepted: ForgeAssignmentReceipt | null = null;
    try {
      accepted = await onAssign({
        projectId: member.projectId,
        memberId: member.id,
        ...request,
        brief: text,
        ...(retryOf === undefined ? {} : { retryOf }),
      });
    } catch (error) {
      if (pending.current === attempt) setFailure(isTeamError(error) ? error.code : "unknown");
    }
    if (pending.current !== attempt) return;
    pending.current = null;
    setRequestId(null);
    if (accepted !== null) onAccepted(accepted);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending.current) onClose();
      }}
    >
      <DialogPopup data-forge-theme="" data-sanctuary-theme={sanctuaryTheme}>
        <DialogHeader>
          <DialogTitle>
            <T>Assign task</T>
          </DialogTitle>
          <DialogDescription>{workspaceRoot}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <form className="space-y-3" onSubmit={(event) => void submit(event)}>
            {retryOf !== undefined ? (
              <label className="block space-y-1">
                <span className="text-sm font-medium">
                  <T>Recipient</T>
                </span>
                <select
                  className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm"
                  disabled={busy}
                  value={recipient?.member.id ?? ""}
                  onChange={(event) => {
                    setMemberId(event.currentTarget.value);
                    setFailure(null);
                  }}
                >
                  <option value="" disabled>
                    <T>Select a bot</T>
                  </option>
                  {recipients.map(({ member }) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {recipient ? (
              <>
                <div className="flex items-center gap-3">
                  <ForgePixelSprite
                    spriteId={recipient.member.spriteId}
                    frame={0}
                    scale={1}
                    sanctuaryTheme={sanctuaryTheme}
                  />
                  <div className="min-w-0">
                    <p className="font-medium">{recipient.member.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {recipient.member.roleLabel} · {recipient.providerLabel} ·{" "}
                      {recipient.modelLabel}
                    </p>
                  </div>
                </div>
                {recipient.member.instructions ? (
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                    {recipient.member.instructions}
                  </p>
                ) : null}
              </>
            ) : null}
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
            {failure !== null || (recipients.length === 0 && enabled) ? (
              <p role="alert" className="text-sm text-destructive-foreground">
                {failure === "revision_conflict" ||
                failure === "member_archived" ||
                recipients.length === 0 ? (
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
              <Button type="submit" disabled={busy || !enabled || !recipient || !brief.trim()}>
                <T>Send task</T>
              </Button>
            </div>
          </form>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
