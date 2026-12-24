- This is a remote environment that you reach over SSH.
- `rg`, `jq`, `gh`, and `ast-grep` are installed.
- Do not search all of `/`, `~`, or `/work` (`~/work` is the same place) with `find` or `rg`. They hold dozens of worktrees and snapshots. Limit the search to the target repository or worktree.
- `/tmp` is in RAM. Put worktrees, installs, and large temporary files in `/work/.tmp`, and delete them when you finish.
- This machine has 15 GB of RAM. Run at most 4 agents at once when they start dev servers, databases, or browsers.
- Never print `~/.claude/settings.json`, `.env` files, or connection strings. Read only the keys you need, and keep the values out of command output and error messages.
- chezmoi manages `~/.claude` and the other dotfiles. Edit the source (`chezmoi source-path`, a public repository), then apply it. Do not edit skills that are not in the source.

## Facts

- Check a claim against the current code, screen, database, or a connected MCP server before you state it. Notion pages, docs, and memories are often written by an AI and can be stale.
- Say which claims you did not check.
- When you ask an agent for a review, give it the material and the question. Leave out your conclusion and earlier findings, unless it is a re-check of those findings.

## Git

- Before you create a branch, update its base branch.
- When work should be several PRs, use a stacked PR (`gh-stack` skill).
- Before you create or update a PR, follow the `pull-request` skill.
