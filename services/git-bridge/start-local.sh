#!/bin/sh
set -eu

# デフォルト値は上流の JSON テンプレートで管理する。展開に失敗したら起動しない。
umask 077
python3 /app/render-config.py /app/envsubst_template.json > /app/runtime.json

# Web から Git 履歴を読み取る構成。新しいリポジトリは親のグループを継承する。
# runtime.json と Git Bridge 内部 DB は共有しない。
if [ -n "${GIT_BRIDGE_READER_GID:-}" ]; then
    root="${GIT_BRIDGE_ROOT_DIR:?}"
    mkdir -p "$root/.wlgb"
    chmod 700 "$root/.wlgb"
    chgrp "$GIT_BRIDGE_READER_GID" "$root"
    chmod 2750 "$root"
    for repo in "$root"/*; do
        [ -d "$repo/.git" ] && [ ! -L "$repo" ] && [ ! -L "$repo/.git" ] || continue
        # 旧 umask 077 で作られた履歴を初回のみ移行する。
        if [ ! -g "$repo/.git" ] || [ "$(stat -c %g "$repo/.git")" != "$GIT_BRIDGE_READER_GID" ]; then
            chgrp "$GIT_BRIDGE_READER_GID" "$repo"
            chmod 2750 "$repo"
            find "$repo/.git" -type f -exec chgrp "$GIT_BRIDGE_READER_GID" {} + -exec chmod g+r {} +
            find "$repo/.git" -depth -type d -exec chgrp "$GIT_BRIDGE_READER_GID" {} + -exec chmod 2750 {} +
        fi
    done
    umask 027
fi

# コンテナのメモリー制限を JVM に反映し、停止シグナルを Java へ直接届ける。
GIT_BRIDGE_JVM_ARGS="${GIT_BRIDGE_JVM_ARGS:--XX:+UseContainerSupport -XX:MaxRAMPercentage=50.0 -XX:+ExitOnOutOfMemoryError}"
# JVM 引数だけを空白で分割する。ワイルドカード展開は抑止する。
set -f
exec java $GIT_BRIDGE_JVM_ARGS -jar /app/git-bridge.jar /app/runtime.json
