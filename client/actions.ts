import type { Buttons } from "../shared/buttons";
import { appendBlock, toInlineCode, toQuote } from "./format.ts";

/** What a row's label says after a button ran, and whether the button did what it says. */
export type Outcome = { label: string; ok: boolean };

/** The part of a Paseo composer that Add to chat uses. */
export type Composer = {
  prompt: string;
  setPrompt(text: string): void;
  focus(options?: { selection?: { start: number; end: number } }): Promise<unknown>;
};

export type Deps = {
  /** Copies plain text. Has to start the copy before it returns, so the click's user gesture still counts. */
  copyText(text: string): boolean | Promise<boolean>;
  /** Runs the app's own copy of the selection, which gives Markdown. */
  copyMarkdown(): boolean;
  /** The composer of the focused agent tab, if there is one. */
  composer(): Composer | undefined;
};

const COPIED: Outcome = { label: "Copied", ok: true };
const NOT_COPIED: Outcome = { label: "Copy failed", ok: false };
const NOT_ADDED: Outcome = { label: "Not added", ok: false };

// Not awaited before `run`, so the copy starts in the caller's own turn.
async function copy(run: () => boolean | Promise<boolean>): Promise<Outcome> {
  try {
    if (await run()) return COPIED;
  } catch {}
  return NOT_COPIED;
}

/**
 * Adds `block` to the end of the composer's prompt, after what is already typed there, and puts the cursor
 * after it. False, with the prompt left as it was, when there is no composer or it doesn't take the text.
 */
export function addToPrompt(composer: () => Composer | undefined, block: string): boolean {
  if (!block) return false;
  let target: Composer | undefined;
  let prompt = "";
  try {
    target = composer();
    if (!target) return false;
    prompt = appendBlock(target.prompt, block);
    target.setPrompt(prompt);
  } catch {
    return false;
  }
  // The text is in the prompt by now, so a composer that can't take focus is not a failure.
  try {
    target.focus({ selection: { start: prompt.length, end: prompt.length } }).catch(() => {});
  } catch {}
  return true;
}

const actions: Record<keyof Buttons, (text: string, deps: Deps) => Promise<Outcome>> = {
  text: (text, deps) => copy(() => deps.copyText(text)),
  markdown: (_text, deps) => copy(() => deps.copyMarkdown()),
  code: (text, deps) => copy(() => deps.copyText(toInlineCode(text))),
  quoteCopy: (text, deps) => copy(() => deps.copyText(toQuote(text).trimEnd())),
  addToChat: async (text, deps) => {
    const quote = toQuote(text);
    if (addToPrompt(deps.composer, quote)) return { label: "Added", ok: true };
    // No agent tab to add it to, so the quote goes to the clipboard, and only then is it "Copied instead".
    return (await copy(() => deps.copyText(quote))).ok ? { label: "Copied instead", ok: true } : NOT_ADDED;
  },
};

/**
 * Runs a popup button on `text`, the selection as it is when the button is pressed. Clipboard and prompt
 * calls happen before this returns its promise. With no text left to work on it does nothing and says so.
 */
export function runButton(button: keyof Buttons, text: string, deps: Deps): Promise<Outcome> {
  if (!text.trim()) return Promise.resolve(button === "addToChat" ? NOT_ADDED : NOT_COPIED);
  return actions[button](text, deps).catch(() => (button === "addToChat" ? NOT_ADDED : NOT_COPIED));
}
