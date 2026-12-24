# Before/after screenshots

Show only screens that exist on both sides. Report every skip in your final reply, never in the PR. Do not ask the user how to start the app or for credentials. If you end with no pairs, apply the body without screenshots.

1. In the repo, run `python3 -I "$SKILL_DIR/scripts/preflight.py"`. Add `--base <branch>` when no PR exists yet and the base is not the default branch. `SKIP: <reason>` means no screenshots. Otherwise it prints `WORK` and the files to judge.
2. Skip when none of the judged files changes what renders. Skip when you cannot find how to start the app (project skill, `CLAUDE.md` or `AGENTS.md`, README, `package.json` scripts, Makefile, compose file). An empty database is not a reason to skip: look for a seed command or a demo mode first.
3. Pick at most 3 shots from `<WORK>/changed-all.txt`, counting mobile and dark shots. On an update, pick every pair again, because publishing replaces the whole section. For each shot, give a slug (`[a-z0-9-]`), the URL path, the region to capture, and the state to reach (an open dialog, an error). Add a mobile shot (slug ends `-mobile`) or a dark shot (slug ends `-dark`) only when the diff changes responsive layout or theme.
4. Spawn `Agent` with `model: "haiku"` and this prompt: `Read <SKILL_DIR>/capture.md. WORK=<path>. Install, start, and stop commands: <commands>. Dev login: <credentials or none>. Shots: <list>.`
5. Open every returned image. Drop a pair when it shows a login or error page, when the change is not visible, or when it shows a token, personal data, an internal URL, or a local path.
6. Write `<WORK>/section.md`:

   ```markdown
   ## Screenshots

   ### <Screen name> (`/path`)
   | Before | After |
   | --- | --- |
   | ![<name> before](./<slug>-before.png) | ![<name> after](./<slug>-after.png) |
   ```

7. Publish. `<line>` is the `## Test Plan` heading, or the first line after the section where the screenshots belong.

   ```bash
   # Existing PR (body already applied)
   python3 -I "$SKILL_DIR/scripts/publish.py" <WORK> --insert-before '<line>'
   # New PR. Extra arguments go to gh pr create.
   python3 -I "$SKILL_DIR/scripts/publish.py" <WORK> --insert-before '<line>' --title '<title>' --body-file <file> --assignee @me
   ```

   - Exit 2 (`INVALID`): fix the reason, or drop the pair from `section.md`, and retry.
   - Exit 1: report the failed uploads. Never rerun `gh pr create`.
