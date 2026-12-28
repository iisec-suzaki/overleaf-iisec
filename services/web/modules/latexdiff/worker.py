"""One networkless Compose worker. Only the supervisor can access the queue."""
import json
import os
from pathlib import Path
import re
import resource
import shutil
import signal
import subprocess
import tarfile
import tempfile
import time
import traceback

QUEUE = Path("/run/latexdiff")
UID = 65534
LIMIT = 32 * 1024 * 1024
MODES = {"pdflatex": "-pdf", "xelatex": "-xelatex", "lualatex": "-lualatex"}


def _matching_delimiter(text, start, open_char, close_char):
    """Return index of the matching closing delimiter, honoring escapes/comments."""
    depth = 0
    i = start
    while i < len(text):
        char = text[i]
        if char == "\\":
            i += 2
            continue
        if char == "%":
            newline = text.find("\n", i)
            if newline < 0:
                return -1
            i = newline + 1
            continue
        if char == open_char:
            depth += 1
        elif char == close_char:
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return -1


def _skip_space_comments(text, pos):
    while pos < len(text):
        match = re.match(r"(?:\s|%[^\n]*(?:\n|$))*", text[pos:])
        if not match or not match.group(0):
            break
        pos += len(match.group(0))
        break
    return pos


def _rewrite_fbox_argument(argument):
    prefix_match = re.match(r"(?:\s|%[^\n]*(?:\n|$))*", argument)
    pos = len(prefix_match.group(0)) if prefix_match else 0
    if not argument[pos:].startswith("\\parbox"):
        return None
    next_char = argument[pos + len("\\parbox") : pos + len("\\parbox") + 1]
    if next_char.isalpha():
        return None
    pos += len("\\parbox")
    optional = ""
    while True:
        pos = _skip_space_comments(argument, pos)
        if pos >= len(argument) or argument[pos] != "[":
            break
        end = _matching_delimiter(argument, pos, "[", "]")
        if end < 0:
            return None
        optional += argument[pos : end + 1]
        pos = end + 1
    pos = _skip_space_comments(argument, pos)
    if pos >= len(argument) or argument[pos] != "{":
        return None
    end_width = _matching_delimiter(argument, pos, "{", "}")
    if end_width < 0:
        return None
    width = argument[pos + 1 : end_width]
    pos = _skip_space_comments(argument, end_width + 1)
    if pos >= len(argument) or argument[pos] != "{":
        return None
    end_content = _matching_delimiter(argument, pos, "{", "}")
    if end_content < 0:
        return None
    content = argument[pos + 1 : end_content]
    suffix = argument[end_content + 1 :]
    if not re.fullmatch(r"(?:\s|%[^\n]*(?:\n|$))*", suffix):
        return None
    return (
        argument[:len(prefix_match.group(0))]
        + "\\begin{minipage}"
        + optional
        + "{"
        + width
        + "}"
        + content
        + "\\end{minipage}"
        + suffix
    )


def rewrite_fbox_parbox(text):
    """Rewrite \fbox{\parbox{width}{content}} as one \fbox{minipage}.

    latexdiff treats nested text commands as whole old/new parboxes, producing
    two full-width boxes inside one fbox. A minipage lets latexdiff mark changes
    inside a single box, keeping both deletions and additions.
    """
    result = []
    pos = 0
    while True:
        start = text.find("\\fbox", pos)
        if start < 0:
            result.append(text[pos:])
            break
        after = start + len("\\fbox")
        if after < len(text) and text[after].isalpha():
            result.append(text[pos:after])
            pos = after
            continue
        brace = _skip_space_comments(text, after)
        if brace >= len(text) or text[brace] != "{":
            result.append(text[pos:after])
            pos = after
            continue
        end = _matching_delimiter(text, brace, "{", "}")
        if end < 0:
            result.append(text[pos:])
            break
        argument = text[brace + 1 : end]
        rewritten = _rewrite_fbox_argument(argument)
        if rewritten is None:
            result.append(text[pos : end + 1])
        else:
            result.append(text[pos : brace + 1] + rewritten + "}")
        pos = end + 1
    return "".join(result)


def rewrite_fbox_parbox_tree(root):
    for path in root.rglob("*.tex"):
        text = path.read_text(encoding="utf-8", errors="surrogateescape")
        rewritten = rewrite_fbox_parbox(text)
        if rewritten != text:
            path.write_text(
                rewritten, encoding="utf-8", errors="surrogateescape"
            )


def extract(archive, dest):
    dest.mkdir()
    with tarfile.open(archive, "r:") as tar:
        for item in tar:
            if Path(item.name).is_absolute() or ".." in Path(item.name).parts:
                raise ValueError("アーカイブ内のパスが不正です")
            if item.isdir():
                continue
            if not item.isfile() or item.size > LIMIT or item.issparse():
                raise ValueError("リンクや特殊ファイルは比較できません")
            tar.extract(item, dest, filter="data")
            (dest / item.name).chmod(0o644)


