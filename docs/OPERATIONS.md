# 運用手順

[ドキュメント一覧](README.md) · [設定](CONFIGURATION.md) · [バックアップと移行](MIGRATION.md)

## 日常のコマンド

まず `docker compose ls` で対象のプロジェクト名と構成ファイルを確認します。以下は標準構成用の Bash の例です。追加設定を使う場合は、起動時と同じ順序で `dc` に加えます。

```bash
docker compose ls
dc=(docker compose -p overleaf-iisec -f compose.yaml)
# dc+=(-f compose.lan.yaml)
"${dc[@]}" ps -a
```

| 作業 | コマンド |
| --- | --- |
| 設定を検査する | `"${dc[@]}" config --quiet` |
| 作成・起動・設定変更の反映 | `"${dc[@]}" up -d` |
| 本体と初期化のログを見る | `"${dc[@]}" logs --tail=100 sharelatex mongo-init` |
| 翻訳と Git のログを追う | `"${dc[@]}" logs -f --tail=100 translation-service git-bridge` |
| コンテナを残して停止する | `"${dc[@]}" stop -t 120` |

`ps -a` で `mongo-init` だけが `Exited (0)` なら初期化は完了しています。`mongo`、`redis`、`translation-service`、`git-bridge` は `healthy` を確認します。`sharelatex` はコンテナ起動後も初期化が続くため、最後にブラウザーで `/login` と既存プロジェクトを開きます。

ボリュームを削除する `down -v` は日常の停止や再起動には使いません。ログを共有するときは原稿、アカウント情報、トークンを取り除いてください。

## バックアップと復元確認

[移行手順の手順1〜2](MIGRATION.md)で、ソース、設定、実行イメージと5個のボリュームを保存します。更新前には保存日時と復元先、旧版に戻す判断者を決めます。復元テストでは別のプロジェクト名とポートで起動し、添付ファイルや Git 履歴まで確認します。

## 更新する

利用者の編集が止まる時間を確保し、バックアップを取ってから進めます。以下はローカルビルドを使う環境の例です。保存イメージ専用の追加ファイルを使っている場合は、先に[復元後の運用](MIGRATION.md#5-起動確認切り替え)を確認します。

1. `git status -sb` と `git remote -v` で変更と取得元を確認します。研究室版のリモートが `origin` か `fork` かは clone 方法によって異なります。
2. 研究室版の `main` にいることを確認し、対象リモートから更新を取得します。未コミットの作業や分岐がある場合は先に整理します。
3. 変更箇所に合わせてイメージをビルドします。この時点では稼働中のコンテナは入れ替わりません。

```bash
# 研究室版のリモート名が fork の場合
git fetch fork main
git log --oneline HEAD..fork/main
git diff --stat HEAD..fork/main
```

差分と DB 移行の有無を確認したら反映します。

```bash
git merge --ff-only fork/main
"${dc[@]}" config --quiet
"${dc[@]}" build sharelatex translation-service git-bridge
```

日本語ベースがない場合やベース定義を変更した場合は、上の `build` の代わりに `./scripts/build-images.sh` を使います。エディタだけの変更なら `"${dc[@]}" build sharelatex` で十分です。

```bash
"${dc[@]}" up -d --no-build
"${dc[@]}" ps -a
"${dc[@]}" logs --tail=80 sharelatex git-bridge
```

既存のテスト原稿を開き、保存・再読み込み・PDF 生成を確認します。変更した機能も試し、適用したコミット ID と `"${dc[@]}" images` の結果を記録します。

### 戻すとき

DB 形式や保存データが変わっていないことを確認できる場合は、バックアップの `runtime-images.tar` をロードし、元のソース・設定と `compose.images.yaml` を使って旧版を起動します。DB 移行後や互換性が不明な場合は、新版を停止して[別の空環境へ一式を復元](MIGRATION.md)します。バックアップ後に行われた編集は別途引き継ぐ必要があります。

## 障害対応

| 症状 | 最初に見る場所 | 次の確認 |
| --- | --- | --- |
| 起動後にログイン画面が開かない | `ps -a` と `logs --tail=100 mongo-init sharelatex` | `mongo-init` の終了コード、空き容量、待受 IP、ポート競合を確認します。 |
| ログインすると別環境からログアウトする | 同じホストの別ポート | 環境ごとに `COOKIE_NAME` を分け、設定を反映します。 |
| 共同編集が切れる | ブラウザーのネットワーク表示 | プロキシが WebSocket を中継しているか確認します。 |
| 日本語が出ない | コンパイルログの最初のエラー | LuaLaTeX とメイン文書を確認し、下のコマンドで TeX のファイルを探します。 |
| 翻訳だけ失敗する | `translation-service` のログ | `healthy` は内部 API の生存確認です。[接続先の優先順](CONFIGURATION.md#英語翻訳)とモデル、入力上限を確認します。 |
| 翻訳の途中経過が出ない | リバースプロキシ設定 | SSE のバッファリングとタイムアウトを確認します。 |
| AI の接続が移行後に失敗する | `LLM_ENABLED` と設定の保存先 | 移行元の `LLM_KEY_SECRET` と保存済み設定がそろっているか確認します。 |
| Git の clone が失敗する | `git-bridge` の状態とログ | プロジェクトの URL、ユーザー名 `git`、Git トークン、閲覧権限を確認します。 |

```bash
web=("${dc[@]}" exec -u www-data -w /overleaf/services/web sharelatex)
"${web[@]}" node modules/server-ce-scripts/scripts/check-mongodb.mjs
"${web[@]}" node modules/server-ce-scripts/scripts/check-redis.mjs
"${dc[@]}" exec sharelatex kpsewhich ltjsarticle.cls
"${dc[@]}" exec sharelatex kpsewhich luatexja.sty
```

## 翻訳サービスの回帰テスト

ローカルでビルドした翻訳イメージにテストだけを読み取り専用で渡します。テスト用 DB は一時コンテナ内に作ります。実際のモデルの接続や訳文の品質は別途確認します。

```sh
docker run --rm --network none \
  --mount "type=bind,src=$PWD/translation-service/tests,dst=/app/tests,readonly" \
  -e TRANSLATION_DB_PATH=/tmp/translation-test.sqlite3 \
  local/overleaf-iisec-translation:latest python -m unittest discover -s tests
```
