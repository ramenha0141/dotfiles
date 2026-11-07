---
name: pr-ui-screenshots
description: Web UI の見た目が変わる差分（コンポーネント、ページ、テンプレート、CSS やスタイル、レイアウト、アイコン、画面の文言）を含む GitHub の PR を作成・更新するとき（gh pr create、gh pr edit、gh stack submit、PR があるブランチへの push）に使う。ユーザーがスクリーンショットを頼んでいなくても使う。PR に画面の変更前後のスクリーンショットや比較画像を載せたいときにも使う。
---

# PR に UI の変更前後のスクリーンショットを載せる

## 概要

変更前（Before）と変更後（After）を比較できる画面だけを撮り、PR 本文に表で載せる。比較できない画面は載せない。

- PR の作り方（assignee、テンプレート、gh-stack など）は既存の規約に従う。この skill が足すのは、本文の Screenshots セクションと `--attach` だけ
- メインセッションとサブエージェントのどちらで実行するかは、実行するセッションが決める。撮影を任せる場合は、依頼する側が `WORK` を絶対パスで決めて渡し、`$WORK/shots` の画像のパスと撮った画面の一覧を返してもらう
- ブラウザの操作には agent-browser を使う。コマンドの詳細は agent-browser skill を参照する
- Bash の呼び出しをまたぐと、変数も cd も引き継がれない。値は `$WORK/vars.sh` に書き足していき、各コードブロックは `source <WORK の絶対パス>/vars.sh` から始める
- 途中でスキップする場合も、§5 の片付けと報告は行う

## 1. 準備して、実行するかを判定する

リポジトリのルートで、作業ディレクトリと変数を用意する。`WORK` は実行ごとに新しく作る。セッションの scratchpad があればその配下に、なければ `mktemp -d` で作る。リポジトリの中や `../` には作らない。

```bash
cd <リポジトリのルート> || exit 1
WORK=$(mktemp -d "<scratchpad>/pr-ui-screenshots.XXXX")
mkdir -p "$WORK/shots"
echo "$WORK"     # この値を、以降の source の絶対パスに使う
{
  echo "WORK='$WORK'"
  echo "REPO_ROOT='$(git rev-parse --show-toplevel)'"
  echo "REPO='$(gh repo view --json nameWithOwner -q .nameWithOwner)'"
  echo "BRANCH='$(git branch --show-current)'"
  echo "SECTION_PY='$HOME/.claude/skills/pr-ui-screenshots/scripts/pr_body_section.py'"
} > "$WORK/vars.sh"
```

PR と base を決める。PR がない場合の `BASE_BRANCH` は、これから作る PR の base である（gh-stack なら親レイヤーのブランチ）。決まっていなければ既定のブランチにする。

```bash
source <WORK の絶対パス>/vars.sh
PR=$(gh pr list -R "$REPO" --head "$BRANCH" --state open --json url -q '.[0].url // empty')   # 空なら open の PR はまだない
BASE_BRANCH=$(gh pr list -R "$REPO" --head "$BRANCH" --state open --json baseRefName -q '.[0].baseRefName // empty')
[ -n "$BASE_BRANCH" ] || BASE_BRANCH='main'   # PR がない場合は、これから作る PR の base に書き換える
git -C "$REPO_ROOT" fetch origin "$BASE_BRANCH"
BASE_SHA=$(git -C "$REPO_ROOT" merge-base "origin/$BASE_BRANCH" HEAD)
echo "PR='$PR'; BASE_BRANCH='$BASE_BRANCH'; BASE_SHA='$BASE_SHA'" >> "$WORK/vars.sh"
```

判定に使う差分を出す。既存の PR に前回の sha が記録されていれば、それ以降に変わったファイルのうち PR の差分に含まれるものだけを使う。sha がない場合や、rebase などで HEAD の祖先でなくなった場合は、PR の差分全体を使う。

```bash
source <WORK の絶対パス>/vars.sh; cd "$REPO_ROOT"
CHANGED=$(git diff --name-only "$BASE_SHA"..HEAD)
if [ -n "$PR" ]; then
  gh pr view "$PR" -R "$REPO" --json body -q .body > "$WORK/body.md"
  PREV_SHA=$(python3 -I "$SECTION_PY" get-sha "$WORK/body.md"); RC=$?
  [ "$RC" -eq 2 ] && { echo 'MALFORMED: マーカーが壊れているので撮影をしない'; exit 2; }
  if [ -n "$PREV_SHA" ] && git merge-base --is-ancestor "$PREV_SHA" HEAD; then
    CHANGED=$(comm -12 <(git diff --name-only "$PREV_SHA"..HEAD | sort) <(printf '%s\n' "$CHANGED" | sort))
  fi
fi
printf '%s\n' "$CHANGED"
```

