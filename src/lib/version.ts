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
