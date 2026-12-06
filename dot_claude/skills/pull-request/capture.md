# Capture before/after screenshots

You must produce two files for every shot: `<slug>-before.png` from the base version and `<slug>-after.png` from the changed version. A shot with only one file is a failure. Report why.

Start each Bash call with `source <WORK>/vars.sh`. It sets `REPO_ROOT` and `BASE_SHA`. Append every value you need later (URLs, PIDs) to that file. Run `agent-browser skills get core` once before you use agent-browser.

## 1. Start both versions

Do both sides. The changed version is `REPO_ROOT`. The base version is a new worktree:

1. `git -C "$REPO_ROOT" worktree add --detach "$WORK/before" "$BASE_SHA"`
2. Copy each untracked `.env*` file in `REPO_ROOT`, if any, to the same relative path in `$WORK/before`. Install dependencies in `$WORK/before` with the repo's install command.
3. In each checkout, run the start command as given: `<command> > "$WORK/<side>.log" 2>&1 < /dev/null &`. Save `$!` as `BEFORE_PID` or `AFTER_PID`.
4. Find each side's URL. If you pass a port, pick a free one. If the tool chooses the URL or port, read it from the log. Save `BEFORE_URL` and `AFTER_URL`. Wait until both respond.

- Do not set up databases or run migrations yourself.
- Reuse a running After server only if it runs from `REPO_ROOT`.
- If a side fails to start, go to step 3.

## 2. Shoot each shot on both sides

Use one session per side:

```bash
S=$(agent-browser session id --scope worktree --prefix pr-ui-before)   # pr-ui-after for After
agent-browser --session "$S" close 2>/dev/null
agent-browser --session "$S" set viewport 1280 800                     # 390 844 for a -mobile slug
agent-browser --session "$S" set media light reduced-motion            # dark for a -dark slug
agent-browser --session "$S" open "$BEFORE_URL/<path>"
agent-browser --session "$S" wait --load networkidle
agent-browser --session "$S" get url
agent-browser --session "$S" screenshot "<selector>" "$WORK/shots/<slug>-before.png"
```

- Set the viewport and media again before every shot.
- If `get url` is not on this side's URL, or shows a login page you cannot pass, skip the shot.
- Capture the smallest element that contains the change and exists on both sides. Use the same selector on both sides. It must match one element: `data-testid`, role, or a landmark such as `main form`. Never use hashed class names or long `nth-child` chains.
- When the change spans the page, omit the selector: `screenshot "<path>"` for the viewport, `screenshot --full "<path>"` for the whole page.
- Choose a region that excludes clocks and random values. Do not mock them.
- Log in only with dev credentials written in the repo, on each side.
- If a file exceeds 10 MB, narrow the region, or shoot with `--screenshot-format jpeg --screenshot-quality 80` and use `.jpg`.

## 3. Clean up and report

Always run cleanup, even after a failure.

1. Close both sessions. Kill the saved PIDs and their children.
2. Stop what the start command started in each checkout, such as a per-checkout database, with the repo's stop command.
3. `git -C "$REPO_ROOT" worktree remove --force "$WORK/before"`
4. Return each shot's two file paths, or the reason it has fewer than two.
