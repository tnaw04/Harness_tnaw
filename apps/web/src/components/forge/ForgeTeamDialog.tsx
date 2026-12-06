import {
  ForgeTeamError,
  type EnvironmentId,
  type ForgeArchiveMemberInput,
  type ForgeMember,
  type ForgeUpsertMemberInput,
  type ProjectId,
  type ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { ArchiveIcon, PencilIcon, PlusIcon } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";

import { useSanctuaryTheme } from "../../hooks/useSanctuaryTheme";
import { formatProviderDriverKindLabel } from "../../providerModels";
import { useProviderWorkspaceSnapshotRefresh } from "../chat/useProviderWorkspaceSnapshotRefresh";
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
import { ForgePixelSprite } from "./ForgeScene";
import { useSanctuaryCopy } from "./sanctuaryThemeCopy";

interface ForgeTeamDialogProps {
  readonly open: boolean;
  readonly projectId: ProjectId;
  readonly environment?: { readonly id: EnvironmentId; readonly workspaceRoot: string };
  readonly members: readonly ForgeMember[];
  readonly providers: readonly ServerProvider[];
  readonly canEdit: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSave: (input: ForgeUpsertMemberInput) => Promise<ForgeMember>;
  readonly onArchive: (input: ForgeArchiveMemberInput) => Promise<ForgeMember>;
  readonly onOpenProviders: (instanceId?: ProviderInstanceId) => void;
}

interface MemberDraft {
  readonly original: ForgeMember | null;
  readonly name: string;
  readonly roleLabel: string;
  readonly instructions: string;
  readonly spriteId: ForgeMember["spriteId"];
  readonly instanceId: string;
  readonly model: string;
}

function toDraft(original: ForgeMember | null): MemberDraft {
  return {
    original,
    name: original?.name ?? "",
    roleLabel: original?.roleLabel ?? "",
    instructions: original?.instructions ?? "",
    spriteId: original?.spriteId ?? "iron",
    instanceId: original?.modelSelection.instanceId ?? "",
    model: original?.modelSelection.model ?? "",
  };
}

const selectClass = "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm";
const isForgeTeamError = Schema.is(ForgeTeamError);

export function ForgeTeamDialog({
  open,
  projectId,
  environment,
  members,
  providers,
  canEdit,
  onOpenChange,
  onSave,
  onArchive,
  onOpenProviders,
}: ForgeTeamDialogProps) {
  const gt = useGT();
  const [sanctuaryTheme] = useSanctuaryTheme();
  const copy = useSanctuaryCopy(sanctuaryTheme);
  const [draft, setDraft] = useState<MemberDraft | null>(null);
  const [failure, setFailure] = useState<ForgeTeamError | "unknown" | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const active = members.filter((member) => member.archivedAt === null);
  const selected = providers.find((provider) => provider.instanceId === draft?.instanceId);
  const { scanning } = useProviderWorkspaceSnapshotRefresh({
    environmentId: open ? (environment?.id ?? null) : null,
    gitCwd: environment?.workspaceRoot ?? null,
    instanceId: selected?.instanceId,
  });
  const modelAvailable = selected?.models.some((entry) => entry.slug === draft?.model) ?? false;
  const conflict =
    failure && failure !== "unknown" && failure.code === "revision_conflict"
      ? failure.currentMember
      : undefined;
  const archivedElsewhere =
    failure !== null &&
    failure !== "unknown" &&
    (failure.code === "member_archived" || conflict?.archivedAt != null);

  function edit(member: ForgeMember | null) {
    setFailure(null);
    setDraft(toDraft(member));
  }

  async function mutate(action: () => Promise<ForgeMember>) {
    if (!canEdit || archivedElsewhere || lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await action();
      setDraft(null);
    } catch (error) {
      setFailure(isForgeTeamError(error) ? error : "unknown");
    }
    lock.current = false;
    setBusy(false);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !selected || !modelAvailable || !draft.name.trim() || !draft.roleLabel.trim())
      return;
    const original = draft.original;
    const modelSelection =
      original?.modelSelection.instanceId === selected.instanceId &&
      original.modelSelection.model === draft.model
        ? original.modelSelection
        : { instanceId: selected.instanceId, model: draft.model };
    void mutate(() =>
      onSave({
        projectId,
        name: draft.name.trim(),
        roleLabel: draft.roleLabel.trim(),
        instructions: draft.instructions,
        spriteId: draft.spriteId,
        modelSelection,
        ...(original ? { id: original.id, expectedRevision: original.revision } : {}),
      }),
    );
  }

  function handleOpenChange(next: boolean) {
    if (lock.current) return;
    if (!next) {
      setDraft(null);
      setFailure(null);
    }
    onOpenChange(next);
  }

  const canSave =
    canEdit &&
    !busy &&
    !archivedElsewhere &&
    draft !== null &&
    modelAvailable &&
    draft.name.trim() !== "" &&
    draft.roleLabel.trim() !== "";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup data-forge-theme="" data-sanctuary-theme={sanctuaryTheme}>
        <DialogHeader>
          <DialogTitle>{copy.teamDialogTitle}</DialogTitle>
          <DialogDescription>
            <T>Set the CLI, model and role of each bot in this project.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {active.length > 0 ? (
            <ul className="space-y-2">
              {active.map((member) => (
                <li
                  key={member.id}
                  className="flex min-w-0 items-center gap-2 rounded-md border border-border p-2"
                >
                  <ForgePixelSprite
                    spriteId={member.spriteId}
                    frame={0}
                    scale={1}
                    sanctuaryTheme={sanctuaryTheme}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{member.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {member.roleLabel}
                    </span>
                  </span>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={!canEdit || busy}
                    aria-label={gt("Edit {name}", { name: member.name })}
                    onClick={() => edit(member)}
                  >
                    <PencilIcon />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {draft === null ? (
            <Button size="sm" disabled={!canEdit || busy} onClick={() => edit(null)}>
              <PlusIcon />
              <T>Add bot</T>
            </Button>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {providers.length === 0 ? (
              <p>
                <T>Connect a provider and load its models to add a bot.</T>
              </p>
            ) : null}
            <Button
              size="xs"
              variant="outline"
              onClick={() => onOpenProviders(selected?.instanceId)}
            >
              <T>Provider settings</T>
            </Button>
          </div>
          {failure !== null ? (
            <div role="alert" className="space-y-2 text-sm text-destructive-foreground">
              {archivedElsewhere ? (
                <p>
                  <T>This bot was archived in another window.</T>
                </p>
              ) : conflict ? (
                <>
                  <p>
                    <T>This bot changed in another window. Your draft is still here.</T>
                  </p>
                  <Button size="xs" variant="outline" onClick={() => edit(conflict)}>
                    <T>Load latest version</T>
                  </Button>
                </>
              ) : failure !== "unknown" && failure.code === "model_unavailable" ? (
                <p>
                  <T>The selected provider or model is unavailable.</T>
                </p>
              ) : (
                <p>{copy.teamUpdateError}</p>
              )}
            </div>
          ) : null}
          {draft ? (
            <form className="space-y-3 border-t border-border pt-3" onSubmit={save}>
              <fieldset
                disabled={!canEdit || busy}
                className="grid min-w-0 grid-cols-2 gap-3 text-sm"
              >
                <label className="space-y-1">
                  <span>
                    <T>Bot name</T>
                  </span>
                  <Input
                    required
                    maxLength={60}
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span>
                    <T>Role</T>
                  </span>
                  <Input
                    required
                    maxLength={60}
                    value={draft.roleLabel}
                    onChange={(event) =>
                      setDraft({ ...draft, roleLabel: event.currentTarget.value })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span>
                    <T>Provider</T>
                  </span>
                  <select
                    required
                    className={selectClass}
                    value={selected?.instanceId ?? ""}
                    onChange={(event) =>
                      setDraft({ ...draft, instanceId: event.currentTarget.value, model: "" })
                    }
                  >
                    <option value="" disabled>
                      <T>Select a CLI</T>
                    </option>
                    {providers.map((provider) => (
                      <option key={provider.instanceId} value={provider.instanceId}>
                        {provider.displayName ?? formatProviderDriverKindLabel(provider.driver)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span>
                    <T>Model</T>
                  </span>
                  <select
                    required
                    disabled={!selected}
                    className={selectClass}
                    value={modelAvailable ? draft.model : ""}
                    onChange={(event) => setDraft({ ...draft, model: event.currentTarget.value })}
                  >
                    <option value="" disabled>
                      {scanning ? <T>Loading workspace models</T> : <T>Select a model</T>}
                    </option>
                    {selected?.models.map((model) => (
                      <option key={model.slug} value={model.slug}>
                        {model.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="col-span-2 space-y-1">
                  <span>
                    <T>Role instructions</T>
                  </span>
                  <Textarea
                    maxLength={4000}
                    value={draft.instructions}
                    onChange={(event) =>
                      setDraft({ ...draft, instructions: event.currentTarget.value })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span>
                    <T>Sprite</T>
                  </span>
                  <select
                    className={selectClass}
                    value={draft.spriteId}
                    onChange={(event) => {
                      const spriteId = event.currentTarget.value;
                      if (spriteId === "iron" || spriteId === "copper" || spriteId === "crystal") {
                        setDraft({ ...draft, spriteId });
                      }
                    }}
                  >
                    <option value="iron">{copy.spriteLabels.iron}</option>
                    <option value="copper">{copy.spriteLabels.copper}</option>
                    <option value="crystal">{copy.spriteLabels.crystal}</option>
                  </select>
                </label>
                <div className="flex items-end">
                  <ForgePixelSprite
                    spriteId={draft.spriteId}
                    frame={0}
                    scale={1}
                    sanctuaryTheme={sanctuaryTheme}
                  />
                </div>
              </fieldset>
              {draft.original && !modelAvailable ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => onOpenProviders(draft.original?.modelSelection.instanceId)}
                >
                  <T>Fix connection</T>
                </Button>
              ) : null}
              <div className="flex flex-wrap justify-end gap-2">
                {draft.original ? (
                  <Button
                    size="sm"
                    variant="destructive-outline"
                    disabled={!canEdit || busy || archivedElsewhere}
                    onClick={() => {
                      if (!draft.original) return;
                      const { id, revision } = draft.original;
                      void mutate(() => onArchive({ projectId, id, expectedRevision: revision }));
                    }}
                  >
                    <ArchiveIcon />
                    <T>Archive bot</T>
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
                  <T>Cancel</T>
                </Button>
                <Button size="sm" type="submit" disabled={!canSave}>
                  <T>Save bot</T>
                </Button>
              </div>
            </form>
          ) : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
