/**
 * eng-coach: what the UserPromptSubmit hook does with one prompt.
 *
 *   ";;"  + draft  Block it. Show the English for the draft with notes, and
 *                  remember that English as the session's suggestion.
 *   ";;>" + draft  Block it. Send the English for the draft to the thread as
 *                  the user's next prompt, and show a one-line receipt.
 *   ";;>" alone    The same, sending the session's suggestion as it is.
 *   anything else  If it edits the session's suggestion, check the edit:
 *                  block it once when clearly wrong (the same text sent again
 *                  passes), otherwise let it through with a note. Prompts
 *                  that are not such an edit pass silently.
 *
 * Cards are plain text: T3 Code does not render markdown in hook messages.
 */

import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CHECK_SYSTEM, COACH_SYSTEM } from "./prompts.mts";
import { lastExchange, type Exchange } from "./transcript.mts";

export type HookInput = { session_id?: string; prompt?: string; transcript_path?: string };
/** `{}` lets the prompt through untouched. */
export type HookOutput = { decision?: "block"; reason?: string; systemMessage?: string };

/** A chat model: system prompt and user message in, reply text out. */
export type Model = { id: string; complete(system: string, content: string): Promise<string> };

export type Deps = {
  model: Model;
  /** Queue a message as the user's next prompt in the current thread. */
  sendToThread(message: string): Promise<void>;
  /** Holds log.jsonl and pending/<session>.json. Created when needed. */
  dataDir: string;
  now?: () => number;
};

const PREFIX = ";;";
const SEND_PREFIX = ";;>";
/** Share of the suggestion's words a prompt must keep to count as an edit of it. */
const RELATED = 0.5;
const PENDING_TTL_MS = 30 * 60_000;

/**
 * Decide what happens to one submitted prompt. Never throws: a failure while
 * coaching still blocks the draft, and a failure while checking lets the
 * prompt through.
 */
export async function handle(input: HookInput, deps: Deps): Promise<HookOutput> {
  const prompt = input.prompt?.trim() ?? "";
  const session = new Session(input.session_id, deps);

  if (prompt.startsWith(SEND_PREFIX)) {
    const draft = prompt.slice(SEND_PREFIX.length).trim();
    return { decision: "block", reason: await sendEnglish(draft, input.transcript_path, session, deps) };
  }

  if (prompt.startsWith(PREFIX)) {
    const draft = prompt.slice(PREFIX.length).trim();
    const { card, english } = await translate(draft, input.transcript_path, deps);
    if (english) await session.remember({ draft, suggestion: english }).catch(() => {});
    return { decision: "block", reason: card };
  }

  return checkFollowUp(prompt, session, deps).catch(async () => {
    await session.forget().catch(() => {});
    return {};
  });
}

// --- the three flows ---

type Note = { from?: string; to?: string; why?: string };
type Coaching = { english: string; natural?: boolean; notes?: Note[] };
type Review = { verdict: "ok" | "minor" | "wrong"; english: string; notes?: Note[] };

/** The card for a draft, plus its English when the model's reply was usable. */
async function translate(
  draft: string,
  transcriptPath: string | undefined,
  deps: Deps,
): Promise<{ card: string; english?: string }> {
  if (!draft) return { card: "eng-coach: ;; の後に文章を書いてください" };

  try {
    const context = transcriptPath ? await lastExchange(transcriptPath, (t) => t.startsWith(PREFIX)) : undefined;
    const shelved = shelveVerbatim(draft);
    const raw = await ask(deps, COACH_SYSTEM, coachMessage(shelved.text, context), { kind: "coach", input: draft });
    const coaching = parseReply<Coaching>(raw);
    if (typeof coaching?.english !== "string") return { card: raw };

    const english = shelved.restore(coaching.english.trim());
    const card = [english, ...(coaching.natural ? ["", "✓ そのままで自然です"] : []), ...renderNotes(coaching.notes)];
    return { card: card.join("\n"), english };
  } catch (e) {
    return { card: `eng-coach error: ${errorText(e)}` };
  }
}

