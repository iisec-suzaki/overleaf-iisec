# Overleaf CE+ 研究室版

[Overleaf Community Edition](https://github.com/overleaf/overleaf) と [Overleaf CE+](https://github.com/yu-i-i/overleaf-cep) をベースに、研究室で日本語の論文を執筆し、英訳やレビューを共同で進めるためのセルフホスト版です。研究室が独自に変更した非公式のフォークです。元の開発者・貢献者の皆さまの成果に感謝します。

**[利用ガイド](docs/USER_GUIDE.md)** · **[新規セットアップ](docs/SETUP.md)** · **[運用手順](docs/OPERATIONS.md)** · **[ドキュメント一覧](docs/README.md)**

## この版でできること

| 作業 | 使う機能 |
| --- | --- |
| 原稿を準備する | [研究室テンプレート](services/web/modules/template-gallery/README.md)を複製し、LuaLaTeX で日本語をコンパイルできます。 |
| 日本語と英語を見比べる | [英語翻訳](docs/USER_GUIDE.md#翻訳する)で原文を残したまま `.en.tex` を作り、左右に開いて編集できます。 |
| 原稿を推敲する | [AI Assistant と Ask AI](docs/USER_GUIDE.md#ai-に相談するチャット)で、プロジェクトの内容や選択中の文章について質問できます。 |
| 図やコードを整える | [SVG プレビュー](services/web/modules/svg-preview/README.md)で図を確認し、[ソースコード配色](services/web/modules/source-color/README.md)で PDF 内のコードに色を付けられます。 |
| 改訂箇所を確認する | [LaTeX Diff 比較](services/web/modules/latexdiff/README.md)で Git のタグやコミットを指定し、変更箇所を示す PDF を生成できます。 |
| 手元のツールから使う | [Git 連携](services/git-bridge/README.md)で原稿を同期し、設定に応じて[個人用 MCP](services/web/modules/personal-mcp/README.md)も使えます。 |

AI と翻訳は接続先を設定した場合に利用できます。送信先は機能や利用者の設定で変わります。原稿を送る前に[接続先の選び方](docs/CONFIGURATION.md#llm-の接続先)を確認してください。

## サーバーを用意する

研究室版の起動構成は [compose.yaml](compose.yaml) です。既定ではホスト上の `http://localhost:8080` で開きます。

- **初回導入**は[セットアップ](docs/SETUP.md)に沿って `.env` の作成、イメージのビルド、管理者登録を行います。
- **既存環境からの移行**は[バックアップと復元](docs/MIGRATION.md)から始めます。原稿以外に、アカウントや履歴、Git リポジトリ、翻訳設定も引き継ぎます。
- **更新**の前に[運用手順](docs/OPERATIONS.md)を確認してください。[GitHub Actions による GHCR 公開](doc/ghcr-build.md)では、稼働中のサーバーは自動で更新されません。

> [!CAUTION]
> 標準の Compose 構成では、本体コンテナ内で LaTeX を実行します。利用者ごとにコンパイル環境を隔離していません。信頼できる利用者と原稿に限定してください。上流の[コンパイル分離に関する説明](https://docs.overleaf.com/on-premises/configuration/overleaf-toolkit/server-pro-only-configuration/sandboxed-compiles)も参照してください。

## 開発と配布

[システム構成と実装場所](docs/PROJECT_STATUS.md) · [CE+ 統合記録](docs/CE_PLUS.md) · [変更と権利表記](NOTICE.md) · [公開前の確認](docs/LICENSE_REVIEW.md)

### iisec: CI による GHCR 公開

このリポジトリでは GitHub Actions で Docker イメージをビルドし、GHCR
（`ghcr.io/iisec-suzaki/overleaf-iisec` ほか）へ公開します。イメージ名・タグの
一覧、ベースイメージの再利用設計、手動実行手順は [doc/ghcr-build.md](doc/ghcr-build.md)
を参照してください。

---

## フォーク元の README（Overleaf CE+）

以下はフォーク元の原文です。研究室版の導入には[セットアップ](docs/SETUP.md)を参照してください。

<h1 align="center">
  <br>
  <a href="https://www.overleaf.com"><img src="doc/logo.png" alt="Overleaf" width="300"></a>
</h1>

<h4 align="center">An open-source online real-time collaborative LaTeX editor.</h4>

<p align="center">
  <a href="https://github.com/yu-i-i/overleaf-cep/wiki">Wiki</a> •
  <a href="https://www.overleaf.com/for/enterprises">Server Pro</a> •
  <a href="#authors">Authors</a> •
  <a href="#license">License</a>
</p>

<img src="doc/screenshot.png" alt="A screenshot of a project being edited in Overleaf Extended Community Edition">
<p align="center">
  Figure 1: A screenshot of a project being edited in Overleaf CE+
</p>

## Community Edition

[Overleaf](https://www.overleaf.com) is an open-source online real-time collaborative LaTeX editor. Overleaf runs a hosted version at [www.overleaf.com](https://www.overleaf.com), but you can also run your own local version, and contribute to the development of Overleaf.

## Extended Community Edition (CE+)

The present "extended" version of Overleaf CE includes:

- Sandboxed compiles with TeX Live image selection
- Sign Up page
- LDAP authentication
- SAML authentication
- OpenID Connect authentication
- Real-time track changes and comments
- Symbol palette
- Template gallery
- Import file from external URL
- Git integration
- GitHub synchronization
- Zotero integration
- Reference Search and Pick Tool
- Document Import (`.docx`, `.md`) and Export (`.docx`, `.md`, `.html`) 
- Advanced administrator tools for managing user accounts and projects
- Python script runner
- Logo tools

> [!CAUTION]
> Overleaf Community Edition is intended for use in environments where **all** users are trusted. Community Edition is **not** appropriate for scenarios where isolation of users is required due to Sandbox Compiles not being available. When not using Sandboxed Compiles, users have full read and write access to the `sharelatex` container resources (filesystem, network, environment variables) when running LaTeX compiles. 
Therefore, in any environment where not all users can be fully trusted, it is strongly recommended to enable the Sandboxed Compiles feature available in the Extended Community Edition.

For more information on Sandbox Compiles check out Overleaf [documentation](https://docs.overleaf.com/on-premises/configuration/overleaf-toolkit/server-pro-only-configuration/sandboxed-compiles).

## Enterprise

If you want help installing and maintaining Overleaf in your lab or workplace, Overleaf offers an officially supported version called [Overleaf Server Pro](https://www.overleaf.com/for/enterprises).

## Installation

Detailed installation instructions can be found in the [Overleaf Toolkit](https://github.com/overleaf/toolkit/).
Configuration details and release history for the Extended Community Edition can be found on the [Extended CE Wiki Page](https://github.com/yu-i-i/overleaf-cep/wiki).

## Overleaf Docker Image

This repo contains two dockerfiles, [`Dockerfile-base`](server-ce/Dockerfile-base), which builds the
`sharelatex/sharelatex-base:ext-ce` image, and [`Dockerfile`](server-ce/Dockerfile) which builds the
`sharelatex/sharelatex:ext-ce` image.

The Base image generally contains the basic dependencies like `wget`, plus `texlive`.
This is split out because it's a pretty heavy set of
dependencies, and it's nice to not have to rebuild all of that every time.

The `sharelatex/sharelatex` image extends the base image and adds the actual Overleaf code
and services.

Use `make build-base` and `make build-community` from `server-ce/` to build these images.

The [Phusion base-image](https://github.com/phusion/baseimage-docker)
(which is extended by the `base` image) provides a VM-like container
in which to run the Overleaf services. Baseimage uses the `runit` service
manager to manage services, and init scripts from the `server-ce/runit`
folder are added.

## Authors

[The Overleaf Team](https://www.overleaf.com/about)\
[yu-i-i](https://github.com/yu-i-i), [davrot](https://github.com/davrot) — CE extensions; references to adapted code are listed in [`CREDITS`](CREDITS.md). See also the authors of individual commits.

## License

The code in this repository is released under the GNU AFFERO GENERAL PUBLIC LICENSE, version 3. A copy can be found in the [`LICENSE`](LICENSE) file.

Copyright (c) Overleaf, 2014-2026.\
Copyright (c) @yu-i-i, @davrot, 2024-2026, for CE extensions.

Portions of the code are derived from other open-source projects; see [`CREDITS`](CREDITS.md).