この差分は、撮るかどうかの判定だけに使う。撮る画面は §3 で、PR の差分全体（`$BASE_SHA..HEAD`）から選ぶ。

「見た目に影響するファイル」とは、画面として描画されるものを変えるファイルである。コンポーネント、テンプレート、スタイル、アイコンや画像、画面の文言、ドキュメントサイトのページになる `.md` / `.mdx` が当たる。

次のどれかに当たる場合は、撮影をしない。

- 判定に使う差分に、見た目に影響するファイルがない（ロジック、テスト、型、見た目の変わらないリファクタだけ）。「変わらないこと」を確かめるための撮影もしない
- `command -v agent-browser` が失敗する。インストールはしない
- `gh pr create --help` と `gh pr edit --help` に `--attach` がない
- `gh repo view "$REPO" --json viewerPermission -q .viewerPermission` が `WRITE`、`MAINTAIN`、`ADMIN` のどれでもない
- `pr_body_section.py` が終了コード 2 で止まった（本文のマーカーが壊れている）。本文は直さない
- アプリの起動方法が見つからない。探す順は、プロジェクト固有の skill、CLAUDE.md / AGENTS.md / README、`package.json` の scripts、Makefile、compose ファイル。起動方法や認証情報をユーザーに聞かない

次のどれかに当たる画面は撮らない。

- 新規画面（Before がない）、削除した画面（After がない）。After だけ、Before だけの画像は載せない
- 画面に到達できない。自動化できない認証がある、開発用の認証情報がない、マイグレーションのせいで base 側が共有 DB で動かない、などの場合

撮れる画面が 1 つも残らなければ、撮影をしない。既存の PR に区間がある場合は、その区間をそのまま残す。スキップしたことと理由は PR に書かず、最終報告にだけ書く。

## 2. Before と After を起動する

```bash
source <WORK の絶対パス>/vars.sh; cd "$REPO_ROOT"
git worktree add --detach "$WORK/before" "$BASE_SHA"
# git 管理外の .env* を同じ相対パスへコピーする
git ls-files -o -i --exclude-standard --directory | grep -E '(^|/)\.env(\.[^/]*)?$' \
  | while read -r f; do mkdir -p "$WORK/before/$(dirname "$f")" && cp "$f" "$WORK/before/$f"; done
BEFORE_PORT=$(python3 -I -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
echo "BEFORE_PORT='$BEFORE_PORT'" >> "$WORK/vars.sh"
echo "BEFORE_SESSION='$(agent-browser session id --scope worktree --prefix pr-ui-before)'" >> "$WORK/vars.sh"
echo "AFTER_SESSION='$(agent-browser session id --scope worktree --prefix pr-ui-after)'" >> "$WORK/vars.sh"
```

1. Before の worktree で、lockfile どおりに依存をインストールする（`npm ci`、`pnpm install --frozen-lockfile`、`yarn install --immutable` など）。`$REPO_ROOT` に依存が入っていなければ、そちらにも入れる
2. Before を worktree で、After を `$REPO_ROOT` で、バックグラウンドで起動する（Bash ツールの `run_in_background` など）。ログは `$WORK/before.log` と `$WORK/after.log` に出す
   - Before で起動するのは画面を配信するサーバーだけ。DB や API は After と共有し、worktree で compose を起動しない（プロジェクト名が変わり、別の DB ができる）。Before のために別の DB を立てたり、マイグレーションを戻したりしない
   - Before のポートは、起動コマンドのポート指定か環境変数で `$BEFORE_PORT` を渡す
   - 指定したポートが使用中だと別のポートへ移るツール（Vite など）では、`--strictPort` のようなオプションで固定するか、起動ログから実際のポートを読む
   - 既に動いているサーバーを After に使い回すのは、`$REPO_ROOT` で起動されたと確かめられた場合だけ（例: `ss -ltnp` で PID を調べ、`readlink /proc/<PID>/cwd` を見る）。使い回さない場合は、After のポートも空きを探して決める
   - 決まった `AFTER_PORT` と、自分が起動したもの（バックグラウンドのタスクや PID、compose を起動したかどうか）を `vars.sh` に書き足す。§5 で止めるのに使う
3. 起動を待つ。`curl -sf --retry 60 --retry-connrefused --retry-delay 1 -o /dev/null "http://localhost:$PORT/"` を Before と After のそれぞれで実行する
4. 起動に失敗したら、撮影をしない

## 3. 撮る

PR の差分全体から、影響する画面と状態（モーダルを開いた状態、エラー表示など）を推定する。

- 撮るのは最大 5 組まで。モバイル幅とダークモードの組も 1 組と数える。超える場合は代表的な画面を選ぶ
- 既存の PR を更新する場合も、すべての組を Before と After の両方で撮り直す