/** Send English to the thread: the draft's translation, or with no draft, the session's suggestion. */
async function sendEnglish(
  draft: string,
  transcriptPath: string | undefined,
  session: Session,
  deps: Deps,
): Promise<string> {
  let english: string | undefined;
  if (draft) {
    const translated = await translate(draft, transcriptPath, deps);
    if (!translated.english) return translated.card;
    english = translated.english;
  } else {
    english = (await session.recall().catch(() => undefined))?.suggestion;
    if (!english) return "eng-coach: 送れる提案がありません。;;> の後に文章を書くか、先に ;; で提案を出してください";
  }

  try {
    await deps.sendToThread(english);
  } catch (e) {
    // Keep the suggestion, so a bare ";;>" can retry.
    return [`eng-coach: 送信できませんでした。${errorText(e)}`, "", english].join("\n");
  }
  // The English comes back as the next prompt; the suggestion must not check it.
  await session.forget().catch(() => {});
  return "→ 英語で送信しました";
}

async function checkFollowUp(attempt: string, session: Session, deps: Deps): Promise<HookOutput> {
  const pending = await session.recall();
  if (!pending) return {};

  const resent = pending.blocked !== undefined && collapse(pending.blocked) === collapse(attempt);
  const unchanged = collapse(pending.suggestion) === collapse(attempt);
  if (resent || unchanged || overlap(prose(pending.suggestion), prose(attempt)) < RELATED) {
    await session.forget();
    return {};
  }

  const shelved = shelveVerbatim(attempt);
  const raw = await ask(deps, CHECK_SYSTEM, checkMessage(pending, shelved.text), {
    kind: "check",
    input: attempt,
    suggestion: pending.suggestion,
  });
  const review = parseReply<Review>(raw);
  const fixed = review ? shelved.restore(review.english.trim()) : "";

  if (review?.verdict === "wrong") {
    await session.remember({ ...pending, blocked: attempt });
    const card = [
      "✗ 直したほうがよい点があります",
      "",
      fixed,
      ...renderNotes(review.notes),
      "",
      "このまま送るなら、同じ文をもう一度送信してください",
    ];
    return { decision: "block", reason: card.join("\n") };
  }

  await session.forget();
  if (review?.verdict === "minor") {
    const card = ["△ もっと自然な言い方があります", "", fixed, ...renderNotes(review.notes)];
    return { systemMessage: card.join("\n") };
  }
  if (review?.verdict === "ok") return { systemMessage: "✓ 自然な英語です" };
  return {};
}

// --- the session's pending suggestion ---

type Pending = { draft: string; suggestion: string; blocked?: string };

/** One suggestion per session, kept as a file and dropped after PENDING_TTL_MS. */
class Session {
  readonly #path?: string;
  readonly #now: () => number;

  constructor(sessionId: string | undefined, deps: Deps) {
    this.#path = sessionId && join(deps.dataDir, "pending", `${sessionId.replace(/[^\w-]/g, "_")}.json`);
    this.#now = deps.now ?? Date.now;
  }

