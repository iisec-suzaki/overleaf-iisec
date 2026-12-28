"""One networkless Compose worker. Only the supervisor can access the queue."""
import json
import os
from pathlib import Path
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
        style = meta.get("style") or "UNDERLINE"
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
