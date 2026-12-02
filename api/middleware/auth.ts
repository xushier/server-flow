import type { NextFunction, Request, Response } from 'express';
import { authRequired, readSession, SESSION_COOKIE } from '../services/accounts.js';

export function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  header.split(';').forEach((part) => {
    const index = part.indexOf('=');
    if (index < 0) return;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) return;
    result[key] = decodeURIComponent(value);
  });
  return result;
}

/** 解析会话并挂到 res.locals，供后续路由读取 */
export function attachUser(req: Request, res: Response, next: NextFunction) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  res.locals.sessionToken = token ?? null;
  res.locals.user = readSession(token);
  next();
}

/** 开启登录校验后，未登录请求会被拒绝 */
export function requireLogin(_req: Request, res: Response, next: NextFunction) {
  if (!authRequired()) return next();
  if (res.locals.user) return next();
  res.status(401).json({ error: '请先登录' });
}

/** 设置与用户管理需要管理员权限（未开启登录时视为本地管理员） */
export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (!authRequired()) return next();
  const user = res.locals.user as { role?: string } | null | undefined;
  if (!user) return res.status(401).json({ error: '请先登录' });
  if (user.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}
