# Git の改訂差分を PDF で確認する

エディター左側の **＋／− の書類アイコン** で比較パネルを開きます。**File → LaTeX Diff 比較** または `/latexdiff/<project_id>` から利用できます。プロジェクトを読めるログインユーザーが対象です。

## 使い方

1. このサーバーの Git 連携からプロジェクトを clone します。すでに clone している場合、エディターの最新の変更を Git に取り込むには `git fetch origin` を実行します。画面の HEAD は Git Bridge が最後に同期した版です。
2. 比較画面を開き、比較元と比較先を指定します。既定では直前のコミットと HEAD を比較します。候補はタグ・ブランチと最新 30 コミットです。古いコミットも短縮または完全な SHA で指定できます。
3. 両方の版に同じパスで存在する親ファイルとコンパイラを選び、**latexdiff を生成** を押します。日本語原稿で自動選択が合わない場合は upLaTeX などを明示してください。
4. 生成すると右側に差分 PDF が表示されます。上部の **原稿に戻る** で通常のプレビューに戻り、左側の **差分 PDF を表示** で再表示できます。専用ページでは **差分 PDF を開く** を押します。差分ソースと実行ログもダウンロードできます。確定した SHA と生成日時は画面・ログ・差分ソースに記録します。成果物の保存期間は 7 日です。原稿には書き戻しません。

### 改訂版にタグを付ける

編集権限があれば、同期済みのコミットに軽量タグまたは注釈付きタグを追加できます。たとえば、最初の提出時に次を実行します。ここでは Git Bridge のリモート名を origin、既定ブランチを main としています。

```sh
git fetch origin
git tag -a v1.0 origin/main -m '初回提出'
git push origin refs/tags/v1.0
```

改訂後に同じ手順で v1.1 を登録し、v1.0 から v1.1 を比較します。手元の変更は先に既定ブランチへ push してください。タグの更新・削除や、新しいブランチの push はできません。タグ名は英数字で始まる 100 文字以内の英数字と `._/-` を使い、HEAD・既定ブランチ名・SHA と紛らわしい名前を避けてください。

## 実行環境と制限

- Web は Git Bridge の保存領域を読み取り専用でマウントします。検証済みのリビジョンを完全な SHA に解決し、各版を `git archive` で取得します。作業ツリーの操作を避け、確定 SHA と失敗段階を個別に記録するため、latexdiff-vc を介さず latexdiff を直接実行します。
- Compose の latexdiff サービスは日本語対応ベースイメージを使います。Web とは一時キューのみ共有し、ネットワークなし、CPU 1、メモリ 1 GiB、最大 64 プロセスで動きます。展開先は一時領域です。差分生成とコンパイルは非特権ユーザーで実行し、上限はそれぞれ 120 秒と 300 秒です。各版の tar は 32 MiB までです。リンク・特殊ファイルは拒否します。
- UTF-8 原稿を想定しています。`latexdiff --flatten` で本文の input・include を展開し、比較先の親ファイルがあるディレクトリで latexmk を実行します。画像・スタイル・BibTeX データは比較先を使います。画像そのものや文献データの変更は差分表示しません。独自の latexmkrc や shell escape が必要な原稿には対応していません。
- 生成に失敗した場合は log.txt を確認してください。コンパイルのみ失敗した場合は diff.tex も残ります。Web の設定と保存先は `server-ce/config/settings.js` の `latexDiff` を参照してください。
- 導入時は Web と Git Bridge の両方を再ビルドし、Compose の latexdiff サービスも起動します。worker.py の変更時は同サービスを再起動してください。

## 結合テスト

日本語対応ベースイメージのビルド後、リポジトリ直下で実行します。テスト専用の Compose プロジェクトと一時 Git リポジトリを使用します。

```sh
docker compose -p test22 -f compose.yaml up -d --no-deps latexdiff
docker run --rm --network none --user 33 \
  -v test22_latexdiff_queue:/run/latexdiff \
  -v "$PWD/services/web/modules/latexdiff:/module:ro" -w /module \
  --entrypoint node local/overleaf-iisec-ja-base:latest --test app/test/*.mjs
docker compose -p test22 -f compose.yaml down -v
```
