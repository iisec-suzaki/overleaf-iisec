# Git の改訂差分を PDF で確認する

エディター左側の **＋／− の書類アイコン** で比較パネルを開きます。**File → LaTeX Diff 比較** または `/latexdiff/<project_id>` から利用できます。プロジェクトを読めるログインユーザーが対象です。

## 使い方

1. 比較画面の「参照元」で、比較する履歴の種類を選びます。プロジェクトで使える参照元は次の 3 つです。
   - **GitHub 同期**: プロジェクトに連携された GitHub リポジトリのブランチ・タグ・直近 30 コミット。GitHub アカウントの接続が画面のユーザーにある場合に利用できます（読み取り専用 API のみ）。
   - **Git リポジトリ**: このサーバーの Git 連携からプロジェクトを clone した Git Bridge のリポジトリ。clone していない場合は利用できません。エディターの最新の変更を Git に取り込むには `git fetch origin` を実行します。
   - **Overleaf 履歴**: Overleaf の保存履歴の版番号（`latest` または `v123`）と保存ラベル。Git 連携の設定なしで利用できます。既定では直前の版と `latest` を比較します。
2. 比較画面を開き、比較元と比較先を指定します。Git リポジトリと GitHub 同期の既定は直前のコミットと HEAD です。候補はタグ・ブランチと最新 30 コミット、古いコミットも短縮または完全な SHA で指定できます。
   履歴の参照元を変えても、比較元と比較先は同じ参照元から選びます（GitHub の版と Overleaf 履歴を混ぜる比較は対象外）。
3. 両方の版に同じパスで存在する親ファイルとコンパイラを選び、**latexdiff を生成** を押します。日本語原稿で自動選択が合わない場合は upLaTeX などを明示してください。
4. 生成すると右側に差分 PDF が表示されます。上部の **原稿に戻る** で通常のプレビューに戻り、左側の **差分 PDF を表示** で再表示できます。専用ページでは **差分 PDF を開く** を押します。差分ソースと実行ログもダウンロードできます。確定した SHA と生成日時は画面・ログ・差分ソースに記録します。成果物の保存期間は 7 日です。原稿には書き戻しません。
5. 生成時または結果画面の **結果の名前（任意）** に、たとえば「12/28 面談から 12/28 夜までの差分」のように自由な名前を付けられます。保存した名前は PDF プレビューのタイトルに使われ、名前を変えたいときは結果画面で入力して **保存** を押します。保存期間内に削除したいときは、結果右上の **✕** を押します（生成中の結果は削除できません）。
6. 生成した結果は **保存された結果（共同編集者も閲覧できます）** に自動的に表示されます。パネルを開いている共同編集者の画面にも約 5 秒以内に反映され、名前・PDF・✕削除を共有できます。閲覧にはプロジェクトの閲覧権限だけで足ります（GitHub 同期を参照する生成は生成したユーザーの GitHub 接続が必要ですが、保存された結果の閲覧は GitHub 接続不要です）。Overleaf 内部履歴の差分は閲覧権限があれば共同編集者も生成できます。
7. History 画面の比較メニュー（**Compare from this version**）の下には **Generate LaTeX Diff** があります。押すと結果の別名（任意）を入力でき、表示中の版から比較元までの差分を Overleaf 内部履歴の参照元として生成し、LaTeX Diff タブへ移動します。Overleaf の版を選ぶときは、版番号だけでなく **タグ（History の保存ラベル）** もメニューから選択できます。
8. パネル上部の **表示スタイル・引数** から、差分の見た目と latexdiff 引数を設定できます（このブラウザーに保存され、生成時に適用。History 画面からの生成にも適用されます）。**表示スタイル（`--type`）** の既定は波下線を消した青/赤の色のみ（`CFONT`）です。波下線（`UNDERLINE`）は日本語の長い削除文でレイアウトが崩れやすいため、明示的に選ぶときは注意してください。太字で削除を隠す `BOLD`、変更バーなどに変更できます。**追加の latexdiff 引数** には `--math-markup=off|whole|coarse|fine`、`--graphics-markup=none|new-only|both`、`--no-del` などを指定できます（安全な既知オプションのみ許可）。既定では `--graphics-markup=none` を自動適用します。

### 改訂版にタグを付ける

編集権限があれば、同期済みのコミットに軽量タグまたは注釈付きタグを追加できます。たとえば、最初の提出時に次を実行します。ここでは Git Bridge のリモート名を origin、既定ブランチを main としています。

```sh
git fetch origin
git tag -a v1.0 origin/main -m '初回提出'
git push origin refs/tags/v1.0
```

改訂後に同じ手順で v1.1 を登録し、v1.0 から v1.1 を比較します。手元の変更は先に既定ブランチへ push してください。タグの更新・削除や、新しいブランチの push はできません。タグ名は英数字で始まる 100 文字以内の英数字と `._/-` を使い、HEAD・既定ブランチ名・SHA と紛らわしい名前を避けてください。

## 実行環境と制限

- Web は Git Bridge の保存領域を読み取り専用でマウントします。検証済みのリビジョンを完全な SHA に解決し、Git Bridge は `git archive`、GitHub 同期は GitHub のツリーと blob 取得、Overleaf 履歴は project-history のスナップショットと個別ファイル取得で、各版の tar を作ります。どの参照元でも 32 MiB の上限を適用します。作業ツリーの操作を避け、確定した参照と失敗段階を個別に記録するため、latexdiff-vc を介さず latexdiff を直接実行します。
- GitHub 同期の取得は読み取り専用 REST API だけを使います（ブランチ・タグ・コミット一覧、コミット解決、再帰ツリー、blob 内容）。ファイル数が GitHub の再帰ツリー上限を超えた場合は対象を絞ってください。GitHub の接続が切れた場合は設定画面で接続し直してください。
- Overleaf 履歴は版番号の指定だけでなく、History の保存ラベル（Save this version）も候補に出します。比較実行中の最新版 `latest` は project-history の flush 後の版番号を指します。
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
