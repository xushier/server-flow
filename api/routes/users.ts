import { Router, type Request, type Response } from 'express';
import {
  createUser,
  deleteUser,
  listUsers,
  updateUser,
  type UserRole,
} from '../services/accounts.js';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.json({ users: listUsers() });
});

router.post('/', (req: Request, res: Response) => {
  const { username, password, displayName, role } = (req.body ?? {}) as {
    username?: string;
    password?: string;
    displayName?: string;
    role?: UserRole;
  };
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: '用户名和密码不能为空' });
  }
  const user = createUser({ username, password, displayName, role });
  return res.status(201).json({ user });
});

router.patch('/:id', (req: Request, res: Response) => {
  const { displayName, role, password } = (req.body ?? {}) as {
    displayName?: string;
    role?: UserRole;
    password?: string;
  };
  const current = res.locals.user as { id?: string } | null | undefined;
  if (current?.id === req.params.id && role === 'viewer') {
    return res.status(400).json({ error: '不能把自己的账号降级为只读' });
  }
  const user = updateUser(req.params.id, { displayName, role, password });
  return res.json({ user });
});

router.delete('/:id', (req: Request, res: Response) => {
  const current = res.locals.user as { id?: string } | null | undefined;
  if (current?.id === req.params.id) {
    return res.status(400).json({ error: '不能删除当前登录的账号' });
  }
  deleteUser(req.params.id);
  return res.json({ ok: true });
});

export default router;
