#!/usr/bin/env bash
# Run from services/web. LLM render tests use their own jsdom configuration.
set -euo pipefail
export NODE_ENV=test TZ=GMT
if [[ $1 == backend ]]; then
  tests=(test/unit/src/infrastructure/Translations.test.mjs)
  if [[ ${FULL_WEB:-false} == true ]]; then
    exec yarn vitest run --maxWorkers=2 --exclude '**/llm-*-render.test.mjs' --passWithNoTests=false
  fi
else
  # Babel resolves extensionless TypeScript imports after the parsers are generated.
  yarn lezer-latex:generate
  export NODE_OPTIONS=--no-experimental-strip-types
  tests=(test/frontend/components/pdf-preview/pdf-compile-time.test.tsx)
  if [[ ${FULL_WEB:-false} == true ]]; then
    # These imports fail during collection if the optional modules are absent.
    options=()
    if [[ ! -d modules/workbench ]]; then
      options+=(--ignore test/frontend/features/source-editor/workbench-assistant-pointer-detection.test.ts)
    fi
    if [[ ! -d modules/dropbox ]]; then
      options+=(--ignore modules/user-activate/test/frontend/js/components/user-activate-register.test.jsx)
    fi
    if (( ${#options[@]} )); then
      echo "::notice::Missing optional CE modules. Mocha exclusions: ${options[*]}"
    fi
    exec yarn test:frontend "${options[@]}"
  fi
fi

if [[ -n ${REVISIONS:-} ]]; then
  list=$(mktemp)
  trap 'rm -f "$list"' EXIT
  git diff --relative --no-renames --diff-filter=ACM --name-only -z "$REVISIONS" -- . > "$list"
  while IFS= read -r -d '' file; do
    [[ -f $file && $file != "${tests[0]}" ]] || continue
    case "$1:$file" in
      backend:test/unit/src/llm-*-render.test.mjs) continue ;;
      backend:test/unit/src/*.test.mjs|backend:modules/*/test/unit/*.test.mjs|\
      frontend:test/frontend/*.test.*|frontend:modules/*/test/frontend/*.test.*)
        tests+=("$file") ;;
    esac
  done < "$list"
fi

if [[ $1 == backend ]]; then
  yarn vitest run --maxWorkers=2 --passWithNoTests=false "${tests[@]}"
else
  yarn mocha --exit --require test/frontend/bootstrap.js "${tests[@]}"
fi
