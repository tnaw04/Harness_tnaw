import * as Console from "effect/Console";
import * as Schema from "effect/Schema";

import {
  ThreadNeedsInputError,
  ThreadProjectNotFoundError,
  ThreadServerNotRunningError,
} from "./thread.ts";

export type HarnessLanguage = "vi" | "en";

export function cliText(language: HarnessLanguage, vietnamese: string, english: string): string {
  return language === "vi" ? vietnamese : english;
}

const isServerNotRunning = Schema.is(ThreadServerNotRunningError);
const isProjectNotFound = Schema.is(ThreadProjectNotFoundError);
const isNeedsInput = Schema.is(ThreadNeedsInputError);

export function reportHarnessError(error: unknown, language: HarnessLanguage) {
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
