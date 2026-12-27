# バックアップと別の PC への移行

[ドキュメント一覧](README.md) · [運用手順](OPERATIONS.md) · [復元用の Compose 設定](../doc/deployment-overrides.md)

**通常のバックアップは手順1〜2、復元テストと移行は手順3〜5** を使います。プロジェクトの ZIP だけでは、ユーザー、権限、履歴、翻訳設定、Git リポジトリをまとめて復元できません。

対象は [compose.yaml](../compose.yaml) の名前付きボリューム構成です。Linux 上のローカル Docker と Bash を使い、移行先も同じ CPU アーキテクチャ、同じサービスイメージを使う前提です。MongoDB の更新やストレージ方式の変更は移行作業と分けてください。

## 持ち運ぶもの

| 保存名 | コンテナ内のパス | 主な内容 |
| --- | --- | --- |
| `overleaf_data` | `sharelatex:/var/lib/overleaf` | ファイル、履歴関連データ、LLM 管理設定 |
| `mongo_data` | `mongo:/data/db` | アカウント、プロジェクト、権限など |
| `redis_data` | `redis:/data` | 編集・ジョブ関連の永続データ |
| `translation_data` | `translation-service:/data` | SQLite の用語集、翻訳設定、保存済み接続先 |
| `git_bridge_data` | `git-bridge:/data/git-bridge` | Git リポジトリ |

これに加えて、`.env`、起動中のイメージ、ソースとコミット ID を保存します。特に `LLM_KEY_SECRET` と `OVERLEAF_INVITE_TOKEN_SECRET` を引き継ぎます。別管理のプロキシ設定、証明書、外部 LLM や独自の追加マウントは別途保管してください。バックアップには原稿・秘密値が含まれます。アクセスを制限し、暗号化した保管先・転送経路を使います。

## 1. 移行元で準備する（まだ停止しない）

リポジトリのルートで新しい Bash を開き、手順2まで同じシェルで実行します。`set -e` により失敗時にシェルが終了するため、作業前に起動コマンドと保存先を控えます。

```bash
set -euo pipefail
umask 077
docker compose ls
dc=(docker compose -p overleaf-iisec -f compose.yaml)
# LAN 公開時は次の行も有効にする
# dc+=(-f compose.lan.yaml)
"${dc[@]}" ps -a
git status --short
df -h .
```

表示された名前・ポートが対象と一致するか確認します。独自の `-p` や追加ファイルを使う場合は `dc` を修正してください。下の例は Git の HEAD と `.env` を保存します。未追跡の追加設定、シェルから渡した変数、未コミットの変更は自動で入りません。必要なものを別途保管し、稼働版と作業ツリーの差を確認してください。

```bash
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_dir="$PWD/backups/$stamp"
mkdir -p "$PWD/backups"
mkdir "$backup_dir"
echo "$backup_dir"
git rev-parse HEAD > "$backup_dir/source-commit.txt"
git bundle create "$backup_dir/source.bundle" HEAD
git bundle verify "$backup_dir/source.bundle"
cp .env "$backup_dir/env"
chmod 600 "$backup_dir/env"
docker info --format '{{.OSType}}/{{.Architecture}}' > "$backup_dir/platform.txt"
docker pull busybox:1.37

# コンテナに実際に接続されているボリューム名を記録する
record_volume() {
  local id name
  id=$("${dc[@]}" ps -q "$1")
  test -n "$id"
  name=$(docker inspect --format "{{range .Mounts}}{{if eq .Destination \"$2\"}}{{.Name}}{{end}}{{end}}" "$id")
  test -n "$name"
  docker volume inspect "$name" >/dev/null
  printf '%s %s\n' "$3" "$name" >> "$backup_dir/volumes.txt"
}
record_volume sharelatex /var/lib/overleaf overleaf_data
record_volume mongo /data/db mongo_data
record_volume redis /data redis_data
record_volume translation-service /data translation_data
record_volume git-bridge /data/git-bridge git_bridge_data
cat "$backup_dir/volumes.txt"

# latest が更新されていても、実行中のイメージ ID を使う
tags=()
echo 'services:' > "$backup_dir/compose.images.yaml"
for service in sharelatex translation-service git-bridge mongo mongo-init redis; do
  id=$("${dc[@]}" ps -aq "$service")
  test -n "$id"
  image=$(docker inspect --format '{{.Image}}' "$id")
  tag="local/overleaf-migration/$service:$stamp"
  docker image tag "$image" "$tag"
  tags+=("$tag")
  printf '  %s:\n    image: %s\n' "$service" "$tag" >> "$backup_dir/compose.images.yaml"
done
docker image save -o "$backup_dir/runtime-images.tar" "${tags[@]}" busybox:1.37
```

`volumes.txt` の5行を確認してください。`mongo-init` は終了済みコンテナを参照します。コンテナが削除されている、バインドマウントを使っている、対象が見つからないなどで処理が止まった場合は、構成と保存対象を確認してから再開します。

## 2. 書き込みを止め、5個のボリュームを保存する

利用者に停止時間を伝え、編集・コンパイル・翻訳・Git 操作を終えてもらいます。リバースプロキシなどからの新規アクセスも止めます。サービスを順に停止し、強制終了やタイムアウトがあった場合はログを確認して正常停止からやり直します。

```bash
"${dc[@]}" stop -t 120 git-bridge
"${dc[@]}" stop -t 120 sharelatex
"${dc[@]}" stop -t 120 translation-service redis mongo
"${dc[@]}" ps -a
running=$("${dc[@]}" ps -q --status running)
test -z "$running"
```

