- This is a remote environment that you reach over SSH.
- `rg`, `jq`, `gh`, and `ast-grep` are installed.

## Git

- Before you create a branch, update its base branch.
- When work should be several PRs, use a stacked PR (`gh-stack` skill).
- Before you create or update a PR, follow the `pull-request` skill.

## Japanese writing

- When you write Japanese prose that other people will read, revise it with the `yomiyasu` skill before you save or post it: docs and other Markdown files, and issue and review comments. PR bodies are covered by the `pull-request` skill.
- This doesn't apply to chat replies to me, commit messages, code comments, or identifiers.
- In Japanese text, write a loanword as katakana when Japanese engineers normally say it that way. Don't swap it for a rarer native term.
  - デプロイ, not 配備
  - バージョン, not 版
  - ボトルネック, not 律速
- This rule doesn't go the other way. Keep common Japanese words such as 設定 and 変更 as they are.
