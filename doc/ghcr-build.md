# Docker イメージのビルドと GHCR 公開

[ドキュメント一覧](../docs/README.md) · [ローカルでのビルド](../docs/SETUP.md#3-イメージをビルドする) · [サーバーの更新](../docs/OPERATIONS.md#更新する)

GitHub Actions は `linux/amd64` 向けのイメージを作成します。公開先は GitHub Container Registry（GHCR）です。**公開に成功しても、稼働中のサーバーは切り替わりません。** 同梱の [compose.yaml](../compose.yaml) はローカルのイメージ名を使います。

## どのワークフローを見るか

| きっかけ | ワークフロー | 確認すること |
| --- | --- | --- |
| PR を作成・更新した | [build-pr](../.github/workflows/build-pr.yml) | 差分に関係するイメージを読み取り権限で検証。イメージとキャッシュの公開は行いません。 |
| `main` に push した、または手動で一式をビルドした | [build](../.github/workflows/build.yml) | push は差分に応じて公開し、手動実行は本体・翻訳・Git Bridge をすべて公開します。 |
| ベースだけを手動で確認した | [base-images](../.github/workflows/base.yml) | 手動実行専用です。ベースを確認し、不足時に作成します。 |
| 日曜 04:17（日本時間）または検査だけ手動実行 | [checks](../.github/workflows/checks.yml) | 全体検査。イメージは公開しません。 |

手動実行は GitHub の **Actions** で目的のワークフローを開き、**Run workflow** から対象のブランチを選びます。`checks` 以外の手動実行は公開を伴うため、実行前にリポジトリと ref を確認します。PR のビルド確認には `build-pr` の結果を使います。

## 変更箇所とビルド対象

最初の `changes` ジョブで[変更ファイルを判定](../.github/scripts/build_targets.py)します。ジョブのログに比較した SHA と、各イメージの `true` / `false` が出ます。複数の行に該当した場合は対象を合わせて実行します。

| 変更例 | 実行対象 |
| --- | --- |
| `services/web/`（Git 連携の Web モジュールを含む）、他の本体サービス、`libraries/`、`server-ce/`、Yarn の依存定義 | ベース確認 → 本体 |
| `server-ce/Dockerfile-base`、`Dockerfile.jp-base` | ベース確認・不足分の作成 → 本体 |
| `translation-service/app/`、翻訳用 Dockerfile・依存定義 | 翻訳 |
| `services/git-bridge/` の Java ソース、pom.xml、起動設定、Dockerfile.local | Git Bridge |
| `build.yml`、`build-pr.yml`、共通の build-image アクション、判定スクリプト | 全イメージ |
| ルートの README、`docs/`、Compose 定義のみ | ビルドなし |

PR は分岐点から先端までを比較します。`main` への push は前回成功した build の SHA から比較し、失敗やキャンセルを挟んでも変更を拾います。比較元を取得できない場合は全イメージを対象にします。ファイル移動は旧パスと新パスの両方で判定します。

Dockerfile の COPY や ADD を変更したときは、判定スクリプトとテストも確認してください。テストはリポジトリのルートで `python3 -B .github/scripts/test_build_targets.py`（Python 3.11 以上）で実行できます。

## CI の検査範囲

PR ではビルドと検査を並行して行います。`main` への push と `build` の手動実行は、選択された検査がすべて成功してから GHCR に公開します。単独の `base-images` はこの検査を経由しません。

| 検査 | PR・build の対象 |
| --- | --- |
| 差分判定テスト、actionlint、Compose | 毎回。Compose はダミー値で基本構成、LAN、復元用の設定を検証します。 |
| Ruff、ShellCheck、Hadolint、ESLint、lychee | 変更された各形式のファイル。Markdown はローカルリンクを確認します。既存の Dockerfile で使う ADD の指摘（DL3020）は警告です。 |
| Gitleaks | 比較範囲のコミットを検査し、出力の秘密値を伏せます。 |
| Trivy | 依存定義や CI の変更時。比較元と同じ脆弱性データベースを使い、ファイル・パッケージ・脆弱性 ID の組み合わせが新たに HIGH または CRITICAL に該当すると失敗します。 |
| 翻訳 | `translation-service/` の変更時。外部通信を切ったコンテナで、模擬 LLM を使った HTTP テストも実行します。 |
| Git Bridge | `services/git-bridge/` の変更時。設定生成と Dockerfile.local の test ステージで Java を検査します。 |
| Web | 本体または JS・TS の変更時。独自モジュール、LLM 画面、翻訳設定、PDF コンパイル時間の表示に加え、変更した Vitest・Mocha テストも確認します。Playwright では Chromium 上のテスト用テキスト層に Semantic Reader のハイライトを適用し、解除後の状態も確認します。 |
| 日本語 PDF | 本体か[日本語サンプル](../docs/samples/test-ja-paper.tex)の変更時。Ubuntu の LuaLaTeX で 2 回組版し、PDF から日本語を抽出します。 |

翻訳と Git Bridge はテストだけの変更でも検査します。CI 定義や検査スクリプトの変更では各サービスの検査をまとめて実行します。手動の `build` ではすべてのサービスを検査し、前回成功した main との分岐点を差分検査の基準にします。比較元が取得できなければ全ファイルと既存の脆弱性も対象になります。

週次と手動の `checks` では全ファイル、Git 履歴、既存の HIGH・CRITICAL、README・doc・docs の外部リンクも確認します。Web は使い捨ての MongoDB と Redis を起動して Vitest とフロントエンドの Mocha を全件実行します。Mocha の起動時に読み込む Workbench、Dropbox がない場合、それぞれに依存するポインター検出、ユーザー登録のテストファイルを除外し、ログに記録します。CE に含まれないモジュールを参照する上流テストなど、既存の問題も失敗として表示します。結果は **Actions → checks** で確認できます。

## 公開されるイメージとタグ

以下の名前にはすべて `ghcr.io/iisec-suzaki/` が付きます。

| 名前 | 用途 | 公開タグ |
| --- | --- | --- |
| `overleaf-iisec` | Overleaf 本体 | コミット SHA、`main` では `latest` も付与 |
| `overleaf-iisec-translation-service` | 英語翻訳 | 同上 |
| `overleaf-iisec-git-bridge` | Git 連携 | 同上 |
| `overleaf-iisec-base` | TeX Live ベース | `tex-<ハッシュ>`、公開時に `latest` |
| `overleaf-iisec-ja-base` | 日本語ベース | `ja-<ハッシュ>`、公開時に `latest` |
| `overleaf-iisec-buildcache` | Buildx のキャッシュ | `base`、`base-ja`、`app`、`translation`、`git-bridge` |

コミット SHA のタグが付くのは今回ビルドしたイメージだけです。スキップしたサービスの `latest` は前回の公開版を指し続けます。3 つを同じ SHA で揃える場合は `main` を指定して **build** を手動実行してください。

## ベースイメージの再利用

[ベース用の複合アクション](../.github/actions/build-base-images/action.yml)は Dockerfile の SHA-256 の先頭12桁を使います。リポジトリのルートから、次のコマンドで対象タグを確認できます。

```sh
sha256sum server-ce/Dockerfile-base | awk '{print "tex-" substr($1, 1, 12)}'
cat server-ce/Dockerfile-base Dockerfile.jp-base | sha256sum | awk '{print "ja-" substr($1, 1, 12)}'
```

日本語ベースの該当タグが GHCR にあればベースのビルドを省略します。日本語ベースだけが不足している場合は、公開済みの TeX Live ベースを再利用します。本体にはこのタグを `OVERLEAF_BASE_TAG` として渡します。手動実行でも同じ確認を行うため、既存のタグを強制再生成する操作にはなりません。

ハッシュの対象は Dockerfile です。外部から取得するパッケージやイメージの内容まで固定するものではありません。特定の稼働版を保存する場合は[実行イメージの保存](../docs/MIGRATION.md)を参照してください。

## 結果の読み方

- **PR で `app` がスキップされた**場合は、まず `changes` で本体が対象か確認します。対象なら `base` のログで `base_missing` とベースの取得結果を確認します。読み取り専用の PR では新しいベースを GHCR に公開できないため、未公開ベースに依存する本体ジョブがスキップされます。必要なら[ローカルでビルド](../scripts/build-images.sh)します。
- **ベースが見つからない**場合は、タグの計算結果、パッケージの読み取り権限、GHCR への接続を確認します。照会に失敗した場合も不足として扱われます。
- **期待したタグがない**場合は、各ジョブの成功、実行 ref、`packages: write` の権限を確認します。`main` 以外で手動実行したアプリ3種にはコミット SHA のタグだけが付きます。

[アプリ用の複合アクション](../.github/actions/build-image/action.yml)は公開時にレジストリキャッシュを書き込みます。ビルド用の認証には GitHub が実行時に渡すトークンを使います。サーバーの `.env`、原稿、バックアップはビルド対象に含めないでください。
