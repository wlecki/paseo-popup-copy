// Copying through the browser's copy event. The document is passed in, so tests can run this without a DOM.

export type CopyEvent = {
  defaultPrevented?: boolean;
  clipboardData?: {
    setData(type: string, data: string): void;
    getData?(type: string): string;
    clearData?(type?: string): void;
  } | null;
  preventDefault(): void;
  stopImmediatePropagation(): void;
};
type CopyListener = (event: CopyEvent) => void;
/** The part of `document` that a copy uses. */
export type CopyTarget = {
  addEventListener(type: "copy", listener: CopyListener, capture?: boolean): void;
  removeEventListener(type: "copy", listener: CopyListener, capture?: boolean): void;
  execCommand(command: "copy"): boolean;
};

/**
 * Puts `text` on the clipboard as plain text, in place of what the app would copy for the selection.
 * `execCommand` runs the copy inside the click's user gesture and keeps the selection; the capture listener
 * runs before the app's own copy handler and takes the event from it.
 *
 * True only when the event took the text and gave the same text back. `execCommand` alone doesn't say that:
 * it returns true whenever the event was sent, also when no listener put anything on the clipboard.
 */
export function copyPlain(target: CopyTarget, text: string): boolean {
  if (!text) return false;
  let taken = false;
  const swap: CopyListener = (event) => {
    // Taken even when the text can't be set, so a failed copy leaves the clipboard as it was.
    event.preventDefault();
    event.stopImmediatePropagation();
    const data = event.clipboardData;
    if (!data) return;
    // A listener that ran earlier may have put its own formats in, such as HTML, and a paste could pick those.
    try {
      data.clearData?.();
    } catch {}
    data.setData("text/plain", text);
    taken = data.getData?.("text/plain") === text;
  };
  target.addEventListener("copy", swap, true);
  try {
    return target.execCommand("copy") === true && taken;
  } catch {
    return false;
  } finally {
    // A listener left behind would replace every later copy, Ctrl+C included.
    target.removeEventListener("copy", swap, true);
  }
}

/**
 * Runs a normal copy of the selection, the same as Ctrl+C, so the app's own handler decides what is copied.
 * True only when the event was seen to copy something: either nobody took it, which is the browser's own
 * copy of the selection, or a handler took it and left plain text in it. A copy that was refused, or an event
 * that never got here because a listener stopped it, counts as not copied.
 */
export function copyNative(target: CopyTarget): boolean {
  let copied = false;
  // On the way back up, after the app's handler, while the event's data can still be read.
  const check: CopyListener = (event) => {
    copied = !event.defaultPrevented || !!event.clipboardData?.getData?.("text/plain");
  };
  target.addEventListener("copy", check, false);
  try {
    return target.execCommand("copy") === true && copied;
  } catch {
    return false;
  } finally {
    target.removeEventListener("copy", check, false);
  }
}

/**
 * Copies `text` as plain text: through the copy event, and when that fails through `writeText` (the async
 * Clipboard API, where the page has it). Both start before this returns, so the click's user gesture counts.
 */
export function copyText(
  target: CopyTarget,
  text: string,
  writeText?: (text: string) => Promise<unknown>,
): boolean | Promise<boolean> {
  if (!text) return false;
  if (copyPlain(target, text)) return true;
  if (!writeText) return false;
  try {
    return writeText(text).then(
      () => true,
      () => false,
    );
  } catch {
    return false;
  }
}
