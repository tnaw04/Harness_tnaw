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
        `Server Harness ở ${error.baseDir} đã dừng. Chạy lại lệnh để kết nối.`,
        `The Harness server at ${error.baseDir} has stopped. Run the command again to reconnect.`,
      ),
    );
  }
  if (isProjectNotFound(error)) {
    return Console.error(
      cliText(
        language,
        "Không tìm thấy dự án. Hãy vào một repo Git hoặc dùng --project để chọn dự án.",
        "Project not found. Change to a Git repository or select a project with --project.",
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
