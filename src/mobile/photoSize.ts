// How a photo is made small enough to send. The connection takes nothing over 1 MB, and on
// a slow one a big message holds up everything behind it. Pure, so `npm test` can load it.

/** The longest side sent. Claude makes a larger picture this size itself. */
export const MAX_EDGE = 1568;
/** The most base64 characters one photo may take. */
export const MAX_DATA = 450 * 1024;

/** `width` × `height` made to fit in a square of `edge`, never larger than it was. */
export function fitWithin(width: number, height: number, edge: number): [number, number] {
  const scale = Math.min(1, edge / Math.max(width, height, 1));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** Each size and JPEG quality to try, best first. */
const TRIES: [edge: number, quality: number][] = [
  [MAX_EDGE, 0.85],
  [MAX_EDGE, 0.7],
  [1280, 0.7],
  [1024, 0.6],
  [768, 0.5],
];

/** The first try whose data is short enough, or null if none is. */
export function firstThatFits(
  encode: (edge: number, quality: number) => string,
  max = MAX_DATA
): string | null {
  for (const [edge, quality] of TRIES) {
    const data = encode(edge, quality);
    if (data && data.length <= max) return data;
  }
  return null;
}
