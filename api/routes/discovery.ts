import { Router } from 'express';
import type { Request, Response } from 'express';
import { DEFAULT_PORTS, guessLocalCidr, scanNetwork } from '../services/scanner.js';
import { fetchPveInventory } from '../services/pve.js';
import { fetchDockerInventory } from '../services/docker.js';
import { fetchSshInventory } from '../services/ssh.js';
import { parseImportText, parseProxyList } from '../services/parser.js';

const router = Router();

router.get('/discover/info', (_req: Request, res: Response) => {
  res.json({ cidr: guessLocalCidr(), ports: DEFAULT_PORTS });
});

/** SSE：实时返回扫描进度与命中的主机 */
router.get('/discover/scan', async (req: Request, res: Response) => {
  const cidr = String(req.query.cidr || '');
  const portsParam = String(req.query.ports || '');
  const ports = portsParam
    ? portsParam
        .split(',')
        .map((item) => Number(item.trim()))
        .filter((item) => Number.isInteger(item) && item > 0 && item < 65536)
    : DEFAULT_PORTS;
  const timeoutMs = Number(req.query.timeout || 800);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const send = (event: string, data: unknown) => {
    if (closed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    send('start', { cidr, ports, timeoutMs });
    const results = await scanNetwork({
      cidr,
      ports,
      timeoutMs,
      onProgress: (done, total, result) => {
        if (result) send('host', result);
        send('progress', { done, total });
      },
    });
    send('done', { results });
  } catch (error) {
    send('error', { message: (error as Error).message });
  } finally {
    if (!closed) res.end();
  }
});

router.post('/discover/pve', async (req: Request, res: Response) => {
  const { host, tokenId, tokenSecret, allowInsecure } = req.body ?? {};
  if (!host || !tokenId || !tokenSecret) {
    res.status(400).json({ error: '请填写 PVE 地址、Token 名称与密钥' });
    return;
  }
  try {
    const data = await fetchPveInventory({ host, tokenId, tokenSecret, allowInsecure });
    res.json(data);
  } catch (error) {
    res.status(502).json({ error: (error as Error).message });
  }
});

router.post('/discover/docker', async (req: Request, res: Response) => {
  const { mode, socketPath, host, port, secure } = req.body ?? {};
  const resolvedMode = mode === 'tcp' ? 'tcp' : 'socket';
  if (resolvedMode === 'tcp' && !String(host ?? '').trim()) {
    res.status(400).json({ error: '请填写 Docker API 地址' });
    return;
  }
  if (resolvedMode === 'socket' && !String(socketPath ?? '').trim()) {
    res.status(400).json({ error: '请填写 Docker Socket 路径' });
    return;
  }
  try {
    const data = await fetchDockerInventory({
      mode: resolvedMode,
      socketPath,
      host,
      port: Number(port) || undefined,
      secure: secure === true,
    });
    res.json(data);
  } catch (error) {
    res.status(502).json({ error: (error as Error).message });
  }
});

router.post('/discover/ssh', async (req: Request, res: Response) => {
  const { host, port, username, password, privateKey, passphrase } = req.body ?? {};
  if (!String(host ?? '').trim() || !String(username ?? '').trim()) {
    res.status(400).json({ error: '请填写 SSH 主机地址与用户名' });
    return;
  }
  if (!String(password ?? '').trim() && !String(privateKey ?? '').trim()) {
    res.status(400).json({ error: '请填写密码或私钥' });
    return;
  }
  try {
    const data = await fetchSshInventory({
      host: String(host).trim(),
      port: Number(port) || 22,
      username: String(username).trim(),
      password: password ? String(password) : undefined,
      privateKey: privateKey ? String(privateKey) : undefined,
      passphrase: passphrase ? String(passphrase) : undefined,
    });
    res.json(data);
  } catch (error) {
    res.status(502).json({ error: (error as Error).message });
  }
});

router.post('/import/text', (req: Request, res: Response) => {
  const text = String(req.body?.text ?? '');
  if (!text.trim()) {
    res.status(400).json({ error: '请粘贴需要解析的文本' });
    return;
  }
  res.json({ items: parseImportText(text) });
});

router.post('/import/proxies', (req: Request, res: Response) => {
  const text = String(req.body?.text ?? '');
  if (!text.trim()) {
    res.status(400).json({ error: '请粘贴反向代理规则或服务清单' });
    return;
  }
  res.json({ items: parseProxyList(text) });
});

export default router;
