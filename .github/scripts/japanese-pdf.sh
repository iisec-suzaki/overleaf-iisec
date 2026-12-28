#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp docs/samples/test-ja-paper.tex "$work/main.tex"
cd "$work"
for pass in 1 2; do
  echo "LuaLaTeX pass $pass"
  lualatex -no-shell-escape -interaction=nonstopmode -halt-on-error main.tex
done
pdftotext main.pdf main.txt
tr -d '[:space:]' < main.txt > compact.txt
grep -F '実験結果' compact.txt > /dev/null
