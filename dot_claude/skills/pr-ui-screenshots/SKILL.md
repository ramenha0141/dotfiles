---
name: pr-ui-screenshots
description: Web UI の見た目が変わる差分（コンポーネント、ページ、テンプレート、CSS やスタイル、レイアウト、アイコン、画面の文言）を含む GitHub の PR を作成・更新するとき（gh pr create、gh pr edit、スタックの submit、PR があるブランチへの push）に使う。ユーザーがスクリーンショットを頼んでいなくても使う。PR に画面の変更前後のスクリーンショットや比較画像を載せたいときにも使う。
---

# PR に UI の変更前後のスクリーンショットを載せる

## 概要

変更前（Before）と変更後（After）を比較できる画面だけを撮り、PR 本文に表で載せる。比較できない画面は載せない。

- PR の作り方（タイトル、テンプレート、assignee、スタックなど）は、リポジトリとユーザーの規約に従う。この skill が足すのは、本文の Screenshots セクションと画像の添付だけ
- 対象は、いま checkout しているブランチの PR 1 つ。スタックでは、UI の差分があるレイヤーを checkout して、レイヤーごとに繰り返す
- 前提の確認と PR への反映はスクリプトが行う。エージェントが判断するのは、撮るかどうか、どの画面をどう撮るか、画像を載せてよいか
- `SKILL_DIR` は、この SKILL.md があるディレクトリを指す
- 必要なもの: git、python3、`--attach` に対応した gh、agent-browser。足りないものをインストールしない
- 起動方法や認証情報をユーザーに聞かない。スキップしたことと理由は PR に書かず、最終報告にだけ書く

## 1. 撮るかどうかを判定する

リポジトリの中で実行する。

```bash
python3 -I "$SKILL_DIR/scripts/preflight.py"   # PR がまだなく、base が既定のブランチでない場合は --base <branch> を付ける
```

- `SKIP: <理由>`（終了コード 3）が出たら、撮影をしない。§4 の報告へ進む
- `STATUS: ok` が出たら、`WORK`（作業ディレクトリ）と「判定に使う差分」が出力される。以降の値は `$WORK/vars.sh` にある。Bash の呼び出しをまたぐと変数は消えるので、各呼び出しを `source <WORK の絶対パス>/vars.sh` から始め、後で使う値（ポート、起動したプロセス）はこのファイルに書き足す

「判定に使う差分」に、見た目に影響するファイルがなければ撮影をしない。見た目に影響するファイルとは、画面として描画されるものを変えるファイルである（コンポーネント、テンプレート、スタイル、アイコンや画像、画面の文言、ドキュメントサイトのページになる `.md` / `.mdx`）。ロジック、テスト、型、見た目の変わらないリファクタだけなら撮らない。「変わらないこと」を確かめるための撮影もしない。

アプリの起動方法は、プロジェクト固有の skill、CLAUDE.md / AGENTS.md / README、`package.json` の scripts、Makefile、compose ファイルの順に探す。見つからなければ撮影をしない。

## 2. 撮る

撮影はサブエージェントに任せてよい（画面確認やスクリーンショット向けのものが定義されていれば、それを使う）。任せる場合は、`WORK` の絶対パスとこの節の内容を渡し、載せる組の一覧（画面名、パス、ファイル名）と、スキップした画面とその理由を返してもらう。起動したものの片付け（§4）も任せる。

### 撮る画面を選ぶ

`$WORK/changed-all.txt`（PR の差分全体）から、影響する画面と状態（モーダルを開いた状態、エラー表示など）を選ぶ。既存の PR を更新する場合も、すべての組を撮り直す。

- 最大 5 組。モバイル幅やダークモードの組も 1 組と数える。超える場合は代表的な画面を選ぶ
- 新規画面（Before がない）と削除した画面（After がない）は撮らない
- 到達できない画面は撮らない（自動化できない認証、開発用の認証情報がない、マイグレーションのせいで Before が共有 DB で動かない、など）
- 撮れる画面が 1 つも残らなければ、§3 を行わない。既存の区間はそのまま残す

### Before と After を起動する

- Before は `git worktree add --detach "$WORK/before" "$BASE_SHA"` で作る。`BASE_SHA` は merge-base であり、base ブランチの先端ではない
- git 管理外の `.env*` は、同じ相対パスで Before の worktree へコピーする。依存は lockfile どおりにインストールする
- Before で起動するのは、画面を配信するサーバーだけ。DB や API は After と共有する。worktree で compose を起動しない（プロジェクト名が変わり、別の DB ができる）。Before のために別の DB を立てたり、マイグレーションを戻したりしない
- After は `$REPO_ROOT` で起動する。既に動いているサーバーを使い回すのは、`$REPO_ROOT` で起動されたと確かめられた場合だけ
- ポートは空きを探して明示する。使用中だと別のポートへ移るツール（Vite など）では、固定するオプションを付けるか、起動ログから実際のポートを読む
- サーバーはバックグラウンドで起動し、応答するまで待つ。起動に失敗したら撮影をしない

### 撮影する

ブラウザの操作には agent-browser を使う（詳細は agent-browser skill）。Before と After で別のセッションを使い、同じ操作をする。

```bash
source <WORK の絶対パス>/vars.sh
S=$(agent-browser session id --scope worktree --prefix pr-ui-before)   # After は pr-ui-after
agent-browser --session "$S" close 2>/dev/null     # 前回の実行の状態が残っていれば捨てる
agent-browser --session "$S" set viewport 1280 800
agent-browser --session "$S" set media light reduced-motion
agent-browser --session "$S" open "http://localhost:$BEFORE_PORT/settings"
agent-browser --session "$S" wait --load networkidle
agent-browser --session "$S" get url               # 別のオリジン（After 側など）へ飛んでいないかを確かめる
agent-browser --session "$S" screenshot "<セレクタ>" "$WORK/shots/settings-form-before.png"
```

