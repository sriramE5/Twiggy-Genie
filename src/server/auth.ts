import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db.js';
import type { DietType, User } from './types.js';
import { getCityCoords, getDefaultAddress, normalizeCity } from './geo.js';
import { normalizeAllergens, normalizeDiet } from './guardrails.js';

export interface AuthedRequest extends Request {
  user?: User;
  token?: string;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  diet: string;
  allergens_json: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  default_budget: number;
  is_eval: number;
  created_at: string;
}

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    diet: normalizeDiet(row.diet),
    allergens: JSON.parse(row.allergens_json || '[]') as string[],
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    default_budget: row.default_budget,
    is_eval: Boolean(row.is_eval),
    created_at: row.created_at,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function issueSessionToken(userId: string, ttlDays = 30): string {
  const db = getDb();
  const token = `twg_${crypto.randomBytes(24).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(hashToken(token), userId, expiresAt, now.toISOString());
  return token;
}

export function revokeSessionToken(token: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function getUserByToken(token?: string | null): User | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(hashToken(token)) as (UserRow & { expires_at: string }) | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    return null;
  }
  return mapUserRow(row);
}

export function getUserById(userId: string): User | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? mapUserRow(row) : null;
}

export function createUserAccount(input: {
  email: string;
  password: string;
  name: string;
  diet?: DietType | string;
  allergens?: string[];
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  default_budget?: number;
  is_eval?: boolean;
}): { user: User; token: string } {
  const db = getDb();
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const city = normalizeCity(input.city || 'Bengaluru');
  const coords = getCityCoords(city);
  const lat = typeof input.lat === 'number' && Number.isFinite(input.lat) ? input.lat : coords.lat;
  const lng = typeof input.lng === 'number' && Number.isFinite(input.lng) ? input.lng : coords.lng;
  const address = (input.address || '').trim() || getDefaultAddress(city);
  const diet = normalizeDiet(input.diet || 'nonveg');
  const allergens = normalizeAllergens(input.allergens || []);
  const budget =
    typeof input.default_budget === 'number' && input.default_budget > 0
      ? Math.round(input.default_budget)
      : 500;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, email, password_hash, name, diet, allergens_json, city, address, lat, lng, default_budget, is_eval, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.email.toLowerCase().trim(),
    hashPassword(input.password),
    input.name.trim() || 'Twiggy User',
    diet,
    JSON.stringify(allergens),
    city,
    address,
    lat,
    lng,
    budget,
    input.is_eval ? 1 : 0,
    createdAt
  );

  const user = getUserById(id)!;
  const token = issueSessionToken(id);
  return { user, token };
}

export function authenticateUser(email: string, password: string): { user: User; token: string } | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.toLowerCase().trim()) as UserRow | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  const user = mapUserRow(row);
  const token = issueSessionToken(user.id);
  return { user, token };
}

export function updateUserProfile(
  userId: string,
  patch: Partial<{
    name: string;
    diet: string;
    allergens: string[];
    city: string;
    address: string;
    lat: number;
    lng: number;
    default_budget: number;
  }>
): User {
  const current = getUserById(userId);
  if (!current) throw new Error('User not found');

  const city = patch.city ? normalizeCity(patch.city) : current.city;
  const cityChanged = patch.city && normalizeCity(patch.city) !== current.city;
  const defaultCoords = cityChanged ? getCityCoords(city) : { lat: current.lat, lng: current.lng };
  const lat = typeof patch.lat === 'number' && Number.isFinite(patch.lat) ? patch.lat : defaultCoords.lat;
  const lng = typeof patch.lng === 'number' && Number.isFinite(patch.lng) ? patch.lng : defaultCoords.lng;
  const address =
    patch.address !== undefined && patch.address.trim()
      ? patch.address.trim()
      : cityChanged
        ? getDefaultAddress(city)
        : current.address;
  const name = patch.name !== undefined && patch.name.trim() ? patch.name.trim() : current.name;
  const diet = patch.diet !== undefined ? normalizeDiet(patch.diet) : current.diet;
  const allergens =
    patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : current.allergens;
  const budget =
    typeof patch.default_budget === 'number' && patch.default_budget > 0
      ? Math.round(patch.default_budget)
      : current.default_budget;

  const db = getDb();
  db.prepare(
    `UPDATE users SET name = ?, diet = ?, allergens_json = ?, city = ?, address = ?, lat = ?, lng = ?, default_budget = ? WHERE id = ?`
  ).run(name, diet, JSON.stringify(allergens), city, address, lat, lng, budget, userId);

  return getUserById(userId)!;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  // Support query token for EventSource SSE streams (browser EventSource cannot set custom headers)
  const qToken = req.query.token;
  if (typeof qToken === 'string' && qToken.trim()) {
    return qToken.trim();
  }
  return null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = getUserByToken(token);
  if (!user || !token) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Valid Bearer token required. Sign in or call POST /api/eval/token.',
    });
    return;
  }
  req.user = user;
  req.token = token;
  next();
}
