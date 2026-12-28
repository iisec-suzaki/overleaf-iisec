#!/usr/bin/env bash
# Run from the repository root. Preserve arbitrary Git filenames, including newlines.
set -euo pipefail
list=$(mktemp)
trap 'rm -f "$list"' EXIT
if [[ -n ${REVISIONS:-} ]]; then
  git diff --no-renames --diff-filter=ACMT --name-only -z "$REVISIONS" -- > "$list"
else
  git ls-files -z > "$list"
fi

files=()
while IFS= read -r -d '' path; do
  [[ -f $path && ! -L $path ]] || continue
  case "$1:$path" in
    ruff:*.py|shell:*.sh|docker:Dockerfile*|docker:*/Dockerfile*|links:*.md|\
    eslint:*.js|eslint:*.mjs|eslint:*.cjs|eslint:*.jsx|eslint:*.ts|eslint:*.tsx)
      files+=("./$path") ;;
  esac
done < "$list"
if (( ${#files[@]} == 0 )); then
  echo "No files for $1"
  exit 0
fi

container=(docker run --rm --network none -v "$PWD:/repo:ro" -w /repo)
case "$1" in
  ruff) "${container[@]}" ghcr.io/astral-sh/ruff:0.11.12 check --target-version py312 --no-cache --select E9,F63,F7,F82 "${files[@]}" ;;
  shell)
    # A few sourced env files have no shebang. Default only those to Bash.
    scripts=()
    fragments=()
    for file in "${files[@]}"; do
      if [[ $(head -c 2 "$file") == '#!' ]]; then
        scripts+=("$file")
      else
        fragments+=("$file")
      fi
    done
    checker=("${container[@]}" koalaman/shellcheck:v0.10.0 --severity=error)
    if (( ${#scripts[@]} )); then "${checker[@]}" "${scripts[@]}"; fi
    if (( ${#fragments[@]} )); then "${checker[@]}" -s bash "${fragments[@]}"; fi
    ;;
  docker) "${container[@]}" hadolint/hadolint:v2.12.0 hadolint --warning DL3020 --failure-threshold error "${files[@]}" ;;
  eslint) yarn eslint --config .github/scripts/eslint.config.cjs --no-inline-config "${files[@]}" ;;
  links) "${container[@]}" lycheeverse/lychee@sha256:8ee9f98d9812310c5b20b14b8f805df0360acce988ea3cb50fcb3a6a8505643f --offline --no-progress "${files[@]}" ;;
esac
