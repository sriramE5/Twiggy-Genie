import { Router } from 'express';
import crypto from 'node:crypto';
import {
  authenticateUser,
  createUserAccount,
  requireAuth,
  revokeSessionToken,
  updateUserProfile,
  type AuthedRequest,
} from '../auth.js';
import { normalizeCity } from '../geo.js';
import { normalizeAllergens, normalizeDiet } from '../guardrails.js';

export const authRoutes = Router();

/**
 * REQUIRED CONTRACT FOR AUTOMATED EVALS:
 * POST /api/eval/token
 * Body: {"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}
 * Creates a fresh user with that profile and returns {"token": "..."} usable as MCP bearer token.
 */
authRoutes.post('/eval/token', (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const diet = normalizeDiet(typeof body.diet === 'string' ? body.diet : 'nonveg');
    const allergens = normalizeAllergens(body.allergens);
    const city = normalizeCity(typeof body.city === 'string' ? body.city : 'Bengaluru');
    const budget =
      typeof body.budget === 'number' && Number.isFinite(body.budget) && body.budget > 0
        ? Math.round(body.budget)
        : 500;
    const address = typeof body.address === 'string' && body.address.trim() ? body.address.trim() : undefined;
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : `Eval User (${city})`;
    const suffix = crypto.randomBytes(6).toString('hex');

    const { user, token } = createUserAccount({
      email: `eval_${suffix}@twiggy.test`,
      password: crypto.randomBytes(16).toString('hex'),
      name,
      diet,
      allergens,
      city,
      address,
      lat: typeof body.lat === 'number' ? body.lat : undefined,
      lng: typeof body.lng === 'number' ? body.lng : undefined,
      default_budget: budget,
      is_eval: true,
    });

    res.status(200).json({ token, user });
  } catch (err) {
    res.status(400).json({
      error: 'EVAL_TOKEN_ERROR',
      message: err instanceof Error ? err.message : 'Failed to create eval token',
    });
  }
});

authRoutes.post('/auth/signup', (req, res) => {
  try {
    const { email, password, name, diet, allergens, city, address, default_budget } = (req.body || {}) as Record<string, unknown>;
    if (typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'INVALID_EMAIL', message: 'A valid email address is required.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'WEAK_PASSWORD', message: 'Password must be at least 6 characters.' });
      return;
    }
    const { user, token } = createUserAccount({
      email,
      password,
      name: typeof name === 'string' ? name : email.split('@')[0],
      diet: typeof diet === 'string' ? diet : 'veg',
      allergens: Array.isArray(allergens) ? (allergens as string[]) : [],
      city: typeof city === 'string' ? city : 'Bengaluru',
      address: typeof address === 'string' ? address : undefined,
      default_budget: typeof default_budget === 'number' ? default_budget : 500,
    });
    res.status(201).json({ token, user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Signup failed';
    const isDup = msg.toLowerCase().includes('unique');
    res.status(isDup ? 409 : 400).json({
      error: isDup ? 'EMAIL_EXISTS' : 'SIGNUP_FAILED',
      message: isDup ? 'An account with this email already exists.' : msg,
    });
  }
});

authRoutes.post('/auth/login', (req, res) => {
  const { email, password } = (req.body || {}) as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'INVALID_INPUT', message: 'Email and password are required.' });
    return;
  }
  const result = authenticateUser(email, password);
  if (!result) {
    res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
    return;
  }
  res.json(result);
});

authRoutes.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.token) revokeSessionToken(req.token);
  res.json({ ok: true });
});

authRoutes.get('/profile', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

authRoutes.put('/profile', requireAuth, (req: AuthedRequest, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const updated = updateUserProfile(req.user!.id, {
      name: typeof body.name === 'string' ? body.name : undefined,
      diet: typeof body.diet === 'string' ? body.diet : undefined,
      allergens: Array.isArray(body.allergens) ? (body.allergens as string[]) : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
      address: typeof body.address === 'string' ? body.address : undefined,
      lat: typeof body.lat === 'number' ? body.lat : undefined,
      lng: typeof body.lng === 'number' ? body.lng : undefined,
      default_budget: typeof body.default_budget === 'number' ? body.default_budget : undefined,
    });
    res.json({ user: updated });
  } catch (err) {
    res.status(400).json({
      error: 'PROFILE_UPDATE_FAILED',
      message: err instanceof Error ? err.message : 'Could not update profile',
    });
  }
});
