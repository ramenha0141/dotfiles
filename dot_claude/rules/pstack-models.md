# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit Agent `model`). Alias entries in a panel list still count toward its fan-out.
# Gemini routing (overrides the Claude Code adapter's `gemini-*` row): run each `gemini-4-neon-<effort>` entry as a T3 `delegate_task` with target providerInstanceId "antigravity", model "gemini-4-neon", options thought_level "<effort>". If `delegate_task` is not available (non-T3 session), fall back to the adapter (omit `model`, run on the session model) and say so.
# defaults: 3
# budget: medium (high)
feature, refactoring: opus high
bug-fix: opus high
perf-issue: opus high
hillclimb: opus high
judgment and prose: opus high
arena runners: fable medium, opus medium, gemini-4-neon-high
arena cross-judge pool: opus medium, gemini-4-neon-high
swarm workers: opus medium
interrogate reviewers: fable medium, opus medium, gemini-4-neon-high
