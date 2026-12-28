"""Compare High/Critical findings using one Trivy database for both revisions."""

import json
import os
from pathlib import Path
import subprocess
import tempfile

IMAGE = "aquasec/trivy:0.74.0"


def scan(source, cache, update):
    cmd = [
        "docker", "run", "--rm", "--user", f"{os.getuid()}:{os.getgid()}",
        "-v", f"{source}:/repo:ro", "-v", f"{cache}:/cache", IMAGE,
        "fs", "--cache-dir", "/cache", "--scanners", "vuln", "--offline-scan",
        "--severity", "HIGH,CRITICAL", "--no-progress", "--format", "json",
    ]
    if not update:
        cmd.append("--skip-db-update")
    return json.loads(subprocess.check_output([*cmd, "/repo"]))


def findings(report):
    # Keep the version out of the key: an upgrade can fix some CVEs but not others.
    return {
        (result["Target"], item["PkgName"], item["VulnerabilityID"]): item
        for result in report.get("Results", [])
        for item in result.get("Vulnerabilities", [])
    }


def main():
    revisions = os.getenv("REVISIONS")
    with tempfile.TemporaryDirectory() as directory:
        temp = Path(directory)
        cache = temp / "cache"
        cache.mkdir()
        current = findings(scan(Path.cwd(), cache, True))
        previous = {}
        if revisions:
            baseline = temp / "base"
            baseline.mkdir()
            base = revisions.split("..")[0]
            archive = subprocess.check_output(["git", "archive", base])
            subprocess.run(["tar", "-x", "-C", baseline], input=archive, check=True)
            previous = findings(scan(baseline, cache, False))

    new = current.keys() - previous.keys()
    print(f"High/Critical findings: {len(current)}, blocking: {len(new)}")
    for key in sorted(current):
        path, package, cve = key
        item = current[key]
        status = "BLOCK" if key in new else "existing"
        print(status, path, package, item["InstalledVersion"], item["Severity"], cve)
    return bool(new)


if __name__ == "__main__":
    raise SystemExit(main())
