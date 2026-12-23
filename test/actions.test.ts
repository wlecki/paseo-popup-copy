import assert from "node:assert/strict";
import { test } from "node:test";
import { type Composer, type Deps, addToPrompt, runButton } from "../client/actions.ts";
import { copyNative, copyText } from "../client/clipboard.ts";
import { EARLIER, MARKDOWN, fakeDocument, markdownHandler } from "./fake-document.ts";

/** A composer holding `draft`, the text the user typed so far. */
function fakeComposer(draft: string, options: { locked?: boolean; focus?: "rejects" | "throws" } = {}) {
  const fake = {
    prompt: draft,
    cursor: undefined as number | undefined,
    setPrompt(text: string) {
      if (options.locked) throw new Error("The composer is locked while the agent is being created.");
      fake.prompt = text;
    },
    focus(focus?: { selection?: { start: number; end: number } }) {
      if (options.focus === "throws") throw new Error("The composer is not on screen.");
      if (options.focus === "rejects") return Promise.reject(new Error("The input refused focus."));
      fake.cursor = focus?.selection?.end;
      return Promise.resolve();
    },
  };
  return fake;
}

/** The popup's dependencies over a fake document, with what each was asked to do. */
function fakeDeps(options: { composer?: Composer; doc?: ReturnType<typeof fakeDocument> } = {}) {
  const doc = options.doc ?? fakeDocument({ app: markdownHandler });
  const deps: Deps = {
    copyText: (text) => copyText(doc, text),
    copyMarkdown: () => copyNative(doc),
    composer: () => options.composer,
  };
  return { doc, deps };
}

const selection = "first line\nsecond `line`";

test("each copy button copies its own format", async () => {
  const formats = {
    text: { "text/plain": "first line\nsecond `line`" },
    markdown: MARKDOWN,
    code: { "text/plain": "`` first line second `line` ``" },
    quoteCopy: { "text/plain": "> first line\n> second `line`" },
  } as const;
  for (const [button, clipboard] of Object.entries(formats)) {
    const { doc, deps } = fakeDeps();
    assert.deepEqual(await runButton(button as keyof typeof formats, selection, deps), { label: "Copied", ok: true });
    assert.deepEqual(doc.clipboard, clipboard, button);
    assert.deepEqual(doc.listeners, [], button);
  }
});

test("each copy button says when the copy failed", async () => {
  for (const button of ["text", "markdown", "code", "quoteCopy"] as const) {
    for (const doc of [fakeDocument({ refused: true }), fakeDocument({ broken: true })]) {
      const { deps } = fakeDeps({ doc });
      assert.deepEqual(await runButton(button, selection, deps), { label: "Copy failed", ok: false }, button);
      assert.deepEqual(doc.clipboard, EARLIER, button);
    }
  }
  // An event that takes no text fails the buttons that swap text in. Markdown doesn't set the text itself.
  for (const button of ["text", "code", "quoteCopy"] as const) {
    const { doc, deps } = fakeDeps({ doc: fakeDocument({ data: "missing", app: markdownHandler }) });
    assert.deepEqual(await runButton(button, selection, deps), { label: "Copy failed", ok: false }, button);
    assert.deepEqual(doc.clipboard, EARLIER, button);
  }
});

test("a copy that throws or rejects is a failed copy", async () => {
  const failures: Array<Deps["copyText"]> = [
    () => {
      throw new Error("no clipboard");
    },
    () => Promise.reject(new Error("denied")),
    () => Promise.resolve(false),
  ];
  for (const fail of failures) {
    const deps: Deps = { copyText: fail, copyMarkdown: () => fail(""), composer: () => undefined } as Deps;
    for (const button of ["text", "markdown", "code", "quoteCopy"] as const) {
      assert.deepEqual(await runButton(button, selection, deps), { label: "Copy failed", ok: false });
    }
    assert.deepEqual(await runButton("addToChat", selection, deps), { label: "Not added", ok: false });
  }
});

test("starts the copy before it returns", () => {
  for (const button of ["text", "markdown", "code", "quoteCopy", "addToChat"] as const) {
    const { doc, deps } = fakeDeps();
    void runButton(button, selection, deps);
    // Nothing was awaited yet, so this ran inside the click.
    assert.equal(doc.copies, 1, button);
  }
});

