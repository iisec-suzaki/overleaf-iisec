# システム構成と実装場所

[ドキュメント一覧](README.md) · [設定](CONFIGURATION.md) · [運用](OPERATIONS.md) · [統合記録](CE_PLUS.md)

このページは研究室版の [compose.yaml](../compose.yaml) を読むための案内です。実際のサーバーに追加設定がある場合は、`docker compose ls` で起動に使ったファイルを確認してください。

## 構成

ブラウザーと Git クライアントは本体の Nginx に接続します。標準構成でホストに公開するのは `sharelatex` の HTTP ポートだけです。常駐するコンテナは5個で、これに初期化用の `mongo-init` が加わります。

| サービス | 担当 | 障害時の手掛かり |
| --- | --- | --- |
| `sharelatex` | Web UI、認証、共同編集、履歴、コンパイル、リンク付きファイル、AI 連携 | ログイン画面、本体ログ、コンパイルログ |
| `mongo` | ユーザーやプロジェクトの保存。単一ノードのレプリカセット | `mongo-init` の終了コードと PRIMARY 選出 |
| `mongo-init` | レプリカセットの初期化と起動確認 | [初期化スクリプト](../scripts/init-mongodb-replica-set.sh)。正常時も終了します。 |
| `redis` | リアルタイム編集やキューの状態 | 接続確認と永続化先の空き容量 |
| `translation-service` | 原稿の分割、モデル呼び出し、LaTeX 構造の検証、用語集の保存 | 内部の `/health` と実際の短文翻訳を別々に確認 |
| `git-bridge` | Git クライアントとプロジェクトの同期 | 内部の `/status` と利用者の Git トークン |

本体には複数のプロセスが同居します。[サービス一覧](../server-ce/services.js)、[起動スクリプト](../server-ce/runit/)、[Nginx の経路](../server-ce/nginx/overleaf.conf.template)から追えます。

## 機能ごとの処理経路

### 日本語のコンパイル

本体内の [CLSI](../services/clsi/README.md) がコンパイルを担当します。ビルドは [TeX Live ベース](../server-ce/Dockerfile-base) → [日本語ベース](../Dockerfile.jp-base) → [Overleaf 本体](../server-ce/Dockerfile) の順です。フォントやクラスが見つからない場合は、本体に入っている TeX 環境とプロジェクトのコンパイラ設定を確認します。

### 英語翻訳と AI

英語翻訳では [Web モジュール](../services/web/modules/local-llm-translation/) がプロジェクトの権限を確認し、[翻訳サービス](../translation-service/README.md)へ依頼します。進捗と訳文は SSE でブラウザーに届きます。翻訳サービス側のデータは SQLite に保存します。

チャット、補完、準拠レビューなどは [LLM モジュール](../services/web/modules/llm/README.md) が本体から接続先を呼び出します。英語翻訳とは通信経路が異なるので、片方だけ失敗した場合は[設定の優先順](CONFIGURATION.md#llm-の接続先)を確認します。

### Git と外部連携

`/git/` へのリクエストは Nginx から [Git ブリッジ](../services/git-bridge/README.md) に渡ります。Web 側の[認証・権限処理](../services/web/modules/git-bridge/)とブリッジの保存データの両方が必要です。個人用 MCP は[専用モジュール](../services/web/modules/personal-mcp/README.md)で有効化・トークン管理を行います。

## 主な実装の場所

| 変更したいもの | 入口 |
| --- | --- |
| 本体のモジュール登録、左レール、エディタ拡張 | [settings.defaults.js](../services/web/config/settings.defaults.js) の `moduleImportSequence`、`railEntries`、`sourceEditorExtensions` |
| 左レールのタブと状態 | [rail-context.tsx](../services/web/frontend/js/features/ide-react/context/rail-context.tsx) |
| PDF プレビュー | [pdf-preview](../services/web/frontend/js/features/pdf-preview/) |
| 図のプレビュー・コードの配色 | [svg-preview](../services/web/modules/svg-preview/) · [source-color](../services/web/modules/source-color/) |
| 研究室テンプレート・外部 URL | [template-gallery](../services/web/modules/template-gallery/) · [linked-url-proxy](../services/linked-url-proxy/) |
| ローカルビルド・CI | [ビルドスクリプト](../scripts/build-images.sh) · [GHCR 公開](../doc/ghcr-build.md) |

## データと設定

標準構成の永続データは5ボリュームに分かれます。[保存先一覧](MIGRATION.md#持ち運ぶもの)と [compose.restore.yaml](../compose.restore.yaml) を一緒に確認してください。新しい保存先を追加するときは、復元設定と移行手順の両方を更新します。

## 確認状況

実際に確認した範囲は、対象コミット、イメージ ID、起動に使った Compose ファイルと一緒に記録します。初回の確認項目は[セットアップ](SETUP.md#5-利用確認)、更新後の確認項目は[運用手順](OPERATIONS.md#更新する)にあります。過去の構成は[統合時の記録](CE_PLUS.md)と[統合前の記録](archive/PROJECT_STATUS_PRE_CE_PLUS.md)を参照してください。
