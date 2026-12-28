"""Select Docker builds from the files used by the three build contexts."""

import json
import os
import subprocess
import sys

ALL = {"app", "translation", "git-bridge"}


def targets(paths):
    selected = set()
    for path in paths:
        if path in {
            ".github/workflows/build.yml",
            ".github/workflows/build-pr.yml",
            ".github/scripts/build_targets.py",
        } or path.startswith(".github/actions/build-image/"):
            return ALL
        if path.startswith("services/git-bridge/"):
            relative = path.removeprefix("services/git-bridge/")
            if relative.startswith("src/") or relative in {
                "Dockerfile.local", "Dockerfile.local.dockerignore", ".dockerignore",
                "pom.xml", "LICENSE", "conf/envsubst_template.json",
                "render-config.py", "start-local.sh",
            }:
                selected.add("git-bridge")
        elif path.startswith("translation-service/app/") or path in {
            "translation-service/Dockerfile", "translation-service/requirements.txt",
            "translation-service/.dockerignore", "translation-service/Dockerfile.dockerignore",
        }:
            selected.add("translation")
        elif path.startswith((
            "services/", "libraries/", "tools/migrations/", ".yarn/patches/",
            "server-ce/", ".github/actions/build-base-images/",
        )) or path in {
            "package.json", "yarn.lock", ".yarnrc.yml", ".pnp.register.mjs",
            ".dockerignore", "Dockerfile.jp-base", "Dockerfile.jp-base.dockerignore",
            ".github/workflows/base.yml",
        }:
            selected.add("app")
    return selected


def git(*args):
    return subprocess.check_output(["git", *args])


def changes(event, base, head, last_success):
    if event in {"workflow_dispatch", "schedule"}:
        return None, ""
    try:
        if not base or not head or base == "0" * 40:
            raise ValueError("missing revision")
        recover = False
        if event == "pull_request":
            base = git("merge-base", base, head).decode().strip()
        elif event == "push":
            # An earlier run may have failed or been replaced in the concurrency queue.
            if not last_success:
                raise ValueError("no previous successful build")
            if last_success != base:
                git("merge-base", "--is-ancestor", last_success, head)
                base = last_success
                recover = True
        else:
            raise ValueError("unexpected event")

        # Treat moves as a deletion and an addition, even across build contexts.
        options = ("--name-only", "--no-renames", "-z")
        if recover:
            # A failed workflow may already have published one image. Include
            # intermediate changes even if the next push reverted them.
            diff = git(
                "log", "--first-parent", "--diff-merges=first-parent", "--format=",
                *options, f"{base}..{head}", "--",
            )
        else:
            diff = git("diff", *options, base, head, "--")
        print(f"Comparing {base}..{head}", file=sys.stderr)
        return {os.fsdecode(path) for path in diff.split(b"\0") if path}, f"{base}..{head}"
    except (ValueError, subprocess.CalledProcessError) as error:
        print(f"::warning::Cannot determine changed files ({error}). Building all images.", file=sys.stderr)
        return None, ""


def plan(event, base, head, last_success):
    paths, revisions = changes(event, base, head, last_success)
    if event == "workflow_dispatch" and last_success and head:
        # A manual release rebuilds every image. Check changes since main last passed.
        try:
            ancestor = git("merge-base", last_success, head).decode().strip()
            revisions = f"{ancestor}..{head}"
        except subprocess.CalledProcessError:
            pass
    images = ALL if paths is None else targets(paths)
    return images, checks(paths, revisions, images)


def checks(paths, revisions, images):
    # Test-only files can live outside the Docker build contexts.
    ci = (".github/workflows/", ".github/scripts/", ".github/actions/")
    full = paths is None or any(path.startswith(ci) for path in paths)
    paths = paths or set()
    js = (".js", ".mjs", ".cjs", ".ts", ".jsx", ".tsx")
    manifests = ("yarn.lock", "package.json", "requirements.txt", "pom.xml")
    return {
        "range": revisions,
        "web": full or "app" in images or any(p.endswith(js) for p in paths),
        "tex": full or "app" in images or "docs/samples/test-ja-paper.tex" in paths,
        "translation": full or any(p.startswith("translation-service/") for p in paths),
        "bridge": full or any(p.startswith("services/git-bridge/") for p in paths),
        "dependencies": full or any(p.endswith(manifests) for p in paths),
    }


if __name__ == "__main__":
    selected, suites = plan(
        os.environ["GITHUB_EVENT_NAME"], os.getenv("BASE_SHA"),
        os.getenv("HEAD_SHA"), os.getenv("LAST_SUCCESS_SHA"),
    )
    for image in sorted(ALL):
        print(f"{image}={str(image in selected).lower()}")
    print("checks=" + json.dumps(suites))
