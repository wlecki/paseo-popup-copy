// The selection popup is adapted from paseo-chat-polish by Hieu Le (MIT): https://github.com/lthieu96/paseo-chat-polish
import { Platform } from "react-native";
import type { Buttons } from "../shared/buttons";
import { type Composer, type Deps, runButton } from "./actions.ts";
import { type CopyEvent, copyNative, copyText } from "./clipboard.ts";

// The plugin compiles without lib.dom (it also loads on iOS and Android), so the DOM it uses is declared here.
type Rect = { top: number; left: number; bottom: number; width: number; height: number };
type El = {
  style: { setProperty(name: string, value: string): void };
  textContent: string | null;
  parentElement: El | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  closest(selector: string): El | null;
  querySelectorAll(selector: string): Iterable<El>;
  appendChild(child: El): void;
  addEventListener(type: string, listener: (event: Ev) => void): void;
  getBoundingClientRect(): Rect;
  showPopover?(): void;
  remove(): void;
};
type SelNode = { nodeType: number; parentElement: El | null };
type Selected = {
  isCollapsed: boolean;
  rangeCount: number;
  toString(): string;
  getRangeAt(index: 0): {
    startContainer: SelNode;
    endContainer: SelNode;
    commonAncestorContainer: SelNode;
    intersectsNode(node: El): boolean;
    getBoundingClientRect(): Rect;
  };
};
type Ev = CopyEvent & { target: unknown; key?: string; shiftKey?: boolean; button?: number };
type Listener = (event: Ev) => void;
type Target = {
  addEventListener(type: string, listener: Listener, capture?: boolean): void;
  removeEventListener(type: string, listener: Listener, capture?: boolean): void;
};
type Doc = Target & {
  head: El;
  body: El;
  createElement(tag: "style" | "div" | "span" | "button"): El;
  getSelection(): Selected | null;
  execCommand(command: "copy"): boolean;
};

declare const document: Doc;
declare const navigator: { clipboard?: { writeText?(text: string): Promise<void> } } | undefined;
declare function getComputedStyle(el: El): { fontFamily: string; overflowY: string };
declare function setTimeout(cb: () => void, ms: number): number;
declare const innerWidth: number;
declare const innerHeight: number;

const MENU = "data-copy-selection";
// `inset` and `margin` undo what the browser gives a popover, which would centre it on the page.
const MENU_CSS = `
[${MENU}] { position: fixed; inset: auto; margin: 0; z-index: 10000; display: flex; flex-direction: column; gap: 1px; padding: 3px; border: 1px solid var(--colors-border); border-radius: 8px; background-color: var(--colors-surface2); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45); animation: copy-selection-pop 40ms ease-out; }
:root.light [${MENU}] { background-color: var(--colors-surface1); }
[${MENU}] > div { display: flex; align-items: center; gap: 1px; }
[${MENU}] span { min-width: 3.4em; padding: 0 4px 0 7px; color: var(--colors-foreground-muted); font-size: 12px; white-space: nowrap; }
[${MENU}] span[data-failed] { color: var(--colors-destructive, var(--colors-foreground)); }
[${MENU}] button { height: 24px; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; color: var(--colors-foreground); font-family: inherit; font-size: 12px; font-weight: 500; white-space: nowrap; cursor: pointer; }
[${MENU}] button:hover { background-color: color-mix(in srgb, var(--colors-surface2), var(--colors-foreground) 12%); }
[${MENU}] button:focus-visible { outline: 2px solid var(--colors-foreground-muted); outline-offset: -2px; }
@keyframes copy-selection-pop { from { opacity: 0; transform: translateY(2px); } }
`;
const REPLY = '[data-testid="assistant-message"]';
const GAP = 12;
const EDGE = 8;
// Paseo puts typed text in the composer's `prompt` a frame after the key press. Until then a prompt built
// from it would miss the last characters, so right after typing Add to chat copies the quote instead.
const TYPING_MS = 300;
// Each button's label, and its name for screen readers, where "Copy" or "Text" alone says too little.
const ROWS: Array<[title: string, buttons: Array<[key: keyof Buttons, label: string, name: string]>]> = [
  [
    "Copy",
    [
      ["text", "Text", "Copy as text"],
      ["markdown", "Markdown", "Copy as Markdown"],
      ["code", "Code", "Copy as inline code"],
    ],
  ],
  [
    "Quote",
    [
      ["quoteCopy", "Copy", "Copy as quote"],
      ["addToChat", "Add to chat", "Add to chat as quote"],
    ],
  ],
];

