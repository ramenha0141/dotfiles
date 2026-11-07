"""PR 本文の pr-ui-screenshots セクションを読み書きする。

使い方:
  python3 -I pr_body_section.py get-sha BODY_FILE
      セクションの開始マーカーに記録した SHA を出力する。
      セクションがない、または SHA が記録されていなければ何も出力せず終了コード 1。

  python3 -I pr_body_section.py replace BODY_FILE SECTION_FILE SHA OUT_FILE
      BODY_FILE のセクションを SECTION_FILE の内容で差し替えた本文を OUT_FILE に書く。
      セクションがなければ末尾に追加する。BODY_FILE が存在しなければ空の本文として扱う。
      SECTION_FILE にはマーカーを含めない。空のマーカー（sha なし）も差し替えの対象になる。

どちらも、開始マーカーと終了マーカーが 1 つずつ正しい順で揃っていない本文には終了コード 2 で止まる。
"""

import pathlib
import re
import sys

START_PREFIX = "<!-- pr-ui-screenshots:start"
END = "<!-- pr-ui-screenshots:end -->"
START = START_PREFIX + " sha={sha} -->"
SECTION_RE = re.compile(
    r"<!-- pr-ui-screenshots:start(?: sha=(?P<sha>[0-9a-fA-F]+))? -->.*?<!-- pr-ui-screenshots:end -->",
    re.DOTALL,
)


class MalformedBody(Exception):
    pass


def read_text(path: str) -> str:
    p = pathlib.Path(path)
    if not p.exists():
        return ""
    return p.read_text(encoding="utf-8").replace("\r\n", "\n")


def find_section(body: str):
    starts = body.count(START_PREFIX)
    ends = body.count(END)
    if starts == 0 and ends == 0:
        return None
    m = SECTION_RE.search(body)
    if starts != 1 or ends != 1 or not m:
        raise MalformedBody(
            f"markers are malformed (start={starts}, end={ends}); fix the PR body by hand"
        )
    return m


def get_sha(body_file: str) -> int:
    m = find_section(read_text(body_file))
    if not m or not m.group("sha"):
        return 1
    print(m.group("sha"))
    return 0


def replace(body_file: str, section_file: str, sha: str, out_file: str) -> int:
    if not re.fullmatch(r"[0-9a-fA-F]{7,64}", sha):
        print(f"invalid sha: {sha}", file=sys.stderr)
        return 2
    if not pathlib.Path(section_file).exists():
        print(f"section file not found: {section_file}", file=sys.stderr)
        return 2
    section = read_text(section_file).strip("\n")
    if not section.strip():
        print(f"section file is empty: {section_file}", file=sys.stderr)
        return 2
    if START_PREFIX in section or END in section:
        print("section file must not contain markers", file=sys.stderr)
        return 2
    body = read_text(body_file)
    block = f"{START.format(sha=sha)}\n{section}\n{END}"
    m = find_section(body)
    if m:
        new_body = body[: m.start()] + block + body[m.end() :]
    else:
        new_body = f"{body.rstrip()}\n\n{block}\n" if body.strip() else f"{block}\n"
    pathlib.Path(out_file).write_text(new_body, encoding="utf-8")
    return 0


def main(argv: list[str]) -> int:
    try:
        if len(argv) == 3 and argv[1] == "get-sha":
            return get_sha(argv[2])
        if len(argv) == 6 and argv[1] == "replace":
            return replace(*argv[2:])
    except MalformedBody as e:
        print(str(e), file=sys.stderr)
        return 2
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
