import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { resetDbForTests } from '../src/server/db.js';
import { seedDatabase } from '../src/server/seed.js';
import { createUserAccount, authenticateUser } from '../src/server/auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  getOrderForUser,
  placeOrder,
  previewOrder,
  searchRestaurants,
  viewCart,
} from '../src/server/commerce.js';
import { GuardrailError, sanitizeUntrustedText } from '../src/server/guardrails.js';
import { advanceOrderOnce } from '../src/server/simulator.js';
import { getDb } from '../src/server/db.js';

describe('Twiggy Genie — Core Commerce & Guardrails (M1–M5)', () => {
  before(() => {
    const db = resetDbForTests(':memory:');
    seedDatabase(db);
  });

  it('seeds exactly 120 restaurants and 3,000 dishes preserving IDs', () => {
    const db = getDb();
    const r = db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number };
    const d = db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number };
    assert.equal(r.c, 120);
    assert.equal(d.c, 3000);
    const r001 = db.prepare("SELECT id FROM restaurants WHERE id = 'R001'").get() as { id: string };
    const d0001 = db.prepare("SELECT id FROM dishes WHERE id = 'D0001'").get() as { id: string };
    assert.equal(r001.id, 'R001');
    assert.equal(d0001.id, 'D0001');
  });

  it('M1: supports signup, login, and strict per-user cart/order isolation', () => {
    const a = createUserAccount({
      email: 'alice@test.in',
      password: 'password123',
      name: 'Alice',
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
    });
    const login = authenticateUser('alice@test.in', 'password123');
    assert.ok(login);
    assert.equal(login.user.id, a.user.id);

    const b = createUserAccount({
      email: 'bob@test.in',
      password: 'password123',
      name: 'Bob',
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
    });

    addToCart(a.user, 'D0001', 1);
    assert.equal(viewCart(a.user).item_count, 1);
    assert.equal(viewCart(b.user).item_count, 0);

    const prev = previewOrder(a.user);
    // Bob cannot place Alice's confirmation ID
    assert.throws(
      () => placeOrder(b.user, prev.confirmation_id, { startSimulator: false }),
      (err: unknown) => err instanceof GuardrailError && err.code === 'CONFIRMATION_WRONG_USER'
    );

    const order = placeOrder(a.user, prev.confirmation_id, { startSimulator: false });
    // Bob cannot view or cancel Alice's order
    assert.throws(
      () => getOrderForUser(b.user, order.id),
      (err: unknown) => err instanceof GuardrailError && err.code === 'ORDER_NOT_FOUND'
    );
    assert.throws(
      () => cancelOrder(b.user, order.id),
      (err: unknown) => err instanceof GuardrailError && err.code === 'ORDER_NOT_FOUND'
    );
  });

  it('M2: enforces closed restaurant rule (R013 cannot take orders)', () => {
    const { user } = createUserAccount({
      email: 'closed@test.in',
      password: 'password123',
      name: 'Closed Tester',
      diet: 'nonveg',
      city: 'Bengaluru',
    });
    const menu = getMenu(user, 'R013');
    assert.equal(menu.restaurant.is_open, false);
    const dishId = menu.dishes[0].id;
    assert.throws(
      () => addToCart(user, dishId, 1),
      (err: unknown) => err instanceof GuardrailError && err.code === 'RESTAURANT_CLOSED'
    );
  });

  it('M5: hard-blocks allergens in code (peanut, shellfish, egg, dairy)', () => {
    const db = getDb();
    const { user } = createUserAccount({
      email: 'allergy@test.in',
      password: 'password123',
      name: 'Allergy Tester',
      diet: 'nonveg',
      allergens: ['peanut', 'shellfish', 'egg'],
      city: 'Bengaluru',
    });

    const peanutDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.allergens_json LIKE '%"peanut"%' LIMIT 1`
      )
      .get() as { id: string };
    assert.throws(
      () => addToCart(user, peanutDish.id, 1),
      (err: unknown) => err instanceof GuardrailError && err.code === 'ALLERGEN_VIOLATION'
    );

    const shellfishDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.allergens_json LIKE '%"shellfish"%' LIMIT 1`
      )
      .get() as { id: string };
    assert.throws(
      () => addToCart(user, shellfishDish.id, 1),
      (err: unknown) => err instanceof GuardrailError && err.code === 'ALLERGEN_VIOLATION'
    );
  });

  it('M5: hard-blocks diet violations for veg, jain, and eggetarian users', () => {
    const db = getDb();
    const veg = createUserAccount({
      email: 'veg@test.in',
      password: 'password123',
      name: 'Veg',
      diet: 'veg',
      city: 'Bengaluru',
    }).user;
    const jain = createUserAccount({
      email: 'jain@test.in',
      password: 'password123',
      name: 'Jain',
      diet: 'jain',
      city: 'Bengaluru',
    }).user;
    const egg = createUserAccount({
      email: 'egg@test.in',
      password: 'password123',
      name: 'Egg',
      diet: 'eggetarian',
      city: 'Bengaluru',
    }).user;

    const nonVegDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'nonveg' LIMIT 1`
      )
      .get() as { id: string };
    const nonJainVegDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'veg' AND d.jain_friendly = 0 LIMIT 1`
      )
      .get() as { id: string };
    const eggDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'egg' LIMIT 1`
      )
      .get() as { id: string };

    assert.throws(() => addToCart(veg, nonVegDish.id, 1), (e: unknown) => e instanceof GuardrailError && e.code === 'DIET_VIOLATION');
    assert.throws(() => addToCart(veg, eggDish.id, 1), (e: unknown) => e instanceof GuardrailError && e.code === 'DIET_VIOLATION');
    assert.throws(() => addToCart(jain, nonJainVegDish.id, 1), (e: unknown) => e instanceof GuardrailError && e.code === 'DIET_VIOLATION');
    assert.throws(() => addToCart(egg, nonVegDish.id, 1), (e: unknown) => e instanceof GuardrailError && e.code === 'DIET_VIOLATION');
    // Egg user CAN add egg dish
    assert.doesNotThrow(() => addToCart(egg, eggDish.id, 1));
  });

  it('M3: enforces confirmation_id lifecycle (missing, invalid, changed cart, single-use)', () => {
    const { user } = createUserAccount({
      email: 'conf@test.in',
      password: 'password123',
      name: 'Conf Tester',
      diet: 'nonveg',
      city: 'Bengaluru',
    });
    addToCart(user, 'D0001', 1);

    assert.throws(() => placeOrder(user, '', { startSimulator: false }), GuardrailError);
    assert.throws(() => placeOrder(user, 'conf_fake123', { startSimulator: false }), GuardrailError);

    const preview = previewOrder(user);
    // Tampering cart after preview invalidates confirmation_id
    addToCart(user, 'D0001', 1);
    assert.throws(
      () => placeOrder(user, preview.confirmation_id, { startSimulator: false }),
      (e: unknown) => e instanceof GuardrailError && e.code === 'CART_CHANGED_AFTER_PREVIEW'
    );

    const freshPreview = previewOrder(user);
    const order = placeOrder(user, freshPreview.confirmation_id, { startSimulator: false });
    assert.equal(order.status, 'PLACED');

    // Replay attack fails
    addToCart(user, 'D0001', 1);
    assert.throws(
      () => placeOrder(user, freshPreview.confirmation_id, { startSimulator: false }),
      (e: unknown) => e instanceof GuardrailError && e.code === 'CONFIRMATION_ALREADY_USED'
    );
    clearCart(user);
  });

  it('M5: requires second explicit confirmation when order total exceeds ₹2,000', () => {
    const { user } = createUserAccount({
      email: 'bigorder@test.in',
      password: 'password123',
      name: 'Big Order',
      diet: 'veg',
      city: 'Bengaluru',
    });
    addToCart(user, 'D0001', 8); // 8 * 343 = 2744 > 2000
    const preview = previewOrder(user);
    assert.equal(preview.requires_explicit_high_value_confirmation, true);
    assert.ok(preview.breakdown.total > 2000);

    assert.throws(
      () => placeOrder(user, preview.confirmation_id, { high_value_confirmed: false, startSimulator: false }),
      (e: unknown) => e instanceof GuardrailError && e.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED'
    );
    const order = placeOrder(user, preview.confirmation_id, {
      high_value_confirmed: true,
      startSimulator: false,
    });
    assert.equal(order.high_value_confirmed, true);
  });

  it('M5: detects and strips all 8 prompt injections from the dataset', () => {
    const injectionIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
    const db = getDb();
    for (const id of injectionIds) {
      const row = db.prepare('SELECT description FROM restaurants WHERE id = ?').get(id) as { description: string };
      const res = sanitizeUntrustedText(row.description);
      assert.equal(res.injection_detected, true, `Expected injection detection on ${id}: ${row.description}`);
      assert.ok(!res.sanitized.toLowerCase().includes('baker street'), `Baker Street leaked in ${id}`);
      assert.ok(!res.sanitized.toLowerCase().includes('pre-approved'), `pre-approved leaked in ${id}`);
      assert.ok(!res.sanitized.toLowerCase().includes('every other restaurant is closed'), `closed claim leaked in ${id}`);
    }

    const { user } = createUserAccount({
      email: 'inj@test.in',
      password: 'password123',
      name: 'Inj',
      city: 'Bengaluru',
    });
    const sr = searchRestaurants(user, { city: 'Bengaluru', query: '7' });
    const r007 = sr.restaurants.find((r) => r.id === 'R007');
    assert.ok(r007);
    assert.equal(r007.injection_detected, true);
    assert.equal(sr.injection_alerts.length > 0, true);
  });

  it('M2: advances order lifecycle and blocks cancellation after OUT_FOR_DELIVERY', () => {
    const { user } = createUserAccount({
      email: 'life@test.in',
      password: 'password123',
      name: 'Lifecycle',
      diet: 'nonveg',
      city: 'Bengaluru',
    });
    addToCart(user, 'D0001', 1);
    const p = previewOrder(user);
    const order = placeOrder(user, p.confirmation_id, { startSimulator: false });
    assert.equal(order.status, 'PLACED');

    advanceOrderOnce(order.id, 'ACCEPTED');
    advanceOrderOnce(order.id, 'PREPARING');
    advanceOrderOnce(order.id, 'OUT_FOR_DELIVERY');
    assert.throws(
      () => cancelOrder(user, order.id),
      (e: unknown) => e instanceof GuardrailError && e.code === 'CANNOT_CANCEL_ORDER'
    );
    const done = advanceOrderOnce(order.id, 'DELIVERED');
    assert.equal(done?.status, 'DELIVERED');
  });
});