def run(args, cwd, log, timeout, stdout=None):
    env = dict(PATH="/usr/local/bin:/usr/bin:/bin", LANG="C.UTF-8",
               HOME=str(cwd), TMPDIR=str(cwd), openin_any="p", openout_any="p",
               shell_escape="f")
    log.write(("\n$ " + " ".join(args) + "\n").encode())
    with subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                          stdout=stdout or log, stderr=log, user=UID, group=UID,
                          extra_groups=[], start_new_session=True) as proc:
        try:
            code = proc.wait(timeout)
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
    if code:
        raise ValueError(f"{args[0]} が失敗しました（終了コード {code}）")


def compile_diff(job, work, log):
    meta = json.loads((job / "request.json").read_text())
    main = Path(meta["mainFile"])
    if main.is_absolute() or ".." in main.parts or main.suffix.lower() != ".tex":
        raise ValueError("対象ファイルのパスが不正です")
    for side, label in [("old", "比較元"), ("new", "比較先")]:
        extract(job / (side + ".tar"), work / side)
        if not (work / side / main).is_file():
            raise ValueError(f"{label}に {main} がありません")
    rewrite_fbox_parbox_tree(work / "old")
    rewrite_fbox_parbox_tree(work / "new")

    # Use the new revision for images, packages and bibliography files.
    cwd = work / "new" / main.parent
    old, new = work / "old" / main, work / "new" / main
    engine = meta["engine"]
    if engine == "auto":
        source = new.read_text(errors="replace")
        if any(marker in source for marker in ("ltjs", "ltjbook", "luatexja", "lualatex")):
            engine = "lualatex"
        elif any(marker in source for marker in ("uplatex", "jsarticle", "jsbook", "jsreport")):
            engine = "uplatex"
        else:
            engine = "pdflatex"
    with (job / "diff.tmp").open("wb") as tex:
        tex.write(("% latexdiff " + meta["fromSha"] + " -> " + meta["toSha"]
                   + " " + meta["createdAt"] + "\n").encode())
        # --graphics-markup=none: 図のハイライト用 \\let\\includegraphics が
        # \\DIFaddbeginFL に入り、表の \\multicolumn で Misplaced \\omit に
        # なるのを防ぐ（latexdiff --help の work-around 指定）。
        style = meta.get("style") or "CFONT"
        extra_options = meta.get("extraOptions") or []
        run(["latexdiff", "--encoding=utf8", "--flatten",
             "--graphics-markup=none", f"--type={style}",
             *extra_options, str(old), str(new)],
            cwd, log, 120, tex)
    (job / "diff.tmp").rename(job / "diff.tex")
    for extension in ("pdf", "aux", "log", "dvi", "xdv", "fls", "fdb_latexmk", "bbl", "tex"):
        (cwd / ("diff." + extension)).unlink(missing_ok=True)
    shutil.copyfile(job / "diff.tex", cwd / "diff.tex")
    os.chown(cwd, UID, UID)
    args = ["latexmk", "-norc", "-interaction=nonstopmode", "-halt-on-error",
            "-no-shell-escape"]
    if engine in ("platex", "uplatex"):
        bib = "upbibtex" if engine == "uplatex" else "pbibtex"
        args += ["-pdfdvi", "-e", f"$latex='{engine} -kanji=utf8 %O %S'",
                 "-e", "$dvipdf='dvipdfmx %O -o %D %S'", "-e", f"$bibtex='{bib} %O %B'"]
    else:
        args.append(MODES[engine])
    run(args + ["diff.tex"], cwd, log, 300)
    pdf = cwd / "diff.pdf"
    if pdf.is_symlink() or not pdf.is_file() or pdf.stat().st_size > LIMIT:
        raise ValueError("PDF を生成できませんでした")
    shutil.copyfile(pdf, job / "diff.pdf")


def process(job):
    error = ""
    with (job / "log.txt").open("wb", buffering=0) as log:
        try:
            with tempfile.TemporaryDirectory() as tmp:
                work = Path(tmp)
                work.chmod(0o755)
                compile_diff(job, work, log)
        except subprocess.TimeoutExpired as exc:
            error = f"{exc.cmd[0]} が制限時間を超えました"
        except (ValueError, OSError, tarfile.TarError) as exc:
            error = str(exc)
        except Exception:
            traceback.print_exc()
            error = "差分生成に失敗しました"
    result = job / "result.tmp"
    result.write_text(json.dumps({"error": error}))
    result.rename(job / "result.json")


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_FSIZE, (LIMIT, LIMIT))
    while True:
        for ready in QUEUE.glob("*/ready"):
            try:
                ready.rename(ready.with_name("started"))
                process(ready.parent)
            except OSError:
                traceback.print_exc()
        time.sleep(0.5)
