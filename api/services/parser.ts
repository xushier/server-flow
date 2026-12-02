import type { ParsedImportItem, ProxyImportItem } from '../../shared/types.js';

const PORT_PATTERN = /(?:0\.0\.0\.0|\[::\]|127\.0\.0\.1)?:?(\d{2,5})->(\d{2,5})\/(tcp|udp)/g;

function portsToEntry(portsText: string): number | undefined {
  const match = portsText.match(PORT_PATTERN);
  if (!match?.length) return undefined;
  const first = match[0].match(/:?(\d{2,5})->/);
  return first ? Number(first[1]) : undefined;
}

/** 解析 `docker ps --format "{{.Names}}|{{.Ports}}|{{.Status}}"` 形式的输出 */
function parsePipeLines(lines: string[]): ParsedImportItem[] {
  return lines.map((line) => {
    const parts = line.split('|');
    const [name, ports = '', status = ''] = parts;
    return {
      name: name.trim(),
      port: portsToEntry(ports),
      status: status.trim() || undefined,
      tags: ['docker'],
    };
  });
}

/** 解析 docker ps 默认表格输出 */
function parseDockerTable(lines: string[]): ParsedImportItem[] {
  const items: ParsedImportItem[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (/^CONTAINER\s+ID/i.test(line)) continue;
    const columns = line.split(/\s{2,}/);
    if (columns.length < 2) continue;
    const name = columns[columns.length - 1].trim();
    const portsCol = columns.find((col) => col.includes('->')) ?? '';
    const image = columns[1]?.trim();
    items.push({
      name,
      image,
      port: portsToEntry(portsCol),
      tags: ['docker'],
    });
  }
  return items;
}

/** 解析 `名称,IP,端口[,标签]` 形式的自定义清单 */
function parseCsvLines(lines: string[]): ParsedImportItem[] {
  const items: ParsedImportItem[] = [];
  for (const line of lines) {
    const cells = line.split(',').map((cell) => cell.trim());
    if (!cells[0]) continue;
    const ip = cells.find((cell) => /^\d+\.\d+\.\d+\.\d+$/.test(cell));
    const portCell = cells.find((cell) => /^\d{2,5}$/.test(cell));
    items.push({
      name: cells[0],
      ip,
      port: portCell ? Number(portCell) : undefined,
      tags: cells.filter((cell) => /^[\u4e00-\u9fa5a-zA-Z0-9_\-]+$/.test(cell) && cell !== cells[0]),
    });
  }
  return items;
}

export function parseImportText(text: string): ParsedImportItem[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  if (!lines.length) return [];

  const pipeLines = lines.filter((line) => line.includes('|') && line.split('|').length >= 2);
  if (pipeLines.length >= Math.max(1, Math.floor(lines.length * 0.6))) {
    return dedupe(parsePipeLines(pipeLines));
  }
  if (lines.some((line) => line.includes('->'))) {
    return dedupe(parseDockerTable(lines));
  }
  return dedupe(parseCsvLines(lines));
}

function dedupe(items: ParsedImportItem[]): ParsedImportItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.name || seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
}

const IP_PATTERN = /^(?:https?:\/\/)?((?:\d{1,3}\.){3}\d{1,3})(?::(\d{1,5}))?$/i;
const DOMAIN_PATTERN = /^(https?):\/\/([^/:\s]+)(?::(\d{1,5}))?(?:\/\S*)?$/i;
const BARE_DOMAIN_PATTERN = /^(\*?(?:[a-z0-9-]+\.)+[a-z]{2,})(?::(\d{1,5}))?(?:\/\S*)?$/i;
const HEADER_WORDS = /^(规则名称|服务名称?|名称|域名|前端地址|后端地址|目标地址|内网地址|备注|启用状态?|状态)$/;

function splitCells(line: string): string[] {
  return line
    .replace(/\s*->\s*/g, '\t')
    .split(/\t|\||,|\s{2,}/)
    .map((cell) => cell.trim())
    .filter(Boolean);
}

/**
 * 解析反代工具（Lucky 等）规则列表复制出来的服务清单。
 * 支持 `服务名, 内网IP:端口, 反代域名[:端口], 备注`，
 * 分隔符兼容逗号 / 制表符 / 竖线 / 箭头 / 连续空格。
 */
export function parseProxyList(text: string): ProxyImportItem[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  const items: ProxyImportItem[] = [];

  for (const line of lines) {
    const cells = splitCells(line);
    if (!cells.length) continue;
    if (cells.every((cell) => HEADER_WORDS.test(cell))) continue;

    let targetIp: string | undefined;
    let targetPort: number | undefined;
    let domain: string | undefined;
    let domainPort: number | undefined;
    let scheme: 'http' | 'https' | undefined;
    let name = '';
    const leftovers: string[] = [];

    for (const cell of cells) {
      const ipMatch = cell.match(IP_PATTERN);
      if (ipMatch && !targetIp) {
        targetIp = ipMatch[1];
        targetPort = ipMatch[2] ? Number(ipMatch[2]) : undefined;
        continue;
      }
      const urlMatch = cell.match(DOMAIN_PATTERN);
      if (urlMatch && !domain) {
        scheme = urlMatch[1].toLowerCase() as 'http' | 'https';
        domain = urlMatch[2];
        domainPort = urlMatch[3] ? Number(urlMatch[3]) : undefined;
        continue;
      }
      const domainMatch = cell.match(BARE_DOMAIN_PATTERN);
      if (domainMatch && !domain) {
        domain = domainMatch[1];
        domainPort = domainMatch[2] ? Number(domainMatch[2]) : undefined;
        continue;
      }
      if (!name && !HEADER_WORDS.test(cell) && !/^(启用|禁用|true|false|on|off)$/i.test(cell)) {
        name = cell;
        continue;
      }
      leftovers.push(cell);
    }

    if (!targetIp && !domain) continue;
    if (!name) {
      name = domain ? domain.split('.')[0] : `服务 ${targetIp}`;
    }

    items.push({
      name,
      targetIp,
      targetPort,
      domain,
      domainPort,
      scheme,
      notes: leftovers.length ? leftovers.join(' · ') : undefined,
    });
  }

  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.name.toLowerCase()}|${item.domain ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