/** What one host's copy of the plugin gives the popup. */
export type Host = {
  /** The composer of the focused agent tab, when that agent is on this host. */
  composer: () => Composer | undefined;
  /** The buttons to show, read each time the popup opens. */
  buttons: () => Buttons;
  onShow?: () => void;
};

// Paseo runs the plugin once for each connected host, all in the same page. They share one popup through
// this, or a selection would get a popup from each. Change the key when `Host` or `Shared` changes shape.
const SHARED = Symbol.for("paseo-popup-copy:1");
type Entry = { host: Host; start: () => () => void };
type Shared = { entries: Entry[]; owner?: Entry; stop?: () => void };

/**
 * Selecting text in a reply shows "Copy  Text  Markdown  Code" and "Quote  Copy  Add to chat" above it. Markdown
 * is what Ctrl+C already copies (Paseo's copy handler on replies turns the selection into Markdown), so that
 * button runs a normal copy. Text and Code swap in the rendered text, Code as one inline code span. Quote Copy
 * copies the selection as a blockquote. Add to chat puts the blockquote in the focused agent's prompt, and
 * copies it when there is none. The row's label then says what happened, also when it failed. `buttons` picks
 * which buttons show; a row with none is left out. Returns cleanup.
 */
export function selectionCopyMenu(host: Host): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};
  const scope = globalThis as { [SHARED]?: Shared };
  const shared = (scope[SHARED] ??= { entries: [] });
  const entry: Entry = { host, start: () => mount(() => shared.entries.map((each) => each.host)) };
  shared.entries.push(entry);
  if (!shared.owner) {
    shared.owner = entry;
    shared.stop = entry.start();
  }
  return () => {
    shared.entries = shared.entries.filter((each) => each !== entry);
    if (shared.owner !== entry) return;
    // The popup ran this host's code. Another host that still has the plugin takes over.
    shared.stop?.();
    shared.owner = shared.entries[0];
    shared.stop = shared.owner?.start();
  };
}

