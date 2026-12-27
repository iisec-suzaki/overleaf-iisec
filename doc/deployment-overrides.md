# Compose の追加設定を選ぶ

[ドキュメント一覧](../docs/README.md) · [環境変数](../docs/CONFIGURATION.md) · [移行手順](../docs/MIGRATION.md)

| 目的 | 使用するファイル |
| --- | --- |
| 同じ PC だけで使う | [compose.yaml](../compose.yaml) |
| LAN の一つのアドレスだけで待ち受ける | `compose.yaml` のみ。`OVERLEAF_LISTEN_IP` と `OVERLEAF_SITE_URL` を変更 |
| ループバック、LAN、Tailscale の3か所で待ち受ける | `compose.yaml` ＋ [compose.lan.yaml](../compose.lan.yaml) |
| バックアップを空のボリュームに展開する | `compose.yaml` ＋ 保存したイメージ設定 ＋ [compose.restore.yaml](../compose.restore.yaml) |

`-f` は左から順に適用されます。日常の操作でも、プロジェクト名と起動時のファイル指定をそろえます。別の名前で起動すると、別のボリュームが作られてデータが空に見えることがあります。

## LAN・Tailscaleへの公開

1. ホスト上で `ip -4 addr show` を実行し、LAN と Tailscale の両方の IPv4 アドレスを確認します。
2. `.env` の `OVERLEAF_LAN_IP` と `OVERLEAF_TAILSCALE_IP` にそれぞれの IP を入れます。どちらかが空欄なら、この追加ファイルは使えません。
3. `OVERLEAF_LISTEN_IP=127.0.0.1` を保ち、`OVERLEAF_SITE_URL` に利用者が普段開く URL を設定します。ポート番号は `OVERLEAF_PORT` と、外側にプロキシがある場合はその設定に合わせます。
4. 公開先のネットワークから誰が接続できるかを確認してから実行します。標準構成ではコンパイル環境を利用者ごとに分離していません。

```sh
docker compose -f compose.yaml -f compose.lan.yaml config --quiet
docker compose -f compose.yaml -f compose.lan.yaml up -d
docker compose -f compose.yaml -f compose.lan.yaml ps sharelatex
```

`PORTS` 欄で本体の80番に対応するホスト側のアドレスを確認します。到達を許可した端末からログインとプロジェクトの編集を試します。MongoDB、Redis、翻訳サービス、Git ブリッジにホスト側のポートを追加する必要はありません。

追加公開を取りやめるときは、`.env` の待受 IP と URL をローカル用に戻し、同じプロジェクト名で `docker compose -f compose.yaml up -d` を実行します。`ps` で LAN と Tailscale の待受が消えたことを確認します。

## 空のボリュームへの復元準備

`compose.restore.yaml` は5つのマウントに `nocopy: true` を設定します。イメージ内の初期ファイルが空のボリュームにコピーされるのを防ぐ設定です。バックアップの展開や既存データの削除は行いません。

1. [移行手順の手順3](../docs/MIGRATION.md#3-移行先へ転送して準備する)でファイルとイメージを照合します。
2. 復元先に新しいプロジェクト名と空きポートを割り当てます。元の環境を指す外部ボリューム設定は引き継ぎません。
3. `create` で起動前の空のボリュームを作り、すべてに展開します。対象は `overleaf_data`、`mongo_data`、`redis_data`、`translation_data`、`git_bridge_data` です。
4. 復元用の `nocopy` 設定を外し、同じプロジェクト名と保存したイメージで起動します。

実行コマンドと空の確認は[移行手順の手順4〜5](../docs/MIGRATION.md#4-空のボリュームに復元する起動前)にまとめています。
