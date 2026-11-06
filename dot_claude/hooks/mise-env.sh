#!/bin/sh
# Claude Code の Bash では mise activate の precmd/chpwd hook が走らないため、mise.toml の [env] と PATH が入らない
# (T3 の systemd service から起動すると、起動時の env にも入っていない)。
# CLAUDE_ENV_FILE は Bash の各コマンドの前に読まれるので、そこで mise hook-env を eval して端末と同じ環境にする。
# token はファイルに書かず、コマンドごとに mise から得る。resume のたびに追記しないよう、目印の行で冪等にする
set -eu

[ -n "${CLAUDE_ENV_FILE:-}" ] || exit 0
command -v mise >/dev/null 2>&1 || exit 0

marker='# mise-hook-env: ~/.claude/hooks/mise-env.sh'
if [ -f "$CLAUDE_ENV_FILE" ] && grep -qxF "$marker" "$CLAUDE_ENV_FILE"; then
	exit 0
fi

cat >>"$CLAUDE_ENV_FILE" <<EOF
$marker
command -v mise >/dev/null 2>&1 && eval "\$(mise hook-env -s "\${ZSH_VERSION:+zsh}\${BASH_VERSION:+bash}" 2>/dev/null)"; true
EOF
