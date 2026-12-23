- This is a remote environment that you reach over SSH.
- `rg`, `jq`, `gh`, and `ast-grep` are installed.
- Do not search all of `/`, `~`, or `/work` (`~/work` is the same place) with `find` or `rg`. They hold dozens of worktrees and snapshots. Limit the search to the target repository or worktree.

## Git

- Before you create a branch, update its base branch.
- When work should be several PRs, use a stacked PR (`gh-stack` skill).
- Before you create or update a PR, follow the `pull-request` skill.
