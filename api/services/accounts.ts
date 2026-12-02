import crypto from 'crypto';
import { getDb } from './db.js';

export type UserRole = 'admin' | 'viewer';

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface UserRow extends PublicUser {
  passwordHash: string;
}

export const SESSION_COOKIE = 'sf_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const DEFAULT_SETTINGS: Record<string, string> = {
  siteName: 'ServerFlow',
  siteSubtitle: 'homelab topology & service console',
  authRequired: 'false',
  sessionDays: '7',
};

let bootstrapped = false;

export function ensureBootstrap(): void {
  if (bootstrapped) return;
  // 先置位，避免 createUser -> findUser -> ensureBootstrap 递归
  bootstrapped = true;
  const db = getDb();
  Object.entries(DEFAULT_SETTINGS).forEach(([key, value]) => {
    db.run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [key, value]);
  });
  const row = db.get('SELECT COUNT(*) AS total FROM users') as { total: number } | null;
  if (!row || Number(row.total) === 0) {
    const password = process.env.ADMIN_PASSWORD || 'admin123';
    createUser({
      username: 'admin',
      displayName: '管理员',
      password,
      role: 'admin',
    });
    console.log(
      `[serverflow] 已创建初始管理员 admin（密码：${process.env.ADMIN_PASSWORD ? '来自 ADMIN_PASSWORD' : 'admin123'}）`,
    );
  }
  bootstrapped = true;
}

export function getSettings(): Record<string, string> {
  ensureBootstrap();
  const rows = getDb().all('SELECT key, value FROM settings') as Array<{
    key: string;
    value: string;
  }>;
  const settings = { ...DEFAULT_SETTINGS };
  rows.forEach((row) => {
    settings[row.key] = String(row.value);
  });
  return settings;
}

export function authRequired(): boolean {
  return getSettings().authRequired === 'true';
}

export function saveSettings(patch: Record<string, unknown>): Record<string, string> {
  ensureBootstrap();
  const db = getDb();
  const allowed = new Set(Object.keys(DEFAULT_SETTINGS));
  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  db.run('BEGIN');
  try {
    Object.entries(patch).forEach(([key, value]) => {
      if (!allowed.has(key)) return;
      upsert.run([key, String(value)]);
    });
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  } finally {
    upsert.finalize();
  }
  return getSettings();
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const candidate = crypto.scryptSync(password, salt, 64);
  return expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate);
}

function mapRow(row: Record<string, unknown>): UserRow {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name ?? row.username),
    role: (row.role === 'viewer' ? 'viewer' : 'admin') as UserRole,
    createdAt: String(row.created_at),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
    passwordHash: String(row.password_hash),
  };
}

export function listUsers(): PublicUser[] {
  ensureBootstrap();
  const rows = getDb().all(
    'SELECT id, username, display_name, role, created_at, last_login_at, password_hash FROM users ORDER BY created_at',
  ) as Array<Record<string, unknown>>;
  return rows.map((row) => {
    const { passwordHash: _passwordHash, ...user } = mapRow(row);
    return user;
  });
}

export function findUser(username: string): UserRow | null {
  ensureBootstrap();
  const row = getDb().get(
    'SELECT id, username, display_name, role, created_at, last_login_at, password_hash FROM users WHERE username = ? COLLATE NOCASE',
    [username],
  ) as Record<string, unknown> | null;
  return row ? mapRow(row) : null;
}

export function findUserById(id: string): UserRow | null {
  const row = getDb().get(
    'SELECT id, username, display_name, role, created_at, last_login_at, password_hash FROM users WHERE id = ?',
    [id],
  ) as Record<string, unknown> | null;
  return row ? mapRow(row) : null;
}

export interface CreateUserInput {
  username: string;
  password: string;
  displayName?: string;
  role?: UserRole;
}

export function createUser(input: CreateUserInput): PublicUser {
  const username = input.username.trim();
  if (username.length < 2) throw new Error('用户名至少需要 2 个字符');
  if (input.password.length < 6) throw new Error('密码至少需要 6 个字符');
  if (findUser(username)) throw new Error('该用户名已存在');
  const user: UserRow = {
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    username,
    displayName: input.displayName?.trim() || username,
    role: input.role === 'viewer' ? 'viewer' : 'admin',
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
    passwordHash: hashPassword(input.password),
  };
  getDb().run(
    'INSERT INTO users (id, username, display_name, password_hash, role, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      user.id,
      user.username,
      user.displayName,
      user.passwordHash,
      user.role,
      user.createdAt,
      user.lastLoginAt,
    ],
  );
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return publicUser;
}

export interface UpdateUserInput {
  displayName?: string;
  role?: UserRole;
  password?: string;
}

export function updateUser(id: string, input: UpdateUserInput): PublicUser {
  const existing = findUserById(id);
  if (!existing) throw new Error('用户不存在');
  const displayName = input.displayName?.trim() || existing.displayName;
  const role = input.role === 'viewer' ? 'viewer' : input.role === 'admin' ? 'admin' : existing.role;
  const passwordHash = input.password ? hashPassword(input.password) : existing.passwordHash;
  if (input.password && input.password.length < 6) throw new Error('密码至少需要 6 个字符');
  getDb().run(
    'UPDATE users SET display_name = ?, role = ?, password_hash = ? WHERE id = ?',
    [displayName, role, passwordHash, id],
  );
  const updated = findUserById(id) as UserRow;
  const { passwordHash: _passwordHash, ...user } = updated;
  return user;
}

export function deleteUser(id: string): void {
  const user = findUserById(id);
  if (!user) throw new Error('用户不存在');
  if (user.role === 'admin') {
    const admins = listUsers().filter((item) => item.role === 'admin');
    if (admins.length <= 1) throw new Error('至少需要保留一个管理员账号');
  }
  getDb().run('DELETE FROM sessions WHERE user_id = ?', [id]);
  getDb().run('DELETE FROM users WHERE id = ?', [id]);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyLogin(username: string, password: string): PublicUser | null {
  const user = findUser(username);
  if (!user) return null;
  if (!verifyPasswordHash(password, user.passwordHash)) return null;
  const now = new Date().toISOString();
  getDb().run('UPDATE users SET last_login_at = ? WHERE id = ?', [now, user.id]);
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return { ...publicUser, lastLoginAt: now };
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const days = Number.parseInt(getSettings().sessionDays ?? '7', 10) || 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  getDb().run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    [hashToken(token), userId, new Date().toISOString(), expiresAt],
  );
  return { token, expiresAt };
}

export function readSession(token: string | undefined | null): PublicUser | null {
  if (!token) return null;
  const row = getDb().get(
    'SELECT user_id, expires_at FROM sessions WHERE token_hash = ?',
    [hashToken(token)],
  ) as { user_id: string; expires_at: string } | null;
  if (!row) return null;
  if (Date.parse(String(row.expires_at)) < Date.now()) {
    getDb().run('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
    return null;
  }
  const user = findUserById(String(row.user_id));
  if (!user) return null;
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return publicUser;
}

export function deleteSession(token: string | undefined | null): void {
  if (!token) return;
  getDb().run('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
}

export function cleanupSessions(): void {
  getDb().run('DELETE FROM sessions WHERE expires_at < ?', [new Date().toISOString()]);
}

export function sessionCookieOptions() {
  const days = Number.parseInt(getSettings().sessionDays ?? '7', 10) || 7;
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: Math.min(days, 30) * 24 * 60 * 60 * 1000,
    secure: process.env.COOKIE_SECURE === 'true',
  };
}

export const SESSION_TTL = SESSION_TTL_MS;
