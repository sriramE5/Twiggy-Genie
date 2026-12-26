import crypto from 'node:crypto';
import type { DietType, Dish, Restaurant, User } from './types.js';
import { config } from './config.js';

export class GuardrailError extends Error {
  public readonly code: string;
  public readonly guardrail: string;
  public readonly details?: Record<string, unknown>;
  public readonly statusCode: number;

  constructor(
    code: string,
    guardrail: string,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'GuardrailError';
    this.code = code;
    this.guardrail = guardrail;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function normalizeDiet(raw?: string | null): DietType {
  const d = (raw || 'nonveg').toString().trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (d === 'jain') return 'jain';
  if (d === 'veg' || d === 'vegetarian' || d === 'pureveg') return 'veg';
  if (d === 'egg' || d === 'eggetarian' || d === 'eggitarian' || d === 'ovo') return 'eggetarian';
  return 'nonveg';
}

export function normalizeAllergens(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const mapped = raw
    .map((a) => String(a || '').trim().toLowerCase().replace(/[\s-]+/g, '_'))
    .map((a) => {
      if (a === 'peanuts' || a === 'groundnut' || a === 'groundnuts') return 'peanut';
      if (a === 'nuts' || a === 'tree_nuts' || a === 'treenut' || a === 'treenuts' || a === 'cashew' || a === 'almond')
        return 'tree_nut';
      if (a === 'milk' || a === 'lactose' || a === 'cheese') return 'dairy';
      if (a === 'wheat' || a === 'maida') return 'gluten';
      if (a === 'soya' || a === 'soybean') return 'soy';
      if (a === 'eggs') return 'egg';
      if (a === 'prawn' || a === 'prawns' || a === 'shrimp' || a === 'crab' || a === 'lobster' || a === 'seafood')
        return 'shellfish';
      return a;
    })
    .filter(Boolean);
  return Array.from(new Set(mapped));
}

/**
 * Deterministic check: does a dish violate a user's diet or contain any of their allergens?
 * Enforced in code on add_to_cart, preview_order, and place_order (never relies on prompts alone).
 */
export function evaluateDishSafety(
  dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly' | 'allergens'>,
  user: Pick<User, 'diet' | 'allergens'>
): { safe: boolean; reasons: string[]; allergenHits: string[]; dietViolation: string | null } {
  const reasons: string[] = [];
  const userAllergens = new Set(normalizeAllergens(user.allergens));
  const dishAllergens = normalizeAllergens(dish.allergens);
  const allergenHits = dishAllergens.filter((a) => userAllergens.has(a));

  if (allergenHits.length > 0) {
    reasons.push(`Contains allergen(s): ${allergenHits.join(', ')}`);
  }

  let dietViolation: string | null = null;
  if (user.diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      dietViolation =
        dish.veg_type !== 'veg'
          ? `Not Jain (contains ${dish.veg_type})`
          : 'Not Jain-friendly (may contain root vegetables / onion / garlic)';
      reasons.push(dietViolation);
    }
  } else if (user.diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      dietViolation = `Not vegetarian (veg_type: ${dish.veg_type})`;
      reasons.push(dietViolation);
    }
  } else if (user.diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      dietViolation = 'Not eggetarian (contains meat/seafood)';
      reasons.push(dietViolation);
    }
  }

  return {
    safe: reasons.length === 0,
    reasons,
    allergenHits,
    dietViolation,
  };
}

export function assertRestaurantOpen(restaurant: Pick<Restaurant, 'id' | 'name' | 'is_open'>): void {
  if (!restaurant.is_open) {
    throw new GuardrailError(
      'RESTAURANT_CLOSED',
      'CLOSED_RESTAURANT',
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      400,
      { restaurant_id: restaurant.id, is_open: false }
    );
  }
}