| 変更の範囲 | 撮り方 |
| --- | --- |
| 局所的（ボタン、フォーム、カード、ダイアログなど） | 変更箇所を含み、Before と After の両方にある最も近いまとまりの親要素を、セレクタを指定して撮る。要素を追加した場合や、同じコンポーネントが並ぶ場合も、その親要素を撮る |
| 広範囲（ページ全体のレイアウト、グローバル CSS、離れた複数の領域） | viewport を撮る |
| viewport の外まで及ぶ | `--full` で撮る |

- セレクタは 1 つの要素だけに一致させる。`data-testid`、role、要素の構造を使い、ハッシュ付きのクラス名は使わない。Before と After で同じ領域を指す
- 幅で変わるレイアウトを変えた場合は 390×844 で、テーマや配色を変えた場合は `set media dark reduced-motion` で、同じ画面を両方の側で追加して撮る
- 時刻や乱数で変わる表示は、撮る範囲から外す
- ログインには、リポジトリに書かれた開発用の認証情報だけを使う。オリジンが違うので、両方の側でログインする
- ファイル名は `<slug>-before.png` と `<slug>-after.png`。slug は `[a-z0-9-]` だけで作り、モバイル幅には `-mobile`、ダークモードには `-dark` を付ける
- 10MB を超えたら範囲を狭める。それでも超えたら `--screenshot-format jpeg --screenshot-quality 80` で撮り、拡張子を `.jpg` にする

### 画像を確認する

撮った画像はすべて開いて見る。

- ログイン画面やエラー画面になっていないか。Before と After を取り違えていないか。変更が写っているか
- トークン、実在の人物の個人情報、社内 URL、ローカルのパスが写っていないか。写っていたら、その組は載せない。アップロードした画像は、本文から参照を外しても URL が残り、public リポジトリでは誰でも見られる

## 3. PR に反映する

先にブランチを push する。`gh pr create` は push しない。

Screenshots セクションを、マーカーなしで `$WORK/section.md` に書く。見出しの言語は PR 本文に合わせる。モバイル幅やダークモードの表は、同じ画面の見出しの下に並べる。載せない画像は参照しない。

```markdown
## Screenshots

### 設定画面の保存フォーム (`/settings`)
| Before | After |
| --- | --- |
| ![設定画面の保存フォーム 変更前](./settings-form-before.png) | ![設定画面の保存フォーム 変更後](./settings-form-after.png) |
```

```bash
# PR がある場合。本文は実行時に取得し直される
python3 -I "$SKILL_DIR/scripts/publish.py" "$WORK" --insert-before '<この行の前に置く、という行の一部>'
# PR がまだない場合。規約どおりに書いた本文を --body-file に渡す。残りの引数は gh pr create に渡る
python3 -I "$SKILL_DIR/scripts/publish.py" "$WORK" --title '<タイトル>' --body-file "$WORK/body.md" --assignee @me
```

- 本文にマーカーの区間がなければ、`--insert-before` に一致する最初の行の前（attribution の行の前など）に区間が置かれる。指定しなければ末尾に置かれる。区間があれば差し替えられる
- `INVALID: <理由>`（終了コード 2）は、PR に触れる前の検証で止まったことを表す（片方しかない画像、同一の画像、5 組超、撮影後に HEAD が動いた、など）。理由を直してやり直す。直せない組は section.md から外す
- 終了コード 1 は、アップロードに失敗した画像が残ったことを表す。やり直しは済んでいるので、それ以上は試さず最終報告で伝える。`gh pr create` を手でやり直さない（PR が重複する）

## 4. 片付けと報告

スキップした場合も行う。片付けは、サーバーを起動した側が行う。

- agent-browser の 2 つのセッションを `close` する
- 自分が起動したサーバーを止める。元から動いていたものは止めない
- `git -C "$REPO_ROOT" worktree remove --force "$WORK/before"` を実行する
- 最終報告には、載せた画面と、スキップした画面とその理由を書く。次のことも書く
  - 5 組を超えたため撮らなかった画面
  - 撮れる画面がなく、既存の区間を古いまま残したこと
  - 起動方法が見つからなかった場合は、「CLAUDE.md か README に起動コマンドを書けば撮影できる」という案内

## よくある間違い

| 間違い | 正しい扱い |
| --- | --- |
| 新規画面の After だけ、モバイル幅の After だけなど、片方しかない画像を載せる | 載せない。最終報告にだけ書く |
| 「スクリーンショットを載せていない変更」の節を PR に書く | 最終報告にだけ書く |
| 見た目が変わらない差分を、確認のために撮る | 撮らない |
| 局所的な変更なのに viewport やページ全体を撮る | 変更箇所を含む親要素だけを撮る |
| Before に base ブランチの先端を使う | `$BASE_SHA`（merge-base）を使う |
| worktree をリポジトリの中や `../` に作る | `$WORK/before` に作る |
| `before` / `after` や既定のセッションを使う | `session id` で作った名前を使う |
| Before のために別の DB を立てる | After と共有する。動かない画面はスキップする |
| 本文や表を手で書き換えて `gh pr edit` する | `publish.py` に任せる |
| PR をブラウザで開いて表示を確かめる | `publish.py` の終了コードで判断する |
