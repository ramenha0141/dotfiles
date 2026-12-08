/** Reads the latest exchange from a Claude Code transcript (JSONL). */

import { open } from "node:fs/promises";

export type Exchange = { user: string; reply: string };

type ContentBlock = { type: string; text?: string };
type Entry = {
  type?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  message?: { content?: string | ContentBlock[] };
};

const TAIL_BYTES = 1_000_000;
const USER_CHARS = 800;
const REPLY_CHARS = 2500;

const textOf = (content?: string | ContentBlock[]): string =>
  typeof content === "string"
    ? content
    : (content ?? []).flatMap((b) => (b.type === "text" && b.text ? [b.text] : [])).join("\n");

function parseEntry(line: string): Entry[] {
  try {
    return [JSON.parse(line) as Entry];
  } catch {
    return [];
  }
}

/** The tail of a file, so a long transcript costs at most `bytes` to read. */
async function readTail(path: string, bytes: number): Promise<string> {
  await using file = await open(path);
  const { size } = await file.stat();
  const length = Math.min(size, bytes);
  const { buffer } = await file.read(Buffer.alloc(length), 0, length, size - length);
  return buffer.toString("utf8");
}

/**
 * The agent's last reply in the main thread and the user prompt it answered,
 * trimmed to the ends that matter. User prompts for which `skipUser` returns
 * true, and injected ones that start with "<", are passed over.
 * Never throws: an unreadable transcript gives undefined.
 */
export async function lastExchange(path: string, skipUser: (text: string) => boolean): Promise<Exchange | undefined> {
  const raw = await readTail(path, TAIL_BYTES).catch(() => undefined);
  if (raw === undefined) return undefined;

  const entries = raw
    .split("\n")
    .flatMap(parseEntry)
    .filter((e) => !e.isSidechain && !e.isMeta)
    .map((e) => ({ type: e.type, text: textOf(e.message?.content).trim() }))
    .filter((e) => e.text);

  const replyAt = entries.findLastIndex((e) => e.type === "assistant");
  if (replyAt < 0) return undefined;
  const user = entries
    .slice(0, replyAt)
    .findLast((e) => e.type === "user" && !e.text.startsWith("<") && !skipUser(e.text));

  return { user: user?.text.slice(-USER_CHARS) ?? "", reply: entries[replyAt].text.slice(-REPLY_CHARS) };
}
