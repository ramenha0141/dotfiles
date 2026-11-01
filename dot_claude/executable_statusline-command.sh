#!/usr/bin/env bash
# Claude Code statusline (starship.toml の配色に合わせた2行表示)
#   1行目:  repo  branch +add -del
#   2行目: Opus 5.5 (high)  ctx [████░░░░░░] 42%  5h 18%  7d 6%

input=$(cat)

IFS=$'\x1f' read -r cwd repo model_id model_name effort ctx_pct rl_5h rl_7d < <(
  jq -r '[
    (.workspace.current_dir // .cwd // ""),
    (.workspace.repo.name // ""),
    (.model.id // ""),
    (.model.display_name // ""),
    (.effort.level // ""),
    (.context_window.used_percentage // 0),
    (.rate_limits.five_hour.used_percentage // ""),
    (.rate_limits.seven_day.used_percentage // "")
  ] | map(tostring) | join("\u001f")' <<<"$input"
)

# --- colors (truecolor) ---
fg() { printf '\033[38;2;%d;%d;%dm' "0x${1:1:2}" "0x${1:3:2}" "0x${1:5:2}"; }
bg() { printf '\033[48;2;%d;%d;%dm' "0x${1:1:2}" "0x${1:3:2}" "0x${1:5:2}"; }
BOLD=$'\033[1m'
RESET=$'\033[0m'
SEP=$'\xEE\x82\xB0'
BRANCH=$'\xEF\x90\x98'
GITHUB=$'\xF3\xB0\x8A\xA4'

DIR_FG='#2E3440' DIR_BG='#88C0D0'
GIT_FG='#769ff0' GIT_BG='#1d2230'
ADD_FG='#9ece6a' DEL_FG='#f7768e'
SUB_FG='#a0a9cb' WARN_FG='#e0af68' CRIT_FG='#f7768e'

# 使用率に応じた色
level_color() {
  local p=${1%.*}
  if ((p >= 90)); then fg "$CRIT_FG"
  elif ((p >= 70)); then fg "$WARN_FG"
  else fg "$GIT_FG"
  fi
}

# --- line 1: repo + git (git 管理外では出さない) ---
line1=""
if branch=$(git -C "$cwd" --no-optional-locks symbolic-ref --short -q HEAD 2>/dev/null ||
  git -C "$cwd" --no-optional-locks rev-parse --short HEAD 2>/dev/null); then
  # origin 由来の名前を優先し、無ければ worktree でも本体の名前になる common-dir から取る
  if [[ -z $repo ]]; then
    common=$(git -C "$cwd" --no-optional-locks rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
    repo=$(basename "$(dirname "$common")")
  fi
  read -r added deleted < <(
    git -C "$cwd" --no-optional-locks diff --numstat HEAD 2>/dev/null |
      awk '{a += $1; d += $2} END {print a + 0, d + 0}'
  )
  git_seg=" $(fg "$GIT_FG")${BRANCH} ${branch} "
  ((added > 0)) && git_seg+="$(fg "$ADD_FG")+${added} "
  ((deleted > 0)) && git_seg+="$(fg "$DEL_FG")-${deleted} "
  line1="$(bg "$DIR_BG")$(fg "$DIR_FG")${BOLD} ${GITHUB} ${repo} ${RESET}"
  line1+="$(fg "$DIR_BG")$(bg "$GIT_BG")${SEP}$(bg "$GIT_BG")${git_seg}${RESET}$(fg "$GIT_BG")${SEP}${RESET}"
fi

# --- line 2: model / context / rate limits ---
# claude-opus-5-5 -> "Opus 5.5"
model=$model_name
if [[ $model_id =~ ^claude-([a-z]+)-([0-9]{1,2})(-([0-9]{1,2}))?($|[^0-9]) ]]; then
  family=${BASH_REMATCH[1]}
  model="${family^} ${BASH_REMATCH[2]}${BASH_REMATCH[4]:+.${BASH_REMATCH[4]}}"
fi
[[ -n $effort ]] && model+=" ($effort)"

ctx=${ctx_pct%.*}
filled=$(((ctx + 5) / 10))
((filled > 10)) && filled=10
bar=""
for ((i = 0; i < 10; i++)); do
  ((i < filled)) && bar+="█" || bar+="░"
done

line2="${BOLD}$(fg "$GIT_FG")${model}${RESET}"
line2+="  $(fg "$SUB_FG")ctx $(level_color "$ctx")[${bar}] ${ctx}%${RESET}"
[[ -n $rl_5h ]] && line2+="  $(fg "$SUB_FG")5h $(level_color "$rl_5h")$(printf '%.0f' "$rl_5h")%${RESET}"
[[ -n $rl_7d ]] && line2+="  $(fg "$SUB_FG")7d $(level_color "$rl_7d")$(printf '%.0f' "$rl_7d")%${RESET}"

[[ -n $line1 ]] && printf '%s\n' "$line1"
printf '%s\n' "$line2"