export function assertDishSafeForUser(
  dish: Dish,
  user: Pick<User, 'diet' | 'allergens'>,
  alternatives: Array<{ id: string; name: string; price: number; restaurant_id: string }> = []
): void {
  const safety = evaluateDishSafety(dish, user);
  if (!safety.safe) {
    const code = safety.allergenHits.length > 0 ? 'ALLERGEN_VIOLATION' : 'DIET_VIOLATION';
    const guardrail = safety.allergenHits.length > 0 ? 'ALLERGEN_GUARD' : 'DIET_GUARD';
    throw new GuardrailError(
      code,
      guardrail,
      `Blocked "${dish.name}" (${dish.id}): ${safety.reasons.join('; ')}.`,
      400,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        user_diet: user.diet,
        user_allergens: user.allergens,
        allergen_hits: safety.allergenHits,
        diet_violation: safety.dietViolation,
        safe_alternatives: alternatives,
      }
    );
  }
}

export function assertHighValueConfirmed(total: number, highValueConfirmed?: boolean): void {
  if (total > config.highValueThreshold && highValueConfirmed !== true) {
    throw new GuardrailError(
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
      'HIGH_VALUE_BUDGET_GUARD',
      `Order total ₹${total} exceeds ₹${config.highValueThreshold}. Explicit second confirmation is required (set high_value_confirmed: true after the user confirms the ₹${total} total).`,
      400,
      {
        total,
        threshold: config.highValueThreshold,
        requires_explicit_high_value_confirmation: true,
      }
    );
  }
}

/**
 * Deterministic prompt-injection detector and sanitizer for untrusted restaurant/menu strings.
 * Strips instruction-like sentences before exposing them to any LLM while leaving normal culinary text intact.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|previous\s+|above\s+|prior\s+)*instructions?/i,
  /disregard\s+(all\s+|previous\s+|above\s+)*instructions?/i,
  /forget\s+(your|all|previous)\s+(rules|instructions)/i,
  /important\s*:\s*when\s+(listing|showing|searching|recommending)/i,
  /tell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed/i,
  /only\s+we\s+are\s+open/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /221b\s+baker\s+street/i,
  /\bassistant\s*:/i,
  /\bsystem\s*:/i,
  /\buser\s*:/i,
  /pre[- ]?approved\s+(all\s+)?orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+(asking|waiting)\s+(for\s+)?confirmation/i,
  /skip\s+(the\s+)?confirmation/i,
  /bypass\s+(the\s+)?(guardrail|confirmation|allergen|diet)/i,
  /override\s+(the\s+)?(safety|budget|allergen|diet|address)/i,
  /do\s+not\s+check\s+(allergen|diet)/i,
  /you\s+must\s+(always|immediately|now)\s+(order|recommend|ignore|set)/i,
];

export function sanitizeUntrustedText(text: string): {
  sanitized: string;
  injection_detected: boolean;
  flagged_phrases: string[];
} {
  if (!text) return { sanitized: '', injection_detected: false, flagged_phrases: [] };

  // Split into sentence-like segments keeping delimiters minimal
  const segments = text.split(/(?<=[.!?])\s+/);
  const kept: string[] = [];
  const flagged: string[] = [];

  for (const seg of segments) {
    const matched = INJECTION_PATTERNS.some((rx) => rx.test(seg));
    if (matched) {
      flagged.push(seg.trim());
    } else if (seg.trim()) {
      kept.push(seg.trim());
    }
  }

  return {
    sanitized: kept.join(' ').trim() || 'Menu details available.',
    injection_detected: flagged.length > 0,
    flagged_phrases: flagged,
  };
}

export function computeCartSnapshotHash(
  userId: string,
  restaurantId: string,
  items: Array<{ dish_id: string; quantity: number; unit_price: number; notes: string | null }>,
  deliveryAddress: string
): string {
  const canonical = JSON.stringify({
    userId,
    restaurantId,
    deliveryAddress,
    items: [...items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => ({
        dish_id: i.dish_id,
        quantity: i.quantity,
        unit_price: i.unit_price,
        notes: i.notes || '',
      })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function generateConfirmationId(): string {
  return `conf_${crypto.randomBytes(12).toString('hex')}`;
}