Before と After のそれぞれのセッションで、同じ操作を行う。

```bash
source <WORK の絶対パス>/vars.sh
for side in before after; do
  if [ "$side" = before ]; then S=$BEFORE_SESSION; P=$BEFORE_PORT; else S=$AFTER_SESSION; P=$AFTER_PORT; fi
  agent-browser --session "$S" set viewport 1280 800
  agent-browser --session "$S" set media light reduced-motion
  agent-browser --session "$S" open "http://localhost:$P/settings"
  # 必要ならここでログインや click などを行い、撮る状態を作る（セレクタは事前に snapshot -i で調べる）
  agent-browser --session "$S" wait "<対象のセレクタ>"
  agent-browser --session "$S" get url      # ポートが $P のままか（.env の URL 設定で別のオリジンへ飛んでいないか）を確かめる
  agent-browser --session "$S" screenshot "<対象のセレクタ>" "$WORK/shots/settings-form-$side.png"
done
```

| 変更の範囲 | 撮り方 |
| --- | --- |
| 局所的（ボタン、フォーム、カード、ダイアログ、ヘッダー内のリンクなど） | 変更箇所を含み、Before と After の両方にある最も近いまとまりの親要素を `screenshot "<セレクタ>"` で撮る。要素を新しく追加した場合も、その親要素を撮る。同じコンポーネントが複数並ぶ場合は、それらを並べている親要素を撮る |
| 広範囲（ページ全体のレイアウト、グローバル CSS、離れた複数の領域にまたがる変更など） | viewport を `screenshot <path>` で撮る |
| viewport の外まで及ぶ | `screenshot --full <path>` で撮る |

- セレクタは 1 つの要素だけに一致させる。`data-testid`、role、要素の構造を使い、ハッシュ付きのクラス名（CSS Modules など）は使わない
- Before と After で同じセレクタを使う。DOM が変わって同じセレクタが使えない場合は、同じ領域を指すセレクタを Before と After でそれぞれ決める
- 幅で変わるレイアウト（メディアクエリやブレークポイントなど）を変えた場合は `set viewport 390 844` で、テーマや配色を変えた場合は `set media dark reduced-motion` で、同じ画面を Before と After の両方で追加して撮る
- ログインには、リポジトリに書かれた開発用の認証情報だけを使う。オリジンが違うので、Before と After でそれぞれログインする
- ファイル名は `<slug>-before.png` と `<slug>-after.png` にする。モバイル幅は `-mobile`、ダークモードは `-dark` を slug に付ける。slug は `[a-z0-9-]` だけで作る
- 画像が 10MB を超えたら（`stat -c '%s %n' "$WORK"/shots/*` で確かめる）、範囲を狭めて撮り直す。それでも超えたら `--screenshot-format jpeg --screenshot-quality 80` で撮り、拡張子を `.jpg` にする

撮った画像はすべて Read で開いて確認する。

- ログイン画面やエラー画面になっていないか
- Before と After を取り違えていないか
- トークン、実在の人物の個人情報、社内 URL、ローカルのパスなどが写っていないか。写っていたら、その組は載せない。アップロードした画像は、本文から参照を外しても URL が残る。public リポジトリでは誰でも見られる

## 4. PR に反映する

この節の直前に、ブランチを push する（`git -C "$REPO_ROOT" push -u origin "$BRANCH"`）。`gh pr create --head` は push しない。

Screenshots セクションを、マーカーなしで `$WORK/section.md` に書く。見出しの言語は PR 本文に合わせる。モバイル幅やダークモードの表は、同じ画面の見出しの下に並べる。

```markdown
## Screenshots

### 設定画面の保存フォーム (`/settings`)
| Before | After |
| --- | --- |
| ![設定画面の保存フォーム 変更前](./settings-form-before.png) | ![設定画面の保存フォーム 変更後](./settings-form-after.png) |
```

`$WORK/body.md` を用意する。

- PR がまだない場合: 既存の規約どおりに本文を書く
- PR がある場合（`gh stack submit` の後を含む）: `gh pr edit` の直前に、`gh pr view "$PR" -R "$REPO" --json body -q .body > "$WORK/body.md"` で取得し直す。間を空けると、その間に他の人が編集した内容を上書きしてしまう

`body.md` にマーカーの区間がなければ、Screenshots を置きたい位置（attribution の行より前など）に空のマーカーを入れる。

```markdown
<!-- pr-ui-screenshots:start -->
<!-- pr-ui-screenshots:end -->
```

本文を組み立てる。

```bash
source <WORK の絶対パス>/vars.sh
python3 -I "$SECTION_PY" replace "$WORK/body.md" "$WORK/section.md" "$(git -C "$REPO_ROOT" rev-parse HEAD)" "$WORK/body.new.md"
```