  async recall(): Promise<Pending | undefined> {
    if (!this.#path) return undefined;
    const saved = parseJson<Pending & { ts: number }>(await readFile(this.#path, "utf8").catch(() => ""));
    return saved && this.#now() - saved.ts < PENDING_TTL_MS ? saved : undefined;
  }

  async remember(pending: Pending): Promise<void> {
    if (!this.#path) return;
    await mkdir(dirname(this.#path), { recursive: true });
    await writeFile(this.#path, JSON.stringify({ ...pending, ts: this.#now() }));
  }

  async forget(): Promise<void> {
    if (this.#path) await rm(this.#path, { force: true });
  }
}

// --- model calls ---

/** Call the model and log the exchange to log.jsonl (best effort). */
async function ask(deps: Deps, system: string, content: string, entry: Record<string, unknown>): Promise<string> {
  const now = deps.now ?? Date.now;
  const started = now();
  const output = (await deps.model.complete(system, content)).trim();

  const line = { ts: Math.floor(started / 1000), model: deps.model.id, ...entry, output, sec: (now() - started) / 1000 };
  await mkdir(deps.dataDir, { recursive: true })
    .then(() => appendFile(join(deps.dataDir, "log.jsonl"), JSON.stringify(line) + "\n"))
    .catch(() => {});
  return output;
}

function coachMessage(draft: string, context?: Exchange): string {
  const draftBlock = `<draft>\n${draft}\n</draft>`;
  if (!context) return draftBlock;
  return `<context>
<user>\n${context.user}\n</user>
<agent>\n${context.reply}\n</agent>
</context>

${draftBlock}`;
}

/** `attempt` is already shelved; the draft and suggestion are shelved here, only to keep quotes out. */
const checkMessage = (pending: Pending, attempt: string): string =>
  `<draft>\n${shelveVerbatim(pending.draft).text}\n</draft>\n\n` +
  `<suggestion>\n${shelveVerbatim(pending.suggestion).text}\n</suggestion>\n\n` +
  `<attempt>\n${attempt}\n</attempt>`;

function parseJson<T>(s: string): T | undefined {
  try {
    return JSON.parse(s) as T;
  } catch {
    return undefined;
  }
}

/** The JSON object in a model reply, tolerating stray text around it. */
const parseReply = <T,>(raw: string): T | undefined => parseJson<T>(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));

// --- text helpers ---

function renderNotes(notes: Note[] = []): string[] {
  const lines = notes.flatMap((n, i) => [`${i + 1}. ${n.from ?? ""} → ${n.to ?? ""}`, ...(n.why ? [`    ${n.why}`] : [])]);
  return lines.length ? ["", "Notes", ...lines] : [];
}

/** Fenced code blocks, and runs of lines starting with ">". */
const VERBATIM_BLOCK = /^```[^\n]*\n[\s\S]*?^```[^\n]*$|(?:^>.*(?:\n|$))+/gm;
const PLACEHOLDER = /\[\[VERBATIM (\d+)\]\]/g;

/**
 * Quotes and code the user pastes are material for the agent, not their
 * English: swap them for [[VERBATIM n]] before the model sees the text, and
 * `restore` puts them back unchanged. A placeholder the model dropped is
 * appended at the end, so no material is ever lost.
 */
function shelveVerbatim(input: string): { text: string; restore: (output: string) => string } {
  const blocks: string[] = [];
  const text = input.replace(VERBATIM_BLOCK, (block) => {
    blocks.push(block.replace(/\n$/, ""));
    return `[[VERBATIM ${blocks.length}]]${block.endsWith("\n") ? "\n" : ""}`;
  });

  const restore = (output: string) => {
    const used = new Set<number>();
    // A line right after a quote would read as part of it (lazy continuation), so keep a blank line there.
    const restored = output.replace(/\[\[VERBATIM (\d+)\]\](\n(?!\n))?/g, (placeholder, n: string, newline?: string) => {
      const block = blocks[Number(n) - 1];
      if (block === undefined) return placeholder;
      used.add(Number(n));
      return block + (newline ? (block.startsWith(">") ? "\n\n" : "\n") : "");
    });
    const dropped = blocks.filter((_, i) => !used.has(i + 1));
    return [restored, ...dropped].join("\n");
  };
  return { text, restore };
}

/** Only the user's own writing: quotes and code removed. */
const prose = (s: string) => shelveVerbatim(s).text.replace(PLACEHOLDER, "");

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const collapse = (s: string) => s.trim().replace(/\s+/g, " ");
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];

/** Share of the suggestion's words (counted with repeats) that the attempt kept. */
function overlap(suggestion: string, attempt: string): number {
  const pool = new Map<string, number>();
  for (const w of words(attempt)) pool.set(w, (pool.get(w) ?? 0) + 1);
  const wanted = words(suggestion);
  const kept = wanted.filter((w) => {
    const n = pool.get(w) ?? 0;
    pool.set(w, n - 1);
    return n > 0;
  });
  return wanted.length ? kept.length / wanted.length : 0;
}
