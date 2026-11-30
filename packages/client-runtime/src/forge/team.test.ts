import { ForgeMemberId, ProjectId, ProviderInstanceId, type ForgeMember } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mergeForgeMembers } from "./team.ts";

const member: ForgeMember = {
  id: ForgeMemberId.make("installer"),
  projectId: ProjectId.make("test-project"),
  name: "Installer",
  roleLabel: "Setup",
  instructions: "",
  spriteId: "iron",
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  revision: 1,
  archivedAt: null,
};

it("keeps acknowledged changes visible through stale or failed roster reloads", () => {
  const changed = { ...member, roleLabel: "Check", revision: 2 };
  const archived = { ...changed, revision: 3, archivedAt: "2026-11-30T10:00:00Z" };

  expect(mergeForgeMembers([], [changed])).toEqual([changed]);
  expect(mergeForgeMembers([member], [changed])).toEqual([changed]);
  expect(mergeForgeMembers([changed], [archived])).toEqual([archived]);
  expect(mergeForgeMembers([archived], [changed])).toEqual([archived]);
});