全サービスの停止後、5個を同じ停止期間に保存します。別のスタックも同じボリュームを使用していたら処理を中断します。

```bash
while read -r key name; do
  docker volume inspect "$name" >/dev/null
  users=$(docker ps -q --filter "volume=$name")
  test -z "$users"
  docker run --rm --network none \
    --mount "type=volume,src=$name,dst=/data,readonly" \
    busybox:1.37 tar czf - -C /data . > "$backup_dir/$key.tgz"
  tar tzf "$backup_dir/$key.tgz" >/dev/null
done < "$backup_dir/volumes.txt"
(
  cd "$backup_dir"
  sha256sum source.bundle source-commit.txt env platform.txt volumes.txt \
    compose.images.yaml runtime-images.tar overleaf_data.tgz mongo_data.tgz \
    redis_data.tgz translation_data.tgz git_bridge_data.tgz > SHA256SUMS
  sha256sum -c SHA256SUMS
)
```

**バックアップのみ**なら、同じシェルで `"${dc[@]}" start mongo redis translation-service sharelatex git-bridge` を実行し、[起動確認](OPERATIONS.md#日常のコマンド)を行います。途中で失敗した場合も、停止したまま放置せず、未完成の保存先を復元に使わないでください。

**移行する場合**は旧環境への書き込みを止めたまま次へ進みます。自動再起動にも注意してください。保存先が同じ PC にしかない場合は、ディスク故障に備えて別の媒体にも複製します。

## 3. 移行先へ転送して準備する

保存ディレクトリ全体を転送します。移行先の新しい Bash で、以下の2つのパスを実際の場所に置き換えます。`target_dir` には未作成のディレクトリを指定します。

```bash
set -euo pipefail
umask 077
backup_dir=/absolute/path/to/backup
target_dir=/absolute/path/to/overleaf-restored
cd "$backup_dir"
sha256sum -c SHA256SUMS
platform=$(docker info --format '{{.OSType}}/{{.Architecture}}')
test "$platform" = "$(cat platform.txt)"
test ! -e "$target_dir"
docker image load -i runtime-images.tar
git clone source.bundle "$target_dir"
cd "$target_dir"
git checkout --detach "$(cat "$backup_dir/source-commit.txt")"
cp "$backup_dir/env" .env
chmod 600 .env
```

復元テストでは `.env` の待受 IP を `127.0.0.1`、ポートを空き番号にし、`OVERLEAF_SITE_URL` と `COOKIE_NAME` も分けます。外部サービスへの接続が不要なら、テスト用ホスト側で通信を制限してください。復元した DB や SQLite にも接続先が残ります。

## 4. 空のボリュームに復元する（起動前）

移行先専用の新しいプロジェクト名を使います。移行元の外部ボリューム指定を流用すると既存データを参照するおそれがあります。ここでは標準の名前付きボリュームだけを使います。

```bash
target_stack=overleaf-iisec-restore
dc=(docker compose -p "$target_stack" -f compose.yaml -f "$backup_dir/compose.images.yaml")
volumes=(overleaf_data mongo_data redis_data translation_data git_bridge_data)
"${dc[@]}" -f compose.restore.yaml config --quiet
existing=$("${dc[@]}" ps -aq)
test -z "$existing"
for key in "${volumes[@]}"; do
  if docker volume inspect "${target_stack}_$key" >/dev/null 2>&1; then
    echo "既存の復元先を検出。別のプロジェクト名を選んでください。" >&2
    exit 1
  fi
done
"${dc[@]}" -f compose.restore.yaml create --no-build --pull never
for key in "${volumes[@]}"; do
  name="${target_stack}_$key"
  docker volume inspect "$name" >/dev/null
  users=$(docker ps -q --filter "volume=$name")
  test -z "$users"
  docker run --rm -i --network none \
    --mount "type=volume,src=$name,dst=/data" \
    busybox:1.37 sh -eu -c 'test -z "$(ls -A /data)" && tar xzpf - -C /data' \
    < "$backup_dir/$key.tgz"
done
```

`compose.restore.yaml` は初期ファイルの自動コピーを防ぎます。途中で止まったら既存の保存先を消したり、部分的に展開済みの状態で起動したりせず、原因を取り除いて別の空の復元先でやり直します。

## 5. 起動・確認・切り替え

```bash
"${dc[@]}" up -d --no-build --pull never
"${dc[@]}" ps -a
"${dc[@]}" logs --tail=50 mongo-init sharelatex git-bridge
```

- [ ] `mongo-init` が終了コード0で完了し、DB と各サービスが起動している。
- [ ] 既存のアカウントでログインでき、原稿、画像、変更履歴、共有権限を確認できる。
- [ ] 既存プロジェクトを同じコンパイラで PDF にできる。
- [ ] Git 連携を使う場合は別の作業ディレクトリに clone でき、履歴を確認できる。
- [ ] 翻訳・AI を使う場合は接続先と用語集、キーの復号、短文への応答を確認した。

移行先の確認後に公開 URL とプロキシを切り替え、書き込み先を一つにします。切り替え前に問題が出たら復元先を停止し、旧環境を再開します。新環境で編集が始まった後は差分の退避と反映方法を決めてから戻します。

復元後は `-p` と `compose.images.yaml` のパスを運用記録に残します。この追加ファイルを使う間は保存版のイメージが選ばれます。更新時は[運用手順](OPERATIONS.md#更新する)に従い、どのイメージを使うか確認してください。
