import assert from "node:assert/strict";
import { test } from "node:test";
import { copyNative, copyPlain, copyText } from "../client/clipboard.ts";
import { EARLIER, MARKDOWN, fakeDocument, markdownHandler } from "./fake-document.ts";

test("copies plain text in place of the app's Markdown", () => {
  const doc = fakeDocument({ app: markdownHandler });
  assert.equal(copyPlain(doc, "selected text"), true);
  assert.deepEqual(doc.clipboard, { "text/plain": "selected text" });
  assert.deepEqual(doc.listeners, []);
});

test("reports a refused copy and leaves the clipboard alone", () => {
  const doc = fakeDocument({ refused: true, app: markdownHandler });
  assert.equal(copyPlain(doc, "selected text"), false);
  assert.deepEqual(doc.clipboard, EARLIER);
  assert.deepEqual(doc.listeners, []);
});

test("reports a copy command that throws", () => {
  const doc = fakeDocument({ broken: true });
  assert.equal(copyPlain(doc, "selected text"), false);
  assert.deepEqual(doc.clipboard, EARLIER);
  assert.deepEqual(doc.listeners, []);
});

for (const data of ["missing", "dropped", "throws", "unreadable"] as const) {
  test(`reports a copy event whose data is ${data}`, () => {
    const doc = fakeDocument({ data, app: markdownHandler });
    // The copy command itself says it worked.
    assert.equal(copyPlain(doc, "selected text"), false);
    // The app's Markdown is not copied in its place. Text that can't be read back was still set.
    assert.deepEqual(doc.clipboard, data === "unreadable" ? { "text/plain": "selected text" } : EARLIER);
    assert.deepEqual(doc.listeners, []);
  });
}

test("reports a copy event that kept other text than it was given", () => {
  const doc = fakeDocument({ data: "altered" });
  assert.equal(copyPlain(doc, "selected text"), false);
  assert.deepEqual(doc.listeners, []);
});

test("reports a copy command that sent the event and then failed", () => {
  // The listener took the text, so only the command's answer says it failed.
  const doc = fakeDocument({ failed: true, app: markdownHandler });
  assert.equal(copyPlain(doc, "selected text"), false);
  assert.equal(copyNative(doc), false);
  assert.deepEqual(doc.clipboard, EARLIER);
  assert.deepEqual(doc.listeners, []);
});

test("leaves no other format from a listener that ran first", () => {
  const doc = fakeDocument({ app: markdownHandler });
  const first = (event: Parameters<typeof markdownHandler>[0]) =>
    event.clipboardData?.setData("text/html", "<b>from another listener</b>");
  doc.addEventListener("copy", first, true);
  assert.equal(copyPlain(doc, "selected text"), true);
  assert.deepEqual(doc.clipboard, { "text/plain": "selected text" });
});

test("reports a copy event that another listener took first", () => {
  const doc = fakeDocument({ app: markdownHandler });
  doc.addEventListener("copy", (event) => event.stopImmediatePropagation(), true);
  assert.equal(copyPlain(doc, "selected text"), false);
  assert.equal(doc.listeners.length, 1);
});

test("copies nothing for empty text", () => {
  const doc = fakeDocument();
  assert.equal(copyPlain(doc, ""), false);
  assert.equal(doc.copies, 0);
  assert.deepEqual(doc.clipboard, EARLIER);
});

test("a later Ctrl+C still gives the app's Markdown", () => {
  const doc = fakeDocument({ app: markdownHandler });
  copyPlain(doc, "selected text");
  doc.execCommand("copy");
  assert.deepEqual(doc.clipboard, MARKDOWN);

  const failing = fakeDocument({ data: "throws", app: markdownHandler });
  copyPlain(failing, "selected text");
  failing.options.data = undefined;
  failing.execCommand("copy");
  assert.deepEqual(failing.clipboard, MARKDOWN);
});

test("copies Markdown through the app's own handler", () => {
  const doc = fakeDocument({ app: markdownHandler });
  assert.equal(copyNative(doc), true);
  assert.deepEqual(doc.clipboard, MARKDOWN);
  assert.deepEqual(doc.listeners, []);
});

test("counts the browser's own copy of the selection as copied", () => {
  const doc = fakeDocument();
  assert.equal(copyNative(doc), true);
  assert.deepEqual(doc.clipboard, { "text/plain": "selected text" });
});

test("reports a handler that took the copy and left no text", () => {
  const doc = fakeDocument({ app: (event) => event.preventDefault() });
  assert.equal(copyNative(doc), false);
  assert.deepEqual(doc.clipboard, EARLIER);
  assert.deepEqual(doc.listeners, []);
});

test("reports a Markdown copy it could not see", () => {
  // A listener took the event, set nothing and stopped it before it got back to the document.
  const stopped = fakeDocument({
    app: (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    },
  });
  assert.equal(copyNative(stopped), false);
  assert.deepEqual(stopped.clipboard, EARLIER);
  assert.deepEqual(stopped.listeners, []);

  const unreadable = fakeDocument({ data: "unreadable", app: markdownHandler });
  assert.equal(copyNative(unreadable), false);
  assert.deepEqual(unreadable.listeners, []);
});

test("reports a refused or throwing Markdown copy", () => {
  for (const doc of [fakeDocument({ refused: true }), fakeDocument({ broken: true })]) {
    assert.equal(copyNative(doc), false);
    assert.deepEqual(doc.clipboard, EARLIER);
    assert.deepEqual(doc.listeners, []);
  }
});

test("does not use the Clipboard API when the copy event worked", async () => {
  const doc = fakeDocument();
  const written: string[] = [];
  assert.equal(await copyText(doc, "selected text", async (text) => void written.push(text)), true);
  assert.deepEqual(written, []);
});

test("falls back to the Clipboard API, started in the same turn", async () => {
  const doc = fakeDocument({ refused: true });
  const written: string[] = [];
  const result = copyText(doc, "selected text", async (text) => void written.push(text));
  // Before anything is awaited, so the click's user gesture still counts.
  assert.deepEqual(written, ["selected text"]);
  assert.equal(await result, true);
});

test("reports a copy that fails both ways", async () => {
  const doc = fakeDocument({ refused: true });
  assert.equal(await copyText(doc, "selected text"), false);
  assert.equal(await copyText(doc, "selected text", () => Promise.reject(new Error("denied"))), false);
  assert.equal(
    await copyText(doc, "selected text", () => {
      throw new Error("not allowed");
    }),
    false,
  );
  assert.equal(await copyText(doc, ""), false);
  assert.deepEqual(doc.listeners, []);
});
