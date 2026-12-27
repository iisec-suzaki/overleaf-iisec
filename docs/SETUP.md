# 研究室版 Overleaf を新規に立ち上げる

[ドキュメント一覧](README.md) · [設定](CONFIGURATION.md) · [障害対応](OPERATIONS.md#障害対応)

この手順では Linux ホスト上に空の環境を作り、同じ PC のブラウザーで日本語の PDF を確認します。既存のユーザーや原稿を引き継ぐ場合は、先に[移行手順](MIGRATION.md)を読んでください。

## 1. ホストとソースを準備する

Git、OpenSSL、Docker Engine、Compose v2、Buildx を使います。ビルドには外部のパッケージ配布元への接続と、フル TeX Live、ビルドキャッシュ、生成イメージを同時に置ける空き容量が必要です。

```sh
docker version
docker compose version
docker buildx version
docker system df
df -h .
git clone --branch main https://github.com/iisec-suzaki/overleaf-iisec.git
cd overleaf-iisec
```

既に clone している場合は、そのリポジトリのルートで次に進みます。以降は研究室版の [compose.yaml](../compose.yaml) を明示します。上流の開発用 `docker-compose.yml` とは構成が異なります。

## 2. この環境の設定を作る

```sh
umask 077
cp -n .env.example .env
chmod 600 .env
openssl rand -base64 32
```

`cp -n` は既存の `.env` を上書きしません。ファイルが既にあれば、接続先とデータの所有者を確認してから進めます。

1. 新規環境では生成した値を `OVERLEAF_INVITE_TOKEN_SECRET` に記入します。稼働後も同じ値を保管します。
2. `OVERLEAF_ADMIN_EMAIL` に管理者のメールアドレスを入れます。アカウントの作成は手順4で行います。
3. 同じ PC で試す場合は `http://localhost:8080` のままにします。別の PC から使う場合は[公開設定](../doc/deployment-overrides.md)を確認します。

翻訳・AI を使わずに編集とコンパイルを試せます。接続先やキーは後から[設定リファレンス](CONFIGURATION.md)に沿って追加できます。

## 3. イメージをビルドする

```sh
docker compose -f compose.yaml config --quiet
./scripts/build-images.sh
```

構成チェックが失敗したら、表示された変数名を `.env` と照合します。`config` の出力には秘密値が含まれるため、確認には `--quiet` を付けます。

[ビルドスクリプト](../scripts/build-images.sh)は TeX Live ベース、日本語ベース、本体、翻訳サービス、Git ブリッジを用意します。初回は TeX Live の取得に時間がかかります。LLM の推論サーバーやモデルは別途用意します。

## 4. 起動し、管理者を作る

```sh
docker compose -f compose.yaml up -d
docker compose -f compose.yaml ps -a
```

`mongo-init` が `Exited (0)` になり、`mongo`、`redis`、`translation-service`、`git-bridge` が `healthy`、`sharelatex` が起動状態になるまで待ちます。`mongo-init` は MongoDB の初期化と PRIMARY の確認を終えると終了します。

[ログイン画面](http://localhost:8080/login)が開いたら、下のメールアドレスを手順2で指定したものに置き換えて実行します。

```sh
docker compose -f compose.yaml exec -u www-data -w /overleaf/services/web sharelatex \
  node modules/server-ce-scripts/scripts/create-user.mjs --admin --email=admin@example.com
```

出力された有効化 URL を自分のブラウザーで開き、パスワードを設定します。URL は共有しないでください。自己登録は既定で無効です。

## 5. 利用確認

- [ ] 管理者でログインし、空のプロジェクトを作成できる。
- [ ] [日本語の最小例](USER_GUIDE.md#日本語文書をコンパイルする)を LuaLaTeX でコンパイルできる。
- [ ] ブラウザーを再読み込みしても原稿が残っている。
- [ ] 使用する機能に応じて、短文の英訳、テンプレートの複製、Git の clone を試した。
- [ ] 共同利用を始める前に、[バックアップと別環境への復元](MIGRATION.md)を確認した。

起動しない場合は[症状別の確認項目](OPERATIONS.md#障害対応)を参照してください。
