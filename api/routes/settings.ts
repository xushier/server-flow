import { Router, type NextFunction, type Request, type Response } from 'express';
import { getSettings, saveSettings } from '../services/accounts.js';
import { getStorageInfo, readTopology } from '../services/store.js';

const router = Router();

router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    // 触发首次初始化 / 旧 JSON 迁移，保证统计信息准确
    await readTopology();
    res.json({
      settings: getSettings(),
      storage: getStorageInfo(),
      server: {
        node: process.version,
        uptime: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.put('/', (req: Request, res: Response) => {
  const patch = (req.body ?? {}) as Record<string, unknown>;
  const settings = saveSettings(patch);
  res.json({ settings });
});

export default router;
