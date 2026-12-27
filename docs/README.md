# 研究室版 Overleaf CE+ ドキュメント

[リポジトリのトップ](../README.md)

論文を書く方は[利用ガイド](USER_GUIDE.md)、新しいサーバーに導入する方は[セットアップ](SETUP.md)から始めてください。既存のデータを引き継ぐ場合は、先に[バックアップと移行](MIGRATION.md)の対象を確認してください。

## 論文を書く・共同編集する

| やりたいこと | 資料 |
| --- | --- |
| 日本語の文書をコンパイルする | [利用ガイド](USER_GUIDE.md) · [動作確認用の日本語原稿](samples/test-ja-paper.tex) |
| 研究室のテンプレートからプロジェクトを作る | [研究室テンプレート](../services/web/modules/template-gallery/README.md) |
| 日本語の原稿を英訳し、原文と見比べる | [翻訳と横並び表示](USER_GUIDE.md#翻訳する) · [英語翻訳モジュール](../services/web/modules/local-llm-translation/README.md) |
| AI に相談する・入力補完を使う | [チャットの使い方](USER_GUIDE.md#ai-に相談するチャット) · [LLM モジュール](../services/web/modules/llm/README.md) |
| 図やソースコードの見た目を確認する | [SVG プレビュー](../services/web/modules/svg-preview/README.md) · [ソースコード配色](../services/web/modules/source-color/README.md) |
| 外部ツールからプロジェクトに接続する | [Git 連携](../services/git-bridge/README.md) · [Personal MCP](../services/web/modules/personal-mcp/README.md) |

## 導入・運用する

| 作業 | 資料 |
| --- | --- |
| 初回ビルド、起動、管理者の作成 | [セットアップ](SETUP.md) |
| 環境変数、LLM 接続先、ネットワーク公開 | [設定リファレンス](CONFIGURATION.md) · [追加の Compose 設定](../doc/deployment-overrides.md) |
| 起動・停止、更新、ログの確認 | [運用手順](OPERATIONS.md) · [障害対応](OPERATIONS.md#障害対応) |
| バックアップ、復元、別の PC への移行 | [移行手順](MIGRATION.md) · [復元用の Compose 設定](../doc/deployment-overrides.md#空のボリュームへの復元準備) |
| GitHub Actions でイメージを公開する | [CI ビルドと GHCR 公開](../doc/ghcr-build.md) |

> [!IMPORTANT]
> 標準構成では Git リポジトリを含む5個のボリュームを保存します。追加の設定がある場合は、[保存先一覧](MIGRATION.md#持ち運ぶもの)と稼働中の構成を照合してください。

## 実装・変更履歴を調べる

- [システム構成と実装場所](PROJECT_STATUS.md)から、各機能の処理経路や設定ファイルをたどれます。
- サービスごとの説明は [Web アプリ](../services/web/README.md)、[翻訳サービス](../translation-service/README.md)、[コンパイルサービス](../services/clsi/README.md)にあります。
- 過去の統合作業は [CE+ 統合記録](CE_PLUS.md)と[統合前の記録](archive/PROJECT_STATUS_PRE_CE_PLUS.md)に分かれています。

## 公開・配布する

[公開前のライセンス確認](LICENSE_REVIEW.md) · [ライセンス本文](../LICENSE) · [変更・権利表記](../NOTICE.md) · [クレジット](../CREDITS.md)
