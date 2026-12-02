import { Router, type Request, type Response } from 'express';
import {
  cleanupSessions,
  createSession,
  deleteSession,
  getSettings,
  SESSION_COOKIE,
  sessionCookieOptions,
  verifyLogin,
} from '../services/accounts.js';

const router = Router();

router.get('/me', (_req: Request, res: Response) => {
  const settings = getSettings();
  res.json({
    user: res.locals.user ?? null,
    authRequired: settings.authRequired === 'true',
    siteName: settings.siteName,
  });
});

router.post('/login', (req: Request, res: Response) => {
  const { username, password } = (req.body ?? {}) as {
    username?: unknown;
    password?: unknown;
  };
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: '请输入用户名和密码' });
  }
  const user = verifyLogin(username, password);
  if (!user) return res.status(401).json({ error: '用户名或密码错误' });
  cleanupSessions();
  const { token, expiresAt } = createSession(user.id);
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  return res.json({ user, expiresAt });
});

router.post('/logout', (req: Request, res: Response) => {
  deleteSession(res.locals.sessionToken);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

export default router;
