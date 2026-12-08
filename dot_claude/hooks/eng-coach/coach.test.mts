/** Tests through `handle`, with a scripted model, a recording sender, and a temp data dir. Run: node --test */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { handle, type Deps, type HookInput } from "./coach.mts";

const coachReply = (english: string, extra: object = {}) => JSON.stringify({ english, notes: [], ...extra });
const review = (verdict: "ok" | "minor" | "wrong", english: string) =>
  JSON.stringify({ verdict, english, notes: [{ from: "x", to: "y", why: "理由" }] });

let dir: string;
let calls: { system: string; content: string }[];
let replies: (string | Error)[];
let sent: string[];
let sendError: Error | undefined;
let clock: number;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "eng-coach-test-"));
  calls = [];
  replies = [];
  sent = [];
  sendError = undefined;
  clock = 1_000_000;
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const deps = (): Deps => ({
  model: {
    id: "fake",
    async complete(system, content) {
      calls.push({ system, content });
      const next = replies.shift();
      if (next === undefined) throw new Error("unexpected model call");
      if (next instanceof Error) throw next;
      return next;
    },
  },
  async sendToThread(message) {
    if (sendError) throw sendError;
    sent.push(message);
  },
  dataDir: dir,
  now: () => clock,
});

const submit = (prompt: string, extra: Partial<HookInput> = {}) =>
  handle({ session_id: "s1", prompt, ...extra }, deps());

/** `;;` a draft whose suggestion is `english`. */
async function suggest(english: string) {
  replies.push(coachReply(english));
  await submit(";; 元の下書き");
}

// --- ";;" ---

test("plain prompt with nothing pending passes silently without a model call", async () => {
  assert.deepEqual(await submit("Fix parseConfig."), {});
  assert.equal(calls.length, 0);
});

test(";; blocks and shows the English with notes", async () => {
  replies.push(coachReply("Add tests.", { notes: [{ from: "テストも足して", to: "add tests", why: "理由" }] }));
  const out = await submit(";; テストも足して");
  assert.equal(out.decision, "block");
  assert.equal(out.reason, "Add tests.\n\nNotes\n1. テストも足して → add tests\n    理由");
  assert.match(calls[0].content, /<draft>\nテストも足して\n<\/draft>/);
});

test(";; marks an already natural draft", async () => {
  replies.push(coachReply("Add tests.", { natural: true }));
  assert.equal((await submit(";; Add tests.")).reason, "Add tests.\n\n✓ そのままで自然です");
});

test(";; with nothing after it asks for a draft", async () => {
  const out = await submit(";;   ");
  assert.equal(out.decision, "block");
  assert.match(out.reason!, /;; の後に文章/);
  assert.equal(calls.length, 0);
});

test(";; still blocks when the model fails, and remembers nothing", async () => {
  replies.push(new Error("boom"));
  const out = await submit(";; 直して");
  assert.deepEqual(out, { decision: "block", reason: "eng-coach error: boom" });
  assert.deepEqual(await submit("Fix it please."), {});
});

test(";; shows a reply that is not JSON as is", async () => {
  replies.push("sorry, no JSON");
  assert.equal((await submit(";; 直して")).reason, "sorry, no JSON");
});

test(";; passes the last main-thread exchange as context, skipping ;; prompts and sidechains", async () => {
  const transcript = join(dir, "t.jsonl");
  const lines = [
    { type: "user", message: { content: "parseConfig のテストが落ちてる" } },
    { type: "user", message: { content: ";; old coach draft" } },
    { type: "assistant", isSidechain: true, message: { content: [{ type: "text", text: "subagent noise" }] } },
    { type: "assistant", message: { content: [{ type: "text", text: "Found it: env is undefined." }] } },
  ];
  await writeFile(transcript, lines.map((l) => JSON.stringify(l)).join("\n"));
  replies.push(coachReply("Fix it."));
  await submit(";; 直して", { transcript_path: transcript });

  assert.match(calls[0].content, /<user>\nparseConfig のテストが落ちてる\n<\/user>/);
  assert.match(calls[0].content, /<agent>\nFound it: env is undefined.\n<\/agent>/);
  assert.doesNotMatch(calls[0].content, /subagent noise|old coach draft/);
});

test(";; without a readable transcript sends only the draft", async () => {
  replies.push(coachReply("Fix it."));
  await submit(";; 直して", { transcript_path: join(dir, "missing.jsonl") });
  assert.doesNotMatch(calls[0].content, /<context>/);
});