function mount(hosts: () => Host[]): () => void {
  const style = document.createElement("style");
  style.textContent = MENU_CSS;
  document.head.appendChild(style);
  let menu: El | undefined;
  // The reply's scroll container. A selection scrolled out of it is out of sight, though still on the page.
  let scroller: El | undefined;
  let scrollerFor: El | undefined;
  let lastTyped = 0;
  // The menu shows what a button did. It then stays for its time without a selection: Add to chat moves
  // focus to the prompt, which takes the selection away at once.
  let done = false;
  let stopped = false;
  const hide = () => {
    menu?.remove();
    menu = scroller = scrollerFor = undefined;
    done = false;
  };
  const inMenu = (target: unknown) => !!menu && !!(target as El | null)?.closest?.(`[${MENU}]`);
  const el = (node: SelNode) => (node.nodeType === 1 ? (node as unknown as El) : node.parentElement);
  // The selection, when it is in a reply or runs across one. Read again on every use, never kept.
  const selected = () => {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    let reply = el(range.startContainer)?.closest(REPLY) ?? el(range.endContainer)?.closest(REPLY);
    if (!reply) {
      for (const each of el(range.commonAncestorContainer)?.querySelectorAll(REPLY) ?? []) {
        if (range.intersectsNode(each)) {
          reply = each;
          break;
        }
      }
    }
    return reply ? { sel, range, reply } : undefined;
  };
  const scrollerOf = (reply: El) => {
    for (let node = reply.parentElement; node; node = node.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
    }
  };
  // Only the host of the focused agent tab has a composer for it.
  const composerOf = (host: Host) => {
    try {
      return host.composer();
    } catch {}
  };
  // Above the part of the selection that shows, or below it when there is no room above, and always on
  // screen. Hidden once the selection is gone or scrolled out of sight.
  const place = () => {
    if (!menu) return;
    const now = selected();
    if (!now) return done ? undefined : hide();
    // The selection can move to a reply in another pane, which scrolls on its own.
    if (scrollerFor !== now.reply) scroller = scrollerOf((scrollerFor = now.reply));
    const box = now.range.getBoundingClientRect();
    const area = scroller?.getBoundingClientRect();
    const top = Math.max(box.top, area?.top ?? 0, 0);
    const bottom = Math.min(box.bottom, area?.bottom ?? innerHeight, innerHeight);
    if (box.height === 0 || top > bottom) return hide();
    const { width, height } = menu.getBoundingClientRect();
    const above = top - height - GAP;
    const y = Math.max(EDGE, Math.min(above < EDGE ? bottom + GAP : above, innerHeight - height - EDGE));
    const x = Math.max(EDGE, Math.min(box.left + box.width / 2 - width / 2, innerWidth - width - EDGE));
    menu.style.setProperty("top", `${Math.round(y)}px`);
    menu.style.setProperty("left", `${Math.round(x)}px`);
  };
  const deps: Deps = {
    copyText: (text) => {
      const clipboard = typeof navigator === "undefined" ? undefined : navigator?.clipboard;
      return copyText(document, text, clipboard?.writeText ? (value) => clipboard.writeText!(value) : undefined);
    },
    copyMarkdown: () => copyNative(document),
    composer: () => {
      if (Date.now() - lastTyped < TYPING_MS) return;
      for (const host of hosts()) {
        const composer = composerOf(host);
        if (composer) return composer;
      }
    },
  };
  const show = () => {
    hide();
    if (stopped) return;
    const now = selected();
    if (!now || !now.sel.toString().trim()) return;
    // The reply's DOM does not say which host it is from, so the host of the focused agent tab decides.
    const all = hosts();
    const host = all.find(composerOf) ?? all[0];
    if (!host) return;
    host.onShow?.();
    // Buttons switched off in settings are left out, and so is a row with none left.
    const on = host.buttons();
    const rows = ROWS.map(([title, buttons]) => [title, buttons.filter(([key]) => on[key])] as const).filter(
      ([, buttons]) => buttons.length,
    );
    if (!rows.length) return;
    const m = (menu = document.createElement("div"));
    // Counts presses, so only the last one sets the label and the time the menu closes.
    let presses = 0;
    m.setAttribute(MENU, "");
    m.setAttribute("role", "group");
    m.setAttribute("aria-label", "Copy selection");
    // The menu sits outside #root, where Paseo sets its UI font.
    m.style.setProperty("font-family", getComputedStyle(now.reply).fontFamily);
    // Pressing a button would otherwise clear the selection before it copies.
    m.addEventListener("mousedown", (event) => event.preventDefault());
    for (const [title, buttons] of rows) {
      const row = document.createElement("div");
      const lead = document.createElement("span");
      lead.textContent = title;
      // A screen reader reads it out when it changes to what the button did.
      lead.setAttribute("role", "status");
      row.appendChild(lead);
      for (const [key, label, name] of buttons) {
        const button = document.createElement("button");
        button.textContent = label;
        button.setAttribute("type", "button");
        button.setAttribute("aria-label", name);
        button.addEventListener("click", () => {
          // The selection as it is now, not as it was when the popup opened: it may have changed or gone.
          const text = selected()?.sel.toString() ?? "";
          const press = ++presses;
          void runButton(key, text, deps).then((outcome) => {
            if (menu !== m || press !== presses) return;
            lead.textContent = outcome.label;
            done = true;
            if (outcome.ok) lead.removeAttribute("data-failed");
            else lead.setAttribute("data-failed", "");
            place();
            // A failure stays a little longer, so it can be read.
            setTimeout(() => menu === m && press === presses && hide(), outcome.ok ? 700 : 1800);
          });
        });
        row.appendChild(button);
      }
      m.appendChild(row);
    }
    // As an open popover the menu is on top of everything, and Paseo leaves Escape to it. Without that,
    // Escape closes the menu and also interrupts the running agent.
    m.setAttribute("popover", "manual");
    document.body.appendChild(m);
    try {
      m.showPopover?.();
    } catch {}
    place();
  };
  // Only the main button selects. A right click opens Paseo's own menu, and the popup would cover it.
  const onUp: Listener = (event) => void (event.button || inMenu(event.target) || setTimeout(show, 0));
  const onDown: Listener = (event) => void (inMenu(event.target) || hide());
  const onKey: Listener = (event) => {
    if (event.key === "Escape") return hide();
    if (inMenu(event.target)) return;
    // Shift grows the selection. Any other key may have taken the reply away, such as a switch of tabs.
    if (event.shiftKey) setTimeout(show, 0);
    else if (menu) setTimeout(place, 0);
  };
  // Reading the selection forces a style and layout pass, so `place` only does it while the menu is up.
  const events: Array<[Target, string, Listener, boolean]> = [
    [document, "mouseup", onUp, false],
    [document, "mousedown", onDown, false],
    [document, "keyup", onKey, false],
    [document, "contextmenu", hide, false],
    [document, "input", () => void (lastTyped = Date.now()), true],
    [document, "selectionchange", place, false],
    [document, "scroll", place, true],
    [globalThis as unknown as Target, "resize", place, false],
  ];
  for (const [target, type, listener, capture] of events) target.addEventListener(type, listener, capture);
  return () => {
    // A selection made just before this can still have a `show` waiting on its timer.
    stopped = true;
    for (const [target, type, listener, capture] of events) target.removeEventListener(type, listener, capture);
    hide();
    style.remove();
  };
}
