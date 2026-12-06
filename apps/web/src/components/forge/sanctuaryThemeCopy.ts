import { useGT } from "gt-react";

import type { SanctuaryThemeId } from "../../hooks/useSanctuaryTheme";
import type { ForgeSpriteId } from "./forgeSceneState";

export interface SanctuaryThemeCopy {
  readonly roomTitle: string;
  readonly roomViewLabel: string;
  readonly canvasAriaLabel: string;
  readonly teamDialogTitle: string;
  readonly teamUpdateError: string;
  readonly noProjectHint: string;
  readonly selectBotPrompt: string;
  readonly dismissErrorLabel: string;
  readonly muteSoundLabel: string;
  readonly enableSoundLabel: string;
  readonly spriteLabels: Readonly<Record<ForgeSpriteId, string>>;
}

export function useSanctuaryThemeOptionLabel(themeId: SanctuaryThemeId): string {
  const gt = useGT();
  return themeId === "elden" ? gt("Roundtable Hold") : gt("Ancient Temple");
}

export function useSanctuaryCopy(themeId: SanctuaryThemeId): SanctuaryThemeCopy {
  const gt = useGT();
  const roomTitle = useSanctuaryThemeOptionLabel(themeId);

  if (themeId === "elden") {
    return {
      roomTitle,
      roomViewLabel: gt("Roundtable", {
        $context: "Short button label for the Roundtable Hold room view",
      }),
      canvasAriaLabel: gt("Roundtable Hold pixel sanctuary scene", {
        $context: "aria label for the Elden Ring pixel art canvas",
      }),
      teamDialogTitle: gt("Roundtable team"),
      teamUpdateError: gt("Could not update the Roundtable team."),
      noProjectHint: gt(
        "Open a project folder to set up your Roundtable Hold team and assign tasks.",
      ),
      selectBotPrompt: gt("Select a bot in the Roundtable Hold"),
      dismissErrorLabel: gt("Dismiss from Grace"),
      muteSoundLabel: gt("Mute Roundtable Hold sound effects", {
        $context: "Roundtable Hold sound toggle",
      }),
      enableSoundLabel: gt("Enable Roundtable Hold sound effects", {
        $context: "Roundtable Hold sound toggle",
      }),
      spriteLabels: {
        iron: gt("Tarnished Knight"),
        copper: gt("Glintstone Mage"),
        crystal: gt("Finger Maiden"),
      },
    };
  }

  return {
    roomTitle,
    roomViewLabel: gt("Temple"),
    canvasAriaLabel: gt("Ancient Temple pixel sanctuary scene", {
      $context: "aria label for the pixel art canvas",
    }),
    teamDialogTitle: gt("Temple team"),
    teamUpdateError: gt("Could not update the Temple team."),
    noProjectHint: gt("Open a project folder to set up your Ancient Temple team and assign tasks."),
    selectBotPrompt: gt("Select a bot in the temple"),
    dismissErrorLabel: gt("Dismiss from shrine"),
    muteSoundLabel: gt("Mute Ancient Temple sound effects", {
      $context: "Ancient Temple sound toggle",
    }),
    enableSoundLabel: gt("Enable Ancient Temple sound effects", {
      $context: "Ancient Temple sound toggle",
    }),
    spriteLabels: {
      iron: gt("Destined One"),
      copper: gt("Taoist Sage"),
      crystal: gt("Alchemist"),
    },
  };
}
