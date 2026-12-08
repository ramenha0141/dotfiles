#!/usr/bin/env node
/**
 * UserPromptSubmit hook entry: wires the production adapters into
 * `handle` (see coach.mts for the behaviour). No build step: runs on Node's
 * type stripping (Node >= 24).
 *
 * Env:
 *   ENG_COACH_MODEL  model id (default: claude-sonnet-5-5)
 *   ENG_COACH_DIR    log and state directory (default: ~/.claude/eng-coach)
 *   ENG_COACH_T3_BIN t3 CLI path (default: ~/.local/bin/t3)
 *   ANTHROPIC_BASE_URL, ANTHROPIC_AUTH_TOKEN | ANTHROPIC_API_KEY
 *   T3CODE_THREAD_ID set by T3 Code; needed for ";;>"
 */

import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { handle, type HookInput, type Model } from "./coach.mts";

const env = process.env;

/** The Anthropic Messages API, reached through ANTHROPIC_BASE_URL when set. */
function anthropicModel(id: string): Model {
  const auth: Record<string, string> = env.ANTHROPIC_AUTH_TOKEN
    ? { authorization: `Bearer ${env.ANTHROPIC_AUTH_TOKEN}` }
    : env.ANTHROPIC_API_KEY
      ? { "x-api-key": env.ANTHROPIC_API_KEY }
      : {};
  // Append rather than resolve, so a base URL with a path prefix keeps it.
  const url = `${(env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com").replace(/\/+$/, "")}/v1/messages`;

  return {
    id,
    async complete(system, content) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "anthropic-version": "2023-06-01", ...auth },
        body: JSON.stringify({ model: id, max_tokens: 2048, system, messages: [{ role: "user", content }] }),
        signal: AbortSignal.timeout(40_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const { content: blocks = [] } = (await res.json()) as { content?: { type: string; text?: string }[] };
      return blocks.flatMap((b) => (b.type === "text" && b.text ? [b.text] : [])).join("");
    },
  };
}

/** `t3 thread send` into the thread T3 Code runs this hook for. */
function t3Sender(bin: string, threadId: string | undefined) {
  return async (message: string): Promise<void> => {
    if (!threadId) throw new Error("T3CODE_THREAD_ID がありません（T3 Code の外では送れません）");

    // The message goes through stdin ("-"), so text starting with "-" is never read as a flag.
    const child = spawn(bin, ["thread", "send", threadId, "-"], { stdio: ["pipe", "ignore", "pipe"], timeout: 15_000 });
    // If t3 exits without reading stdin, the write fails with EPIPE; the exit code reports it.
    child.stdin.on("error", () => {});
    child.stdin.end(message);
    const [code, stderr] = await Promise.all([
      new Promise<number | null>((resolve, reject) => child.on("error", reject).on("close", resolve)),
      text(child.stderr),
    ]);
    if (code !== 0) throw new Error(`t3 thread send が失敗しました (exit ${code}): ${stderr.trim().slice(0, 300)}`);
  };
}

const input: HookInput = await text(process.stdin)
  .then(JSON.parse)
  .catch(() => ({}));

const output = await handle(input, {
  model: anthropicModel(env.ENG_COACH_MODEL ?? "claude-sonnet-5-5"),
  sendToThread: t3Sender(env.ENG_COACH_T3_BIN ?? join(homedir(), ".local/bin/t3"), env.T3CODE_THREAD_ID),
  dataDir: env.ENG_COACH_DIR ?? join(homedir(), ".claude/eng-coach"),
});

// Print nothing to let the prompt through untouched.
if (Object.keys(output).length) console.log(JSON.stringify(output));
