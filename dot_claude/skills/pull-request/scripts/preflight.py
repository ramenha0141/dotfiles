"""撮影の前提を確かめ、作業ディレクトリと判定用の差分を用意する。

使い方（リポジトリの中で実行する）:
  python3 -I preflight.py [--base BRANCH] [--remote NAME] [--work-parent DIR]

  --base         PR がまだない場合の base ブランチ。省略すると既定のブランチ。
  --remote       base を fetch するリモート。省略すると origin。
  --work-parent  作業ディレクトリを作る親。省略すると /work/.tmp。/work に書き込めなければ OS の一時ディレクトリ。

終了コード:
  0  撮影に進める。WORK と差分の一覧を出力し、WORK/vars.sh と WORK/vars.json を書く。
  3  撮影をしない。理由を「SKIP: ...」で出力する。
"""

import argparse
import json
import os
import pathlib
import shlex
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pr_body_section  # noqa: E402

WRITE_PERMISSIONS = {"WRITE", "MAINTAIN", "ADMIN"}
WORK_ROOT = pathlib.Path("/work")


class Skip(Exception):
    pass


def run(cmd, cwd=None):
    return subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)


def out(cmd, cwd=None):
    p = run(cmd, cwd)
    if p.returncode != 0:
        raise Skip(f"`{' '.join(cmd)}` に失敗した: {p.stderr.strip()}")
    return p.stdout.strip()


def default_work_parent():
    """pnpm のストアと同じファイルシステムに置き、install でハードリンクを使えるようにする。"""
    if not os.access(WORK_ROOT, os.W_OK | os.X_OK):
        return None
    parent = WORK_ROOT / ".tmp"
    parent.mkdir(mode=0o700, exist_ok=True)
    return parent


def preflight(args) -> dict:
    for tool in ("git", "gh", "agent-browser"):
        if not shutil.which(tool):
            raise Skip(f"{tool} が見つからない")
    root = out(["git", "rev-parse", "--show-toplevel"])
    branch = out(["git", "branch", "--show-current"], root)
    if not branch:
        raise Skip("detached HEAD なので、対象の PR を決められない")
    for sub in ("create", "edit"):
        if "--attach" not in out(["gh", "pr", sub, "--help"]):
            raise Skip(f"gh pr {sub} に --attach がない（gh が古い）")

    info = json.loads(
        out(["gh", "repo", "view", "--json", "nameWithOwner,viewerPermission,defaultBranchRef"], root)
    )
    repo = info["nameWithOwner"]
    if info["viewerPermission"] not in WRITE_PERMISSIONS:
        raise Skip(f"{repo} への書き込み権限がない（{info['viewerPermission']}）")

    prs = json.loads(
        out(["gh", "pr", "list", "-R", repo, "--head", branch, "--state", "open",
             "--json", "url,baseRefName,body"], root)
    )
    pr = prs[0] if prs else None
    base = pr["baseRefName"] if pr else (args.base or info["defaultBranchRef"]["name"])
    out(["git", "fetch", args.remote, base], root)
    base_sha = out(["git", "merge-base", f"{args.remote}/{base}", "HEAD"], root)
    head_sha = out(["git", "rev-parse", "HEAD"], root)

    if out(["git", "status", "--porcelain", "--untracked-files=no"], root):
        raise Skip("未コミットの変更がある（After が HEAD と一致しない）")

    all_changed = out(["git", "diff", "--name-only", f"{base_sha}..HEAD"], root).splitlines()
    judged, prev_sha, has_section = all_changed, "", False
    if pr:
        try:
            m = pr_body_section.find_section(pr["body"].replace("\r\n", "\n"))
        except pr_body_section.MalformedBody:
            raise Skip("PR 本文のマーカーが壊れている（本文は直さない）")
        has_section = m is not None
        sha = m.group("sha") if m else None
        if sha and run(["git", "merge-base", "--is-ancestor", sha, "HEAD"], root).returncode == 0:
            prev_sha = sha
            since = set(out(["git", "diff", "--name-only", f"{sha}..HEAD"], root).splitlines())
            judged = [f for f in all_changed if f in since]
    if not judged:
        raise Skip("判定に使う差分が空" + ("（前回の撮影から変わっていない）" if prev_sha else ""))

    work = pathlib.Path(tempfile.mkdtemp(prefix="pr-ui-screenshots.", dir=args.work_parent or default_work_parent()))
    (work / "shots").mkdir()
    v = {
        "WORK": str(work),
        "REPO_ROOT": root,
        "REPO": repo,
        "BRANCH": branch,
        "PR": pr["url"] if pr else "",
        "BASE_BRANCH": base,
        "BASE_SHA": base_sha,
        "HEAD_SHA": head_sha,
        "PREV_SHA": prev_sha,
        "HAS_SECTION": "1" if has_section else "",
    }
    (work / "vars.json").write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding="utf-8")
    (work / "vars.sh").write_text(
        "".join(f"{k}={shlex.quote(val)}\n" for k, val in v.items()), encoding="utf-8"
    )
    (work / "changed-all.txt").write_text("\n".join(all_changed) + "\n", encoding="utf-8")
    v["_judged"] = judged
    return v


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base")
    ap.add_argument("--remote", default="origin")
    ap.add_argument("--work-parent")
    args = ap.parse_args()
    try:
        v = preflight(args)
    except Skip as e:
        print(f"SKIP: {e}")
        return 3
    print("STATUS: ok")
    print(f"WORK: {v['WORK']}")
    print(f"PR: {v['PR'] or 'まだない'}")
    print(f"BASE: {v['BASE_BRANCH']} @ {v['BASE_SHA']}")
    print(f"既存の Screenshots 区間: {'あり' if v['HAS_SECTION'] else 'なし'}")
    scope = f"{v['PREV_SHA'][:12]} 以降" if v["PREV_SHA"] else "PR の差分全体"
    print(f"判定に使う差分（{scope}、{len(v['_judged'])} 件）:")
    for f in v["_judged"]:
        print(f"  {f}")
    print(f"PR の差分全体: {v['WORK']}/changed-all.txt")
    return 0


if __name__ == "__main__":
    sys.exit(main())