test("model calls are logged", async () => {
  replies.push(coachReply("Fix it."));
  await submit(";; 直して");
  const [entry] = (await readFile(join(dir, "log.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(entry.kind, "coach");
  assert.equal(entry.model, "fake");
  assert.equal(entry.input, "直して");
});

// --- the prompt after ";;" ---

test("sending the suggestion unchanged passes without a check", async () => {
  await suggest("Fix parseConfig, but fall back to the default.");
  assert.deepEqual(await submit("Fix parseConfig,  but fall back to the default."), {});
  assert.equal(calls.length, 1);
});

test("an unrelated prompt passes without a check and ends the follow-up", async () => {
  await suggest("Fix parseConfig, but fall back to the default.");
  assert.deepEqual(await submit("ok"), {});
  assert.deepEqual(await submit("Fix parseConfig, and fall back to a default."), {});
  assert.equal(calls.length, 1);
});

test("a clearly wrong edit is blocked once; the same text again passes", async () => {
  await suggest("Add tests and make sure CI passes.");
  replies.push(review("wrong", "Add tests and make sure CI passes."));
  const out = await submit("Add test and make sure CI pass.");
  assert.equal(out.decision, "block");
  assert.match(out.reason!, /^✗ .*\n\nAdd tests and make sure CI passes\.\n\nNotes\n/);
  assert.match(out.reason!, /同じ文をもう一度送信/);
  assert.match(calls[1].content, /<suggestion>\nAdd tests and make sure CI passes\.\n<\/suggestion>/);

  assert.deepEqual(await submit("Add test and make sure CI pass."), {});
  assert.equal(calls.length, 2);
});

test("after a block, a different edit is checked again", async () => {
  await suggest("Add tests and make sure CI passes.");
  replies.push(review("wrong", "Add tests and make sure CI passes."), review("ok", "Add tests and make sure CI passes."));
  await submit("Add test and make sure CI pass.");
  assert.deepEqual(await submit("Add tests and make sure the CI passes."), { systemMessage: "✓ 自然な英語です" });
});

test("a minor edit passes with the better phrasing shown", async () => {
  await suggest("Add tests and make sure CI passes.");
  replies.push(review("minor", "Add tests and make sure that CI passes."));
  const out = await submit("Add tests and ensure CI passes.");
  assert.equal(out.decision, undefined);
  assert.match(out.systemMessage!, /^△ .*\n\nAdd tests and make sure that CI passes\./);
});

test("only the first prompt after ;; is checked", async () => {
  await suggest("Add tests and make sure CI passes.");
  replies.push(review("ok", "Add tests and ensure CI passes."));
  await submit("Add tests and ensure CI passes.");
  assert.deepEqual(await submit("Add tests and ensure CI passes."), {});
  assert.equal(calls.length, 2);
});

test("a failing check lets the prompt through", async () => {
  await suggest("Add tests and make sure CI passes.");
  replies.push(new Error("timeout"));
  assert.deepEqual(await submit("Add test and make sure CI pass."), {});
});

test("a suggestion expires after 30 minutes", async () => {
  await suggest("Add tests and make sure CI passes.");
  clock += 30 * 60_000;
  assert.deepEqual(await submit("Add test and make sure CI pass."), {});
  assert.equal(calls.length, 1);
});

test("suggestions are per session", async () => {
  await suggest("Add tests and make sure CI passes.");
  assert.deepEqual(await handle({ session_id: "s2", prompt: "Add test and make sure CI pass." }, deps()), {});
  assert.equal(calls.length, 1);
});

// --- ";;>" ---

test(";;> sends the English to the thread and shows a receipt", async () => {
  replies.push(coachReply("Fix parseConfig and add tests."));
  assert.deepEqual(await submit(";;> parseConfig を直してテストも足して"), {
    decision: "block",
    reason: "→ 英語で送信しました",
  });
  assert.deepEqual(sent, ["Fix parseConfig and add tests."]);
});

test(";;> drops a pending suggestion, so the sent English is not checked", async () => {
  await suggest("Fix parseConfig and add more tests.");
  replies.push(coachReply("Fix parseConfig and add tests."));
  await submit(";;> parseConfig を直してテストも足して");
  assert.deepEqual(await submit(sent[0]), {});
  assert.equal(calls.length, 2);
});

test(";;> shows the English when sending fails", async () => {
  replies.push(coachReply("Add tests."));
  sendError = new Error("no thread");
  const out = await submit(";;> テストも足して");
  assert.equal(out.decision, "block");
  assert.equal(out.reason, "eng-coach: 送信できませんでした。no thread\n\nAdd tests.");
});

test(";;> sends nothing when translation fails", async () => {
  replies.push(new Error("boom"));
  assert.equal((await submit(";;> テストも足して")).reason, "eng-coach error: boom");
  assert.deepEqual(sent, []);
});

// --- quotes and code stay verbatim ---

const QUOTED = [
  "社内FBで背景情報を足すべきと指摘された",
  "> 2. 過去の決済レポートのリクエスト",
  "> AmazonのAPI仕様上、3ヶ月以上前の決済データは取得できない",
  "",
  "この記述をベースに考えて",
  "```",
  "const x = 1; // そのまま",
  "```",
].join("\n");

test(";; hides quotes and code from the model and restores them verbatim", async () => {
  replies.push(
    coachReply("Someone pointed out that we should add background.\n[[VERBATIM 1]]\n\nBase it on this.\n[[VERBATIM 2]]"),
  );
  const out = await submit(`;; ${QUOTED}`);

  assert.doesNotMatch(calls[0].content, /決済|const x/);
  assert.match(calls[0].content, /\[\[VERBATIM 1\]\][\s\S]*\[\[VERBATIM 2\]\]/);
  assert.equal(
    out.reason,
    [
      "Someone pointed out that we should add background.",
      "> 2. 過去の決済レポートのリクエスト",
      "> AmazonのAPI仕様上、3ヶ月以上前の決済データは取得できない",
      "",
      "Base it on this.",
      "```",
      "const x = 1; // そのまま",
      "```",
    ].join("\n"),
  );
});

test("a placeholder the model drops is appended, not lost", async () => {
  replies.push(coachReply("Base it on this."));
  const out = await submit(";; この記述をベースに考えて\n> 引用文");
  assert.equal(out.reason, "Base it on this.\n> 引用文");
});

test(";;> sends the restored quotes", async () => {
  replies.push(coachReply("Base it on this:\n[[VERBATIM 1]]"));
  await submit(";;> これをベースに考えて\n> 引用文");
  assert.deepEqual(sent, ["Base it on this:\n> 引用文"]);
});

test("the check ignores quotes: kept quotes do not make an unrelated prompt an edit", async () => {
  replies.push(coachReply("Base it on this description.\n[[VERBATIM 1]]"));
  await submit(";; この記述をベースに考えて\n> とても長い引用文 とても長い引用文 とても長い引用文");
  assert.deepEqual(await submit("Stop.\n> とても長い引用文 とても長い引用文 とても長い引用文"), {});
  assert.equal(calls.length, 1);
});

test("the check hides quotes from the model and restores them in the correction", async () => {
  replies.push(coachReply("Base your thinking on this description.\n[[VERBATIM 1]]"));
  await submit(";; この記述をベースに考えて\n> 引用文");
  replies.push(review("wrong", "Base your thinking on this description.\n[[VERBATIM 1]]"));
  const out = await submit("Base your think on this description.\n> 引用文");

  assert.doesNotMatch(calls[1].content, /引用文/);
  assert.match(out.reason!, /Base your thinking on this description\.\n> 引用文/);
});

test("text the model puts right after a quote is kept out of the quote", async () => {
  replies.push(coachReply("Context:\n[[VERBATIM 1]]\nBase it on this."));
  assert.equal((await submit(";; 背景:\n> 引用文\n\nこれをベースに")).reason, "Context:\n> 引用文\n\nBase it on this.");
});

// --- ";;>" alone ---

test(";;> alone sends the last suggestion as is, without a model call", async () => {
  await suggest("Add tests and make sure CI passes.");
  assert.deepEqual(await submit(";;>"), { decision: "block", reason: "→ 英語で送信しました" });
  assert.deepEqual(sent, ["Add tests and make sure CI passes."]);
  assert.equal(calls.length, 1);
  // Sent once: it is not checked when it comes back, and cannot be sent again.
  assert.deepEqual(await submit(sent[0]), {});
  assert.match((await submit(";;>")).reason!, /送れる提案がありません/);
});

test(";;> alone after a blocked edit still sends the suggestion", async () => {
  await suggest("Add tests and make sure CI passes.");
  replies.push(review("wrong", "Add tests and make sure CI passes."));
  await submit("Add test and make sure CI pass.");
  await submit(";;>");
  assert.deepEqual(sent, ["Add tests and make sure CI passes."]);
});

test(";;> alone with nothing to send says so", async () => {
  const out = await submit(";;>");
  assert.equal(out.decision, "block");
  assert.match(out.reason!, /送れる提案がありません/);
  assert.deepEqual(sent, []);
});

test(";;> alone keeps the suggestion when sending fails, so it can be retried", async () => {
  await suggest("Add tests.");
  sendError = new Error("offline");
  assert.equal((await submit(";;>")).reason, "eng-coach: 送信できませんでした。offline\n\nAdd tests.");
  sendError = undefined;
  await submit(";;>");
  assert.deepEqual(sent, ["Add tests."]);
});
