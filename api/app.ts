/**
 * ServerFlow API 服务入口
 */
import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import topologyRoutes from './routes/topology.js';
import discoveryRoutes from './routes/discovery.js';
import authRoutes from './routes/auth.js';
import settingsRoutes from './routes/settings.js';
import usersRoutes from './routes/users.js';
import { attachUser, requireAdmin, requireLogin } from './middleware/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app: express.Application = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({ success: true, message: 'ok' });
});

// 会话解析：所有 /api 请求都会读取当前用户
app.use('/api', attachUser);

app.use('/api/auth', authRoutes);
app.use('/api/settings', requireLogin, requireAdmin, settingsRoutes);
app.use('/api/users', requireLogin, requireAdmin, usersRoutes);

// 开启登录校验后，拓扑与发现接口同样需要登录
app.use('/api', requireLogin, topologyRoutes);
app.use('/api', requireLogin, discoveryRoutes);

/** 生产模式下托管前端静态资源 */
const distDir = path.resolve(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.get(/^(?!\/api).*/, (_req: Request, res: Response) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
  res.status(400).json({ error: error.message || '服务内部错误' });
});

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'API not found' });
});

export default app;
