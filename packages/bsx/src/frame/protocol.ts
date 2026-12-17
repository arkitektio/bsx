/**
 * The bridge between a `<Frame>` and the bundle it runs (`@arkitektio/bsx/frame/protocol`).
 *
 * The host loads the bundle into a sandboxed iframe and, once it loaded, hands it one end of a
 * `MessageChannel` (`connect`, posted to the frame's window). Every other message goes over that
 * channel: props in, events out. The frame never fetches, holds no token and sees no query.
 */

export const FRAME_PROTOCOL = 1;

/** The one message posted to the frame's window: it carries the channel's port. */
export const FRAME_CONNECT = 'blokframe:connect';

/** The host's design tokens a frame may style itself with (CSS custom properties, without `--`). */
export const FRAME_THEME_TOKENS = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'border',
  'input',
  'ring',
  'radius',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
] as const;

export type FrameTheme = {colorScheme: 'light' | 'dark'; tokens: Record<string, string>};

export type FrameConnect = {type: typeof FRAME_CONNECT; protocol: number};

export type FrameHostMessage =
  | {type: 'init'; protocol: number; props: Record<string, unknown>; events: string[]; theme: FrameTheme; travelling: boolean}
  | {type: 'props'; props: Record<string, unknown>}
  | {type: 'events'; events: string[]}
  | {type: 'theme'; theme: FrameTheme}
  | {type: 'travelling'; travelling: boolean};

export type FrameMessage =
  | {type: 'ready'}
  | {type: 'emit'; name: string; payload?: unknown}
  | {type: 'resize'; height: number};

/** The largest event payload a host takes, as JSON. */
export const FRAME_MAX_PAYLOAD = 256 * 1024;

/** The callback prop an event calls: `doThis` is `onDoThis`. */
export const eventProp = (name: string): string => `on${name.charAt(0).toUpperCase()}${name.slice(1)}`;

/** The event a callback prop is called by: `onDoThis` is `doThis`. */
export const eventName = (prop: string): string => `${prop.charAt(2).toLowerCase()}${prop.slice(3)}`;

/** What a frame may load: its own inline code, data and blob images, nothing from anywhere. */
export const FRAME_CSP =
  "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob:; worker-src blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";

const DOCTYPE = /^\s*(?:\uFEFF)?(<!doctype[^>]*>)/i;

/**
 * The bundle as an iframe's `srcdoc`, with `FRAME_CSP` as its first element: before any script
 * of the bundle, so it holds for all of them. A CSP a bundle adds can only narrow it.
 */
export const frameSrcdoc = (html: string): string => {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">`;
  const doctype = DOCTYPE.exec(html);
  return doctype ? `${doctype[1]}${meta}${html.slice(doctype[0].length)}` : `<!doctype html>${meta}${html}`;
};
