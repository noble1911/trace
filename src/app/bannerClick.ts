// Whether trace's window coming to the front looks like a click on one of its
// notification banners, rather than a click into the window itself. The
// notification plugin doesn't report clicks, so this is read from where the
// pointer is the moment the window takes focus. A guess, and a cautious one: a
// wrong "yes" yanks the user to another agent mid-task, a wrong "no" only
// leaves them where they were (the alert's toast still has Open, and ⌘⇧N).

/** A rectangle in desktop pixels. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** A display, and its pixels per point. */
export interface Display {
  rect: Rect;
  scale: number;
}

/**
 * Where macOS draws banners: the top-right corner of a display, in points. A bit
 * wider and taller than a banner, so a click on its edge still counts.
 */
const BANNER = { width: 420, height: 160 };

const inside = (p: Point, r: Rect) =>
  p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;

/** The corner of `d` where a banner shows. */
export function bannerZone(d: Display): Rect {
  const width = BANNER.width * d.scale;
  return {
    x: d.rect.x + d.rect.width - width,
    y: d.rect.y,
    width,
    height: BANNER.height * d.scale,
  };
}

/**
 * True unless the pointer was on trace's window, away from every display's
 * banner corner: then the user clicked into trace, and stays where they are.
 */
export function looksLikeBannerClick(cursor: Point, window: Rect, displays: Display[]): boolean {
  if (!inside(cursor, window)) return true;
  return displays.some((d) => inside(cursor, bannerZone(d)));
}
