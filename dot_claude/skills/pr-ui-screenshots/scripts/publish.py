"""撮った画像を検証し、PR 本文の Screenshots 区間を差し替えて添付する。

使い方:
  # PR がある場合
  python3 -I publish.py WORK [--insert-before TEXT]
  # PR がまだない場合（残りの引数は gh pr create にそのまま渡す）
  python3 -I publish.py WORK --title TITLE --body-file FILE [--insert-before TEXT] [--assignee @me ...]

  WORK/section.md   マーカーなしの Screenshots セクション。画像は ![alt](./<slug>-before.png) の形で参照する。
  WORK/shots/       画像。section.md から参照したものだけを添付する。
  --insert-before   本文にマーカーの区間がないとき、TEXT を含む最初の行の前に区間を置く。
                    指定がない、または一致する行がなければ末尾に置く。

終了コード:
  0  反映した。PR の URL を出力する。
  1  反映したが、アップロードに失敗した画像が残った（1 回やり直した後）。
  2  検証に失敗した。PR には触れていない。理由を出力する。
"""

import argparse
import json
import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pr_body_section  # noqa: E402

REF_RE = re.compile(r"\]\(\./([^)\s]+)\)")
NAME_RE = re.compile(r"(?P<slug>[a-z0-9-]+)-(?P<side>before|after)\.(?:png|jpg)")
PR_URL_RE = re.compile(r"https://\S+/pull/\d+")
MAX_BYTES = 10 * 1024 * 1024
MAX_PAIRS = 5
EMPTY_MARKERS = f"{pr_body_section.START_PREFIX} -->\n{pr_body_section.END}"


class Invalid(Exception):
    pass


def run(cmd, cwd=None):
    return subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)


def check_images(section: str, shots: pathlib.Path) -> list[str]:
    names = list(dict.fromkeys(REF_RE.findall(section)))
    if not names:
        raise Invalid("section.md に ./ で始まる画像の参照がない")
    sides: dict[str, dict[str, str]] = {}
    for n in names:
        m = NAME_RE.fullmatch(n)
        if not m:
            raise Invalid(f"ファイル名が <slug>-before|after.png|jpg の形でない: {n}")
        f = shots / n
        if not f.is_file():
            raise Invalid(f"画像がない: {f}")
        if f.stat().st_size > MAX_BYTES:
            raise Invalid(f"10MB を超えている: {n}（範囲を狭めるか jpeg で撮り直す）")
        sides.setdefault(m["slug"], {})[m["side"]] = n
    for slug, s in sides.items():
        if set(s) != {"before", "after"}:
            raise Invalid(f"Before と After が揃っていない: {slug}")
        if (shots / s["before"]).read_bytes() == (shots / s["after"]).read_bytes():
            raise Invalid(f"Before と After が同一の画像: {slug}（変更が写る状態で撮り直すか、外す）")
    if len(sides) > MAX_PAIRS:
        raise Invalid(f"{len(sides)} 組ある。最大 {MAX_PAIRS} 組")
    return names


def fetch_body(pr: str, repo: str) -> str:
    p = run(["gh", "pr", "view", pr, "-R", repo, "--json", "body", "-q", ".body"])
    if p.returncode != 0:
        raise Invalid(f"gh pr view に失敗した: {p.stderr.strip()}")
    return p.stdout.replace("\r\n", "\n")


def with_markers(body: str, insert_before: str | None) -> str:
    if pr_body_section.find_section(body) is not None or not insert_before:
        return body
    lines = body.split("\n")
    for i, line in enumerate(lines):
        if insert_before in line:
            return "\n".join(lines[:i] + [EMPTY_MARKERS, ""] + lines[i:])
    return body


def attach_flags(names) -> list[str]:
    return [a for n in names for a in ("--attach", f"./{n}")]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("work")
    ap.add_argument("--title")
    ap.add_argument("--body-file")
    ap.add_argument("--insert-before")
    args, extra = ap.parse_known_args()

    work = pathlib.Path(args.work).resolve()
    shots = work / "shots"
    try:
        v = json.loads((work / "vars.json").read_text(encoding="utf-8"))
        repo, pr = v["REPO"], v["PR"]
        section_file = work / "section.md"
        if not section_file.is_file():
            raise Invalid(f"{section_file} がない")
        names = check_images(section_file.read_text(encoding="utf-8"), shots)
        head = run(["git", "-C", v["REPO_ROOT"], "rev-parse", "HEAD"]).stdout.strip()
        if head != v["HEAD_SHA"]:
            raise Invalid("撮影の後に HEAD が動いた。preflight からやり直す")
        if pr:
            if args.title or args.body_file or extra:
                raise Invalid("PR は既にある。--title、--body-file、gh pr create 用の引数は渡さない")
            body = fetch_body(pr, repo)
        else:
            if not (args.title and args.body_file):
                raise Invalid("PR がまだない。--title と --body-file が要る")
            body = pathlib.Path(args.body_file).read_text(encoding="utf-8").replace("\r\n", "\n")
        (work / "body.in.md").write_text(with_markers(body, args.insert_before), encoding="utf-8")
        # 本文は shots に置く。gh は --body-file のあるディレクトリを基準に ./ の参照を解決する
        rc = pr_body_section.replace(
            str(work / "body.in.md"), str(section_file), v["HEAD_SHA"], str(shots / "body.new.md")
        )
        if rc != 0:
            raise Invalid("本文の組み立てに失敗した")
    except pr_body_section.MalformedBody:
        print("INVALID: PR 本文のマーカーが壊れている（本文は直さない）")
        return 2
    except (Invalid, OSError, KeyError, ValueError) as e:
        print(f"INVALID: {e}")
        return 2

    if pr:
        cmd = ["gh", "pr", "edit", pr, "-R", repo, "--body-file", "body.new.md"]
    else:
        cmd = ["gh", "pr", "create", "-R", repo, "--head", v["BRANCH"], "--base", v["BASE_BRANCH"],
               "--title", args.title, "--body-file", "body.new.md", *extra]
    p = run(cmd + attach_flags(names), cwd=shots)
    if not pr:
        urls = PR_URL_RE.findall(p.stdout)
        if not urls:
            print(f"INVALID: gh pr create に失敗した: {p.stderr.strip()}")
            return 2
        pr = v["PR"] = urls[-1]
        (work / "vars.json").write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding="utf-8")
        with (work / "vars.sh").open("a", encoding="utf-8") as f:
            f.write(f"PR='{pr}'\n")
    elif p.returncode != 0:
        print(f"gh pr edit が非 0 で終了した: {p.stderr.strip()}", file=sys.stderr)

    def remaining() -> list[str]:
        left = set(REF_RE.findall(fetch_body(pr, repo)))
        return [n for n in names if n in left]

    try:
        left = remaining()
        if left:  # 失敗した画像だけを 1 回やり直す。gh pr create はやり直さない
            (shots / "body.retry.md").write_text(fetch_body(pr, repo), encoding="utf-8")
            run(["gh", "pr", "edit", pr, "-R", repo, "--body-file", "body.retry.md"] + attach_flags(left),
                cwd=shots)
            left = remaining()
    except Invalid as e:
        print(f"PR: {pr}")
        print(f"反映の確認に失敗した: {e}")
        return 1
    print(f"PR: {pr}")
    if left:
        print("アップロードに失敗した画像: " + ", ".join(left))
        return 1
    print(f"載せた画像: {len(names)} 枚")
    return 0


if __name__ == "__main__":
    sys.exit(main())
