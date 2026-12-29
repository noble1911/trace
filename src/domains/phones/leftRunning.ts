// A turn that ends while a dev server or a monitor still runs is finished as far as a
// person is concerned, and a phone says so. Pure, so it's tested.

/** Longest a task's name may be in an alert. */
const NAME_CHARS = 60;
const NAMED = 2;

/**
 * Whether an agent's quiet spell with work still pending is news for a phone: only shells
 * and monitors are left (`left` is null when something will wake the agent, or it isn't
 * known), somebody gave it that work, and the phones haven't heard about this turn.
 */
export function isFinishedForPhones(
  left: readonly string[] | null | undefined,
  isArmed: boolean,
  wasTold: boolean
): boolean {
  return !!left && left.length > 0 && isArmed && !wasTold;
}

function nameOf(task: string): string {
  const name = task.trim().replace(/\s+/g, " ");
  return name.length > NAME_CHARS ? `${name.slice(0, NAME_CHARS - 1).trimEnd()}…` : name;
}

/** What an alert says about the tasks still running (their names, blank if unnamed). */
export function stillRunning(tasks: readonly string[]): string | null {
  if (tasks.length === 0) return null;
  const names = tasks.map(nameOf).filter(Boolean);
  if (names.length === 0) return "Still running something in the background.";
  const more = tasks.length - Math.min(names.length, NAMED);
  const shown = names.slice(0, NAMED).join(", ");
  return `Still running in the background: ${shown}${more > 0 ? ` and ${more} more` : ""}`;
}
