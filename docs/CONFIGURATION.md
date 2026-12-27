# 設定リファレンス

[ドキュメント一覧](README.md) · [初回セットアップ](SETUP.md) · [運用手順](OPERATIONS.md)

[.env.example](../.env.example) をコピーした `.env` はホストごとの設定です。[compose.yaml](../compose.yaml) が、各コンテナに渡す値と既定値を定めます。テンプレートにない任意項目は、必要なものだけ `.env` に追記します。

## 変更の反映

標準の構成ではリポジトリのルートで次を実行します。追加の Compose ファイルや `-p` を使って起動した環境では、変更時にも同じ指定を使います。

```sh
docker compose -f compose.yaml config --quiet
docker compose -f compose.yaml up -d
docker compose -f compose.yaml ps -a
```

`restart` だけではコンテナの環境変数は変わりません。保存済みの画面設定が優先される項目もあります。`.env`、展開済みの設定出力、管理用のキーは Git や Issue に貼らないでください。

## URL・アカウント・共有

| 変数 | 既定値と使い方 |
| --- | --- |
| `OVERLEAF_SITE_URL` | `http://localhost:8080`。ブラウザーから使う URL。招待リンクや Git 連携にも関係します。 |
| `OVERLEAF_LISTEN_IP` / `OVERLEAF_PORT` | `127.0.0.1` / `8080`。Docker が公開するホスト側のアドレスとポート。 |
| `OVERLEAF_LAN_IP` / `OVERLEAF_TAILSCALE_IP` | [compose.lan.yaml](../compose.lan.yaml) を重ねるときは両方とも必須です。 |
| `COOKIE_NAME` | `overleaf-iisec.sid`。同じホストで複数の環境を使う場合は環境ごとに分けます。 |
| `OVERLEAF_ADMIN_EMAIL` | `admin@example.com`。実際の管理者アドレスに変更し、初回は[管理者を作成](SETUP.md)します。 |
| `OVERLEAF_INVITE_TOKEN_SECRET` | 必須。新規導入時に `openssl rand -base64 32` で生成し、移行先にも引き継ぎます。 |
| `OVERLEAF_ENABLE_REGISTRATION_PAGE` | `false`。`true` で自己登録ページを有効にします。この Compose ではメール確認が無効です。 |
| `OVERLEAF_TEMPLATES_USER_ID` | 空欄ではサイト管理者がテンプレートを公開します。追加の担当者にはユーザー ID を指定します。 |
| `OVERLEAF_RIGHT_FOOTER` | フッター項目の JSON 配列。[ソース提供先の設定例](LICENSE_REVIEW.md#6-ソース提供リンクを設定する)を参照してください。 |
| `PERSONAL_MCP_ENABLED` | `false`。`true` で[個人用 MCP](../services/web/modules/personal-mcp/README.md)を有効にします。 |

Git 連携とテンプレート共有は標準構成で有効です。リンク付きファイルは URL、別プロジェクトのソース、コンパイル出力に対応します。URL 取得の例外は `OVERLEAF_LINKED_URL_ALLOWED_RESOURCES` に URL を限定した正規表現で指定します。追加で遮断するネットワークは `OVERLEAF_LINKED_URL_BLOCKED_NETWORKS` に CIDR をカンマ区切りで指定します。

## LLM の接続先

**「英語翻訳」と「AI Assistant」は別々に設定します。** チャットが成功しても、翻訳が同じモデルに届くとは限りません。原稿を送る前に、使用する機能の接続先を確認してください。

### 英語翻訳

翻訳サービスから到達できる OpenAI 互換 API を指定します。同じ Linux ホストに推論サーバーがある場合の例です。

```dotenv
LOCAL_LLM_BASE_URL=http://host.docker.internal:8000/v1
LOCAL_LLM_API_KEY=
```

`host.docker.internal` のホストゲートウェイ設定は `translation-service` にあります。コンテナ内の `127.0.0.1` はそのコンテナ自身です。推論サーバーがホストのループバックだけを待ち受けている場合は、コンテナから接続できません。

接続先を変えても反映されない場合は、次の順に確認します。

1. 利用者の LLM 設定にある「英語翻訳の接続設定」で指定した個人用モデル。
2. 「標準設定に従う」場合は、翻訳サービスでプロジェクトに割り当てた接続先。
3. 標準に指定した接続先、従来の保存済み接続先。
4. `.env` の `LOCAL_LLM_BASE_URL` と、認証が必要な場合の `LOCAL_LLM_API_KEY`。

翻訳サービス側の設定は `translation_data` の SQLite に保存されます。接続先やキーを含むため、バックアップも非公開で保管します。

| 変数 | 既定値 | 調整の目安 |
| --- | ---: | --- |
| `LOCAL_LLM_MAX_CONCURRENT_REQUESTS` | 2 | 推論サーバーが同時処理で過負荷になる場合は減らします。 |
| `TRANSLATION_CHUNK_CHARS` | 3600 | 1回に分割する文字数の目安。入力上限を超える場合は小さくします。 |
| `TRANSLATION_MAX_DOCUMENT_CHARS` | 500000 | 1回の翻訳依頼で受け付ける原文の上限です。 |

モデルのトークン上限には原文のほかに指示、文脈、訳文も入ります。翻訳専用モデルで指示文まで翻訳される場合は「ミニマルプロンプト」を試します。このモードでは通常のプロンプトや用語集の指示を使わないため、短文で訳語を確認してください。

### AI Assistant・補完・レビュー

1. `LLM_ENABLED=true` にします。初回は `openssl rand -hex 32` で別の秘密値を生成し、`LLM_KEY_SECRET` に設定します。保存済み API キーの復号に使うため、再起動や移行のたびに作り直さないでください。
2. 設定を反映し、管理画面の **LLM Configuration** でサイトの接続先とモデルを設定します。管理設定の保存先は本体の `/var/lib/overleaf/data/llm-admin-settings.json` です。
3. 個人の接続先登録を許可する場合は `LLM_ALLOW_USER_SETTINGS=true` にします。利用者は `/user/llm-settings` で接続先や機能ごとのモデルを選べます。
4. 短い質問で応答を確認します。翻訳にも個人設定を使う場合は、翻訳専用欄でも選択します。

管理画面で未設定の場合に使うサイト既定値は `LLM_SITE_API_URL`、`LLM_SITE_API_KEY`、`LLM_SITE_MODEL_NAME`、`LLM_SITE_AVAILABLE_MODELS` です。最後の項目はカンマ区切りのモデル名です。Compose が本体側の `LLM_API_URL`、`LLM_API_KEY`、`LLM_MODEL_NAME`、`LLM_AVAILABLE_MODELS` に渡します。

## LAN / Tailscale から公開する

公開先の選び方と起動コマンドは[追加の Compose 設定](../doc/deployment-overrides.md)にまとめています。公開 URL を変えるときは `OVERLEAF_SITE_URL` も合わせてください。

## HTTPS / リバースプロキシ

外側のプロキシで TLS を終端する場合は、利用者が開く `https://` の URL を設定します。共同編集の WebSocket と翻訳の SSE が通ることを確認します。翻訳が完了時にまとめて表示される場合は、プロキシの応答バッファリングとタイムアウトを確認してください。[本体の Nginx 設定](../server-ce/nginx/overleaf.conf.template)も参照できます。
