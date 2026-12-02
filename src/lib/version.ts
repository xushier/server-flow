import pkg from '../../package.json';

/**
 * 版本号唯一来源：package.json。
 * 每次代码更新必须递增版本号，并在 CHANGELOG 顶部补充一条版本说明，
 * 页面会读取这里的内容展示（侧边栏 + 设置页「版本与更新」）。
 */
export const APP_VERSION = pkg.version;

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  notes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.1.1',
    date: '2026-12-02',
    title: '扫描与反代编辑修复',
    notes: [
      '局域网发现支持直接填写单个 IP（自动按 /32 处理），CIDR 网段扫描保持不变',
      '修复反向代理 URL 每输入一个字符就失去焦点的问题',
      '反向代理 URL 可独立设置协议与端口，粘贴完整 URL 会自动解析协议、主机和端口',
      '修复力导向 / 分栏布局拖动卡片后节点消失的问题，并过滤非法坐标',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-02',
    title: '服务识别与在线状态自动探测',
    notes: [
      '扫描结果识别常见端口服务：8006 PVE、5666 FnOS、22 SSH、5000/5001 Synology、8123 Home Assistant、9000 Portainer 等',
      '推断类型细化：PVE 主机 / NAS / Docker / 普通设备',
      '发现结果新增「识别服务」列，加入拓扑时自动写入服务名称',
      '在线状态自动探测：拓扑页与服务页每 60 秒探测节点存活并回写状态',
      '拓扑工具栏与服务页新增手动「在线探测 / 刷新状态」按钮',
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-02',
    title: '局域网扫描增强',
    notes: [
      '主机存活改为 ICMP 与 TCP 端口并行判断，屏蔽 ping 的设备也能被发现',
      '扫描结束时通过 ARP 表补充同网段在线设备',
      '探测端口支持连续范围（如 8000-8100）与 all（1-65535），并支持 /32 单机扫描',
      '增加扫描规模上限校验，停止扫描会立即中止探测任务',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-02',
    title: '首个多架构发布',
    notes: [
      '默认明亮琥珀主题，拓扑默认力导向并收紧布局，单屏可见更多卡片',
      '树形 / 横向分栏 / 力导向三种布局，正交总线布线支持悬停联动高亮',
      '卡片拖动统一碰撞检测与网格吸附，Docker 容器按分组自动成行',
      'SQLite 持久化、用户与权限管理、导出备份',
      'GitHub Actions 自动构建 amd64 / arm64 多架构镜像与版本标签',
    ],
  },
];
