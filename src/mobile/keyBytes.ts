// The keys a phone's keyboard lacks, as the bytes a terminal sends for them.

const PLAIN = { esc: "\x1b", tab: "\t", enter: "\r", ctrlC: "\x03" } as const;
const ARROWS = { up: "A", down: "B", right: "C", left: "D" } as const;

export type TerminalKey = keyof typeof PLAIN | keyof typeof ARROWS;

const isArrow = (key: TerminalKey): key is keyof typeof ARROWS => key in ARROWS;

/** `isAppCursor`: the program asked for arrows in their other form (DECCKM). */
export function keyBytes(key: TerminalKey, isAppCursor: boolean): string {
  if (isArrow(key)) return `\x1b${isAppCursor ? "O" : "["}${ARROWS[key]}`;
  return PLAIN[key];
}
