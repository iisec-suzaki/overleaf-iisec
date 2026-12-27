# Docker イメージのビルドと GHCR 公開

[ドキュメント一覧](../docs/README.md) · [ローカルでのビルド](../docs/SETUP.md#3-イメージをビルドする) · [サーバーの更新](../docs/OPERATIONS.md#更新する)

GitHub Actions は `linux/amd64` 向けのイメージを作成します。公開先は GitHub Container Registry（GHCR）です。**公開に成功しても、稼働中のサーバーは切り替わりません。** 同梱の [compose.yaml](../compose.yaml) はローカルのイメージ名を使います。

## どのワークフローを見るか

| きっかけ | ワークフロー | 確認すること |
| --- | --- | --- |
| PR を作成・更新した | [build-pr](../.github/workflows/build-pr.yml) | 読み取り権限でビルドを検証。イメージとキャッシュの公開は行いません。 |
| `main` に push した、または手動で一式をビルドした | [build](../.github/workflows/build.yml) | 本体、翻訳サービス、Git ブリッジの各ジョブと公開タグを確認します。 |
| ベースの定義を変更した、またはベースだけを手動で確認した | [base-images](../.github/workflows/base.yml) | `main` への対象ファイルの変更、または手動実行でベースを確認し、不足時に作成します。 |

手動実行は GitHub の **Actions** で目的のワークフローを開き、**Run workflow** から対象のブランチを選びます。公開を伴うため、実行前にリポジトリと ref を確認します。PR のビルド確認には `build-pr` の結果を使います。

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

アプリ3種はそれぞれのジョブで公開します。リリース確認では3つとも同じコミット SHA のタグがあるかを確認します。ベースの `latest` は別の条件で更新されます。

## ベースイメージの再利用

[ベース用の複合アクション](../.github/actions/build-base-images/action.yml)は Dockerfile の SHA-256 の先頭12桁を使います。リポジトリのルートから、次のコマンドで対象タグを確認できます。

```sh
sha256sum server-ce/Dockerfile-base | awk '{print "tex-" substr($1, 1, 12)}'
cat server-ce/Dockerfile-base Dockerfile.jp-base | sha256sum | awk '{print "ja-" substr($1, 1, 12)}'
```

日本語ベースの該当タグが GHCR にあればビルドを省略します。本体にはこのタグを `OVERLEAF_BASE_TAG` として渡します。手動実行でも同じ確認を行うため、既存のタグを強制再生成する操作にはなりません。

ハッシュの対象は Dockerfile です。外部から取得するパッケージやイメージの内容まで固定するものではありません。特定の稼働版を保存する場合は[実行イメージの保存](../docs/MIGRATION.md)を参照してください。

## 結果の読み方

- **PR で `app` がスキップされた**場合は、`base` のログで `base_missing` とベースの取得結果を確認します。読み取り専用の PR では新しいベースを GHCR に公開できないため、未公開ベースに依存する本体ジョブがスキップされます。必要なら[ローカルでビルド](../scripts/build-images.sh)します。
- **ベースが見つからない**場合は、タグの計算結果、パッケージの読み取り権限、GHCR への接続を確認します。照会に失敗した場合も不足として扱われます。
- **期待したタグがない**場合は、各ジョブの成功、実行 ref、`packages: write` の権限を確認します。`main` 以外で手動実行したアプリ3種にはコミット SHA のタグだけが付きます。

[アプリ用の複合アクション](../.github/actions/build-image/action.yml)は公開時にレジストリキャッシュを書き込みます。ビルド用の認証には GitHub が実行時に渡すトークンを使います。サーバーの `.env`、原稿、バックアップはビルド対象に含めないでください。