test("does nothing when the selection is gone", async () => {
  const composer = fakeComposer("my draft");
  for (const text of ["", " \n "]) {
    const { doc, deps } = fakeDeps({ composer });
    for (const button of ["text", "markdown", "code", "quoteCopy"] as const) {
      assert.deepEqual(await runButton(button, text, deps), { label: "Copy failed", ok: false });
    }
    assert.deepEqual(await runButton("addToChat", text, deps), { label: "Not added", ok: false });
    assert.equal(doc.copies, 0);
    assert.deepEqual(doc.clipboard, EARLIER);
  }
  assert.equal(composer.prompt, "my draft");
});

test("adds a quote after the draft and puts the cursor at the end", async () => {
  const composer = fakeComposer("my draft");
  const { doc, deps } = fakeDeps({ composer });
  assert.deepEqual(await runButton("addToChat", selection, deps), { label: "Added", ok: true });
  assert.equal(composer.prompt, "my draft\n\n> first line\n> second `line`\n\n");
  assert.equal(composer.cursor, composer.prompt.length);
  // Added, so not also copied.
  assert.equal(doc.copies, 0);
  assert.deepEqual(doc.clipboard, EARLIER);
});

test("starts an empty prompt with the quote, and adds the next one under what was typed since", async () => {
  const composer = fakeComposer("");
  const { deps } = fakeDeps({ composer });
  await runButton("addToChat", "one", deps);
  assert.equal(composer.prompt, "> one\n\n");
  composer.prompt += "my answer";
  await runButton("addToChat", "two", deps);
  assert.equal(composer.prompt, "> one\n\nmy answer\n\n> two\n\n");
});

test("copies the quote when there is no agent tab to add it to", async () => {
  const { doc, deps } = fakeDeps();
  assert.deepEqual(await runButton("addToChat", selection, deps), { label: "Copied instead", ok: true });
  assert.deepEqual(doc.clipboard, { "text/plain": "> first line\n> second `line`\n\n" });
});

test("does not say Copied instead when the copy failed too", async () => {
  for (const doc of [
    fakeDocument({ refused: true }),
    fakeDocument({ broken: true }),
    fakeDocument({ data: "missing", app: markdownHandler }),
  ]) {
    const { deps } = fakeDeps({ doc });
    assert.deepEqual(await runButton("addToChat", selection, deps), { label: "Not added", ok: false });
    assert.deepEqual(doc.clipboard, EARLIER);
    assert.deepEqual(doc.listeners, []);
  }
});

test("keeps the draft when the composer refuses the quote", async () => {
  const composer = fakeComposer("my draft", { locked: true });
  const { doc, deps } = fakeDeps({ composer });
  assert.deepEqual(await runButton("addToChat", selection, deps), { label: "Copied instead", ok: true });
  assert.equal(composer.prompt, "my draft");
  assert.deepEqual(doc.clipboard, { "text/plain": "> first line\n> second `line`\n\n" });

  const failing = fakeDeps({ composer, doc: fakeDocument({ refused: true }) });
  assert.deepEqual(await runButton("addToChat", selection, failing.deps), { label: "Not added", ok: false });
  assert.equal(composer.prompt, "my draft");
  assert.deepEqual(failing.doc.clipboard, EARLIER);
});

test("falls back to copying when the composer lookup throws", async () => {
  const { doc, deps } = fakeDeps();
  deps.composer = () => {
    throw new Error("The host is not connected.");
  };
  assert.deepEqual(await runButton("addToChat", selection, deps), { label: "Copied instead", ok: true });
  assert.deepEqual(doc.clipboard, { "text/plain": "> first line\n> second `line`\n\n" });
});

test("a composer that can't take focus still has the quote", async () => {
  for (const focus of ["rejects", "throws"] as const) {
    const composer = fakeComposer("my draft", { focus });
    const { doc, deps } = fakeDeps({ composer });
    assert.deepEqual(await runButton("addToChat", "quote", deps), { label: "Added", ok: true });
    assert.equal(composer.prompt, "my draft\n\n> quote\n\n");
    assert.equal(doc.copies, 0);
  }
});

test("adds nothing for an empty block", () => {
  const composer = fakeComposer("my draft");
  assert.equal(addToPrompt(() => composer, ""), false);
  assert.equal(composer.prompt, "my draft");
});
