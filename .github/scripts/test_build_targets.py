import io
import subprocess
import tempfile
import unittest
from contextlib import chdir, redirect_stderr
from pathlib import Path

from build_targets import ALL, checks, plan, targets
from dependencies import findings


def select(*args):
    return plan(*args)[0]


class SelectionTest(unittest.TestCase):
    def setUp(self):
        # Expected fallback warnings must not create annotations in the test job.
        self.enterContext(redirect_stderr(io.StringIO()))


class BuildTargetsTest(SelectionTest):
    def test_checks_without_rebuild(self):
        for path, expected in [
            ("translation-service/tests/test_translation.py", {"translation"}),
            ("services/git-bridge/tests/test_render_config.py", {"bridge"}),
            ("README.md", set()),
            ("docs/samples/test-ja-paper.tex", {"tex"}),
        ]:
            self.assertEqual(targets([path]), set())
            jobs = checks([path], "", set())
            self.assertEqual({name for name, enabled in jobs.items() if enabled}, expected)

    def test_ci_and_dependency_changes(self):
        jobs = checks([".github/workflows/checks.yml"], "base..head", set())
        self.assertTrue(all(jobs.values()))
        self.assertTrue(checks(["yarn.lock"], "", {"app"})["dependencies"])
        self.assertFalse(checks(["services/web/app.mjs"], "", {"app"})["dependencies"])

    def test_dependency_comparison(self):
        def report(version, ids):
            return {"Results": [{"Target": "yarn.lock", "Vulnerabilities": [
                {"PkgName": "pkg", "InstalledVersion": version, "VulnerabilityID": cve}
                for cve in ids
            ]}]}

        before = findings(report("1", ["A", "B"]))
        after = findings(report("2", ["A", "C"]))
        self.assertEqual(after.keys() - before.keys(), {("yarn.lock", "pkg", "C")})

    def test_single_image(self):
        cases = {
            "app": [
                "services/web/modules/git-bridge/index.mjs", "services/clsi/app.js",
                "libraries/foo/package.json", "tools/migrations/001.js",
                "package.json", ".yarnrc.yml", ".pnp.register.mjs", "yarn.lock",
                ".yarn/patches/dep.patch", ".dockerignore", "server-ce/Dockerfile",
                "server-ce/config/settings.js", "Dockerfile.jp-base",
                "server-ce/Dockerfile-base", ".github/actions/build-base-images/action.yml",
            ],
            "translation": [
                "translation-service/app/main.py", "translation-service/requirements.txt",
                "translation-service/Dockerfile",
            ],
            "git-bridge": [
                "services/git-bridge/" + name for name in (
                    "src/main/Bridge.java", "conf/envsubst_template.json", "pom.xml",
                    "start-local.sh", "render-config.py", ".dockerignore", "Dockerfile.local",
                )
            ],
        }
        for image, paths in cases.items():
            for path in paths:
                with self.subTest(path=path):
                    self.assertEqual(targets([path]), {image})

    def test_no_image(self):
        self.assertEqual(targets([
            "README.md", "doc/ghcr-build.md", "docs/SETUP.md", ".gitignore",
            "services/git-bridge/README.md", "translation-service/tests/test_http_smoke.py",
            "compose.yaml", ".github/ISSUE_TEMPLATE/bug_report.md",
        ]), set())

    def test_shared_ci(self):
        for path in (".github/actions/build-image/action.yml", ".github/workflows/build.yml",
                     ".github/workflows/build-pr.yml", ".github/scripts/build_targets.py"):
            self.assertEqual(targets([path]), ALL)

    def test_large_change(self):
        paths = [f"docs/{i}.md" for i in range(500)]
        self.assertEqual(targets(paths + ["services/web/app.mjs"]), {"app"})

    def test_manual_and_unknown_ranges(self):
        self.assertEqual(select("workflow_dispatch", None, None, None), ALL)
        self.assertEqual(select("push", "0" * 40, "HEAD", "HEAD"), ALL)
        self.assertEqual(select("push", "HEAD", "HEAD", None), ALL)


class GitHistoryTest(SelectionTest):
    def test_pr_and_push_ranges(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def git(*args):
                return subprocess.check_output([
                    "git", "-C", directory, "-c", "user.name=CI",
                    "-c", "user.email=ci@example.invalid", *args,
                ], text=True).strip()

            def commit():
                git("add", "-A")
                git("commit", "-qm", "test")
                return git("rev-parse", "HEAD")

            git("init", "-q", "-b", "main")
            src = root / "translation-service/app/a\nb.py"
            src.parent.mkdir(parents=True)
            src.write_text("example")
            start = commit()
            (root / "package.json").write_text("{}")
            main = commit()
            git("checkout", "-qb", "feature", start)
            dst = root / "services/git-bridge/src/example"
            dst.parent.mkdir(parents=True)
            src.rename(dst)
            moved = commit()
            (root / "README.md").write_text("docs")
            tip = commit()

            with chdir(root):
                both = {"translation", "git-bridge"}
                images, suites = plan("workflow_dispatch", None, tip, main)
                self.assertEqual(images, ALL)
                self.assertEqual(suites["range"], f"{start}..{tip}")
                self.assertEqual(select("pull_request", main, tip, None), both)
                self.assertEqual(select("push", start, tip, start), both)
                self.assertEqual(select("push", moved, tip, start), both)
                self.assertEqual(select("push", moved, tip, moved), set())
                self.assertEqual(select("push", moved, tip, main), ALL)
                dst.rename(src)
                reverted = commit()
                self.assertEqual(select("push", tip, reverted, start), both)
                src.unlink()
                self.assertEqual(select("push", reverted, commit(), reverted), {"translation"})


if __name__ == "__main__":
    unittest.main()
