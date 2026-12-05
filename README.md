# ServerFlow

家庭 / 小型机房拓扑可视化工具：拓扑、机柜、服务、自动发现与多用户设置，支持 SQLite 持久化与 Docker 多架构部署。

## 功能

- 三种拓扑布局：树形分层、横向分栏、力导向
- 正交总线自动布线、悬停联动高亮、拖动碰撞检测
- 机柜视图、Docker 容器分组、服务清单、局域网发现（常见端口服务识别、自动在线探测）
- 端口级服务卡片：端口记录可一键生成拓扑服务节点，支持 TCP / UDP / TCP+UDP 协议；端口映射、反向代理与快捷访问集中展示
- SQLite 持久化、登录校验、用户与权限管理，数据导出 / 导入位于「设置 → 数据持久化」
- 明亮 / 暗色主题、琥珀等强调色、字体切换，全站下拉选择器使用滑块与面板式样式

## 快速部署

镜像支持 `linux/amd64` 与 `linux/arm64`。

```bash
# docker-compose.yml 中 SERVERFLOW_IMAGE 默认为 ghcr.io/xushier/server-flow:latest
docker compose pull
docker compose up -d
```

默认访问 `http://<host>:3001`，首次启动创建管理员 `admin`（默认密码 `admin123`，可通过 `ADMIN_PASSWORD` 覆盖），登录后请及时修改。

数据保存在 `./data`（容器内 `/app/data`），备份时直接复制该目录即可。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SERVERFLOW_IMAGE` | `ghcr.io/xushier/server-flow:latest` | 镜像地址，可指定版本标签 `v1.5.1` |
| `SERVERFLOW_PORT` | `3001` | 宿主机端口 |
| `TZ` | `Asia/Shanghai` | 时区 |
| `ADMIN_PASSWORD` | `admin123` | 首次启动时创建 admin 的密码 |

### 镜像标签

推送 `v*` 标签时由 GitHub Actions 自动构建并发布，一次工作流同时产出：

- `latest`
- `vX.Y.Z`（当前 `v1.5.1`）
- `X.Y.Z`（当前 `1.5.1`）

amd64 与 arm64 分别使用原生 runner 并行构建，再合并为多架构 manifest，不使用 QEMU 模拟。

## 局域网扫描

- 存活判断同时使用 ICMP 与 TCP 端口探测，屏蔽 ping 的设备只要有开放端口也能被发现。
- 探测端口支持逗号与连续范围混写：`22,80,443,8000-8100`；`all` 表示 `1-65535`，建议配合 `/32` 单机扫描。
- 扫描范围默认 `10.10.10.0/24`，支持 CIDR 网段或单个 IP：只填 `192.168.1.10` 时按单机扫描。
- 同一 IP 的开放端口会按服务指纹自动聚合：PVE、Synology、Jellyfin、Home Assistant、Docker API、SMB 等多端口服务合并为一组，其余端口各自成为独立服务；发现结果可展开查看，添加时可选择「合并设备」或「按服务拆分」为主机 + 服务子节点。
- 本地直连运行时还会用系统 ARP 表补充同网段设备；容器桥接网络下依赖开放端口发现。

## 版本管理

当前版本：v1.5.1

版本号遵循 SemVer，唯一来源为 `package.json`；每次更新需递增版本号，并在 `src/lib/version.ts` 的 `CHANGELOG` 顶部补充版本说明。

网页中可在侧边栏底部与「设置 → 版本与更新」查看当前版本和更新说明。

### 发布检查清单

1. `npm version patch|minor|major --no-git-tag-version` 同步更新 `package.json` 与 `package-lock.json`
2. 在 `src/lib/version.ts` 的 `CHANGELOG` 顶部新增对应版本条目
3. 更新 README 的功能说明、当前版本与镜像标签示例
4. 执行 `npm run check && npm run build`
5. 提交并推送 `main`，创建并推送 `vX.Y.Z` 标签
6. 等待 Actions 完成，确认 GHCR 同时包含 amd64 与 arm64

标签推送后，工作流会校验 `package.json`、`package-lock.json`、CHANGELOG 与 README 的版本一致，并检查是否误提交隐私文件，任一项不通过都会终止发布。

### 隐私文件

`data/`、`.env*`、SQLite 数据库、日志、证书私钥（`*.pem` / `*.key` / `*.p12`）与 `.trae/` 本地目录均已排除在仓库和镜像构建上下文之外。提交前可用 `git status --ignored` 核对；需要提供配置模板时，只提交不含真实值的 `.env.example`。

## 本地开发

```bash
npm install
npm run dev        # 前端 5173 + API 3001
npm run check      # TypeScript 检查
npm run build      # 生产构建
```

本地构建镜像：

```bash
docker build -t serverflow:local .
```
