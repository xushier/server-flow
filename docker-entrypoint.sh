#!/bin/sh
set -e

# 绑定挂载 ./data 时目录通常由 Docker 以 root 创建，
# 这里先修正属主，再以镜像内置的 node 用户启动服务。
DATA_DIR="${DATA_DIR:-/app/data}"
mkdir -p "$DATA_DIR"

if [ "$(id -u)" = "0" ]; then
  chown -R node:node "$DATA_DIR"
  exec gosu node "$@"
fi

exec "$@"
