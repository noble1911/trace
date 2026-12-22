import { invoke } from "@tauri-apps/api/core";
import type {
  ImportItem,
  PromptInput,
  Schedule,
  ScheduledPrompt,
  ScheduleRun,
} from "@/domains/schedules/types";
import type { ScratchSession } from "@/domains/sessions/types";
import type { TranscriptItem } from "./transcript";

// Typed wrappers around the scheduled-prompt commands. A run's live terminal,
// input and resize reuse the agent commands (ipc/agent.ts) keyed `sched:<runId>`.

/** Every scheduled prompt, newest first. */
export function listScheduledPrompts(): Promise<ScheduledPrompt[]> {
  return invoke("list_scheduled_prompts");
}

/** Every run across all prompts, newest first. */
export function listScheduleRuns(): Promise<ScheduleRun[]> {
  return invoke("list_schedule_runs");
}

/** Create (no id) or update a prompt. Rejects with a message fit for the form. */
export function saveScheduledPrompt(input: PromptInput): Promise<ScheduledPrompt> {
  return invoke("save_scheduled_prompt", { input });
}

export function setScheduledPromptEnabled(id: string, enabled: boolean): Promise<ScheduledPrompt> {
  return invoke("set_scheduled_prompt_enabled", { id, enabled });
}

/** Delete a prompt, its run history and transcripts, and its worktree. */
export function deleteScheduledPrompt(id: string): Promise<void> {
  return invoke("delete_scheduled_prompt", { id });
}

/** Fire a prompt now; resolves once the run is recorded (it starts in the background). */
export function runScheduledPromptNow(id: string): Promise<ScheduleRun> {
  return invoke("run_scheduled_prompt_now", { id });
}

export function stopScheduledRun(runId: string): Promise<void> {
  return invoke("stop_scheduled_run", { runId });
}

/**
 * Validate a schedule and get its next firings (epoch secs). Rejects with the
 * validation message. Pass the prompt's anchor when previewing an unchanged
 * interval so the preview matches what's saved.
 */
export function previewSchedule(schedule: Schedule, anchorAt?: number): Promise<number[]> {
  return invoke("preview_schedule", { schedule, anchorAt: anchorAt ?? null });
}

/** What a run said and did (`schedule::conversation`). */
export interface RunConversation {
  /** The prompt's worktree, which the conversation's paths are in. */
  cwd: string;
  items: TranscriptItem[];
}

/**
 * A run's turns, read from Claude's conversation file — the readable view. The
 * PTY recording only replays the TUI's last screen. Rejects when Claude no
 * longer has the conversation on disk.
 */
export function runConversation(runId: string): Promise<RunConversation> {
  return invoke("run_conversation", { runId });
}

/** Turn a finished run into an exploratory session resuming its conversation. */
export function continueRunAsSession(runId: string): Promise<ScratchSession> {
  return invoke("continue_run_as_session", { runId });
}

/** Write the chosen prompts to `path` as a shareable file; resolves to how many were written. */
export function exportScheduledPrompts(ids: string[], path: string): Promise<number> {
  return invoke("export_scheduled_prompts", { ids, path });
}

/**
 * Read a shared file for the import preview, each prompt matched to one of your
 * repos. Saves nothing; rejects with a message fit for a toast.
 */
export function readScheduledPromptsFile(path: string): Promise<ImportItem[]> {
  return invoke("read_scheduled_prompts_file", { path });
}

/** Save previewed prompts as new, paused prompts. All or nothing. */
export function importScheduledPrompts(items: ImportItem[]): Promise<ScheduledPrompt[]> {
  return invoke("import_scheduled_prompts", { items });
}