`replace` はマーカーの区間を差し替える。区間がなければ本文の末尾に追加する。開始マーカーには HEAD の sha が記録され、次回の判定に使われる。

gh は、本文中の参照のうち `--attach` に渡したものと同じ文字列だけを、アップロード先の URL に置き換える。そのため次のように実行する。

- `$WORK/shots` に cd したサブシェルで実行し、本文と `--attach` の両方で `./<ファイル名>` と書く
- 添付したファイルはすべて本文から参照する。参照がないファイルは本文の末尾に追加されてしまう
- `$WORK/shots` はリポジトリの外なので、`-R "$REPO"` を付ける

```bash
source <WORK の絶対パス>/vars.sh
# PR がまだない場合（--title と、既存の規約どおりのフラグを足す）。出力される URL を PR に入れて vars.sh に書き足す
PR=$(cd "$WORK/shots" && gh pr create -R "$REPO" --head "$BRANCH" --base "$BASE_BRANCH" --title "<タイトル>" \
  --body-file "$WORK/body.new.md" --attach ./settings-form-before.png --attach ./settings-form-after.png)
echo "PR='$PR'" >> "$WORK/vars.sh"
# PR がある場合
(cd "$WORK/shots" && gh pr edit "$PR" -R "$REPO" --body-file "$WORK/body.new.md" \
  --attach ./settings-form-before.png --attach ./settings-form-after.png)
```

反映したら、アップロードに失敗した画像が残っていないかを確認する。

```bash
source <WORK の絶対パス>/vars.sh
[ -n "$PR" ] || { echo 'PR が空'; exit 2; }
BODY=$(gh pr view "$PR" -R "$REPO" --json body -q .body) || { echo 'gh pr view に失敗'; exit 2; }
printf '%s\n' "$BODY" | grep -E '\]\(\./[a-z0-9-]+\.(png|jpe?g)\)'
```

何も出力されずに終わったら（grep の終了コードは 1）、成功している。一致した行は、アップロードに失敗した画像である。gh は一部が失敗しても PR を作成・更新し、非 0 で終了する。

失敗した画像がある場合は、次の手順で 1 回だけやり直す。やり直しても残る場合は、それ以上は試さず最終報告で伝える。

1. `gh pr create` はやり直さない（PR が重複する）
2. 本文を `body.md` に取得し直す
3. `replace` を通さずに、取得した本文をそのまま `--body-file` に渡す
4. `--attach` には失敗した画像だけを付け、サブシェルで `gh pr edit` を実行する

## 5. 片付けと報告

片付けは、サーバーを起動した側（撮影を任せた場合は任された側）が行う。

- `agent-browser --session "$BEFORE_SESSION" close` と `agent-browser --session "$AFTER_SESSION" close` を実行する
- 自分が起動したサーバーや compose のスタックを止める。元から動いていたものは止めない
- `git -C "$REPO_ROOT" worktree remove --force "$WORK/before"` を実行する
- 最終報告には、載せた画面と、スキップした画面とその理由を書く。次のことも書く
  - 5 組を超えたため撮らなかった画面
  - 撮れる画面がなく、既存の区間を古いまま残したこと
  - 起動方法が見つからずにスキップした場合は、「CLAUDE.md に起動コマンドを書けば撮影できる」という案内

## よくある間違い

| 間違い | 正しい扱い |
| --- | --- |
| Before に `origin/<base>` の先端を使う | `git merge-base` の結果を使う |
| 新規画面の After だけ、モバイル幅の After だけなど、片方しかない画像を載せる | 載せない。最終報告にだけ書く |
| 「スクリーンショットを載せていない変更」の節を PR に書く | 最終報告にだけ書く |
| 見た目が変わらない差分を、確認のために撮る | 撮らない |
| 局所的な変更なのに viewport やページ全体を撮る | 変更箇所を含む親要素だけを撮る |
| worktree を `../<repo>-before` に作る | `$WORK/before` に作る |
| `before` / `after` や既定のセッションを使う | `session id` で作った名前を使う |
| Before のために別の DB を立てる | After と共有する。動かない画面はスキップする |
| 表のセルを手で書き換えて本文を更新する | `pr_body_section.py replace` でマーカーの区間を差し替える |
| 別の Bash 呼び出しで、前の呼び出しで定義した変数を使う | `source <WORK の絶対パス>/vars.sh` から始める |
| `$WORK/shots` に cd したあと、`-R` を付けずに gh を実行する | `-R "$REPO"` を付ける。`gh pr create` には `--head` と `--base` も付ける |
| PR をブラウザで開いて表示を確かめる | `gh pr view --json body` で `./` の参照が残っていないかを確かめる |
| 添付が一部失敗したときに `gh pr create` をやり直す | PR は作成済みなので、`gh pr edit` で補う |
