import type { CopyEvent, CopyTarget } from "../client/clipboard.ts";

type Listener = (event: CopyEvent) => void;

export type FakeDocument = CopyTarget & {
  /** What is on the clipboard, by type. Starts with something the user copied earlier. */
  clipboard: Record<string, string>;
  /** The copy listeners still attached. */
  listeners: Array<{ listener: Listener; capture: boolean }>;
  /** How many times a copy was asked for. */
  copies: number;
  /** How the next copy goes. A test can change it between copies. */
  options: Options;
};

type Options = {
  /** `execCommand` returns false without sending the event. */
  refused?: boolean;
  /** `execCommand` sends the event, then returns false and writes nothing. */
  failed?: boolean;
  /** `execCommand` throws. */
  broken?: boolean;
  /**
   * What the event has for data: none at all, a `setData` that keeps nothing, one that throws, one that keeps
   * other text than it was given, or a `getData` that throws.
   */
  data?: "missing" | "dropped" | "throws" | "altered" | "unreadable";
  /** The app's copy handler, like Paseo's on replies. Without one the browser copies the selection. */
  app?: Listener;
};

export const EARLIER = { "text/plain": "copied earlier" };
export const MARKDOWN = { "text/plain": "**selected** text", "text/html": "<b>selected</b> text" };

/**
 * A stand-in for `document` that runs a copy the way Chromium does. Checked against a real one:
 * - The event goes to capture listeners, then the app's own handler, then bubble listeners.
 * - `execCommand` returns true whenever the event was sent, also when nothing reached the clipboard. It
 *   returns false, and sends no event, when the copy is not allowed (no user gesture).
 * - A listener that throws does not make `execCommand` throw.
 * - A prevented event writes what was set on it, and nothing when nothing was set. An event nobody
 *   prevented copies the selection.
 * - The event's data can be read back while the event is being sent, and reads as empty afterwards.
 */
export function fakeDocument(options: Options = {}): FakeDocument {
  const fake: FakeDocument = {
    clipboard: { ...EARLIER },
    listeners: [],
    copies: 0,
    options,
    addEventListener(_type, listener, capture = false) {
      fake.listeners.push({ listener, capture });
    },
    removeEventListener(_type, listener, capture = false) {
      fake.listeners = fake.listeners.filter((each) => each.listener !== listener || each.capture !== capture);
    },
    execCommand() {
      fake.copies++;
      if (options.broken) throw new Error("execCommand is not supported");
      if (options.refused) return false;
      const data = new Map<string, string>();
      let prevented = false;
      let stopped = false;
      let sent = false;
      const event: CopyEvent = {
        get defaultPrevented() {
          return prevented;
        },
        clipboardData:
          options.data === "missing"
            ? null
            : {
                setData(type, value) {
                  if (options.data === "throws") throw new Error("setData failed");
                  if (options.data === "altered") data.set(type, "other text");
                  else if (options.data !== "dropped") data.set(type, value);
                },
                getData(type) {
                  if (options.data === "unreadable") throw new Error("getData failed");
                  return sent ? "" : (data.get(type) ?? "");
                },
                clearData: (type) => void (type ? data.delete(type) : data.clear()),
              },
        preventDefault: () => void (prevented = true),
        stopImmediatePropagation: () => void (stopped = true),
      };
      const send = (listener: Listener) => {
        if (stopped) return;
        try {
          listener(event);
        } catch {}
      };
      const attached = [...fake.listeners];
      for (const each of attached) if (each.capture) send(each.listener);
      if (options.app) send(options.app);
      for (const each of attached) if (!each.capture) send(each.listener);
      sent = true;
      if (options.failed) return false;
      if (!prevented) fake.clipboard = { "text/plain": "selected text" };
      else if (data.size) fake.clipboard = Object.fromEntries(data);
      return true;
    },
  };
  return fake;
}

/** An app handler that copies the selection as Markdown, as Paseo's does. */
export const markdownHandler: Listener = (event) => {
  event.preventDefault();
  for (const [type, value] of Object.entries(MARKDOWN)) event.clipboardData?.setData(type, value);
};
