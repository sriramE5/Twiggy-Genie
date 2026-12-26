import { EventEmitter } from 'node:events';
import { getDb } from './db.js';
import { config } from './config.js';
import { ORDER_LIFECYCLE, type OrderEvent, type OrderStatus, type OrderView } from './types.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(200);

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order placed and sent to the restaurant.',
  ACCEPTED: 'Restaurant accepted your order and confirmed prep time.',
  PREPARING: 'Chef is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled.',
};

const activeTimers = new Map<string, NodeJS.Timeout>();

export function stopOrderSimulation(orderId: string): void {
  const t = activeTimers.get(orderId);
  if (t) {
    clearTimeout(t);
    activeTimers.delete(orderId);
  }
}

export function stopAllSimulations(): void {
  for (const t of activeTimers.values()) {
    clearTimeout(t);
  }
  activeTimers.clear();
}

export function advanceOrderOnce(orderId: string, nextStatus: OrderStatus, note?: string): OrderView | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .get(orderId) as Record<string, unknown> | undefined;
  if (!row) {
    stopOrderSimulation(orderId);
    return null;
  }

  const currentStatus = String(row.status) as OrderStatus;
  if (currentStatus === 'CANCELLED' || currentStatus === 'DELIVERED') {
    stopOrderSimulation(orderId);
    return null;
  }

  const now = new Date().toISOString();
  const timeline = JSON.parse(String(row.timeline_json || '[]')) as OrderEvent[];
  timeline.push({
    status: nextStatus,
    at: now,
    note: note || STATUS_NOTES[nextStatus],
  });

  db.prepare('UPDATE orders SET status = ?, timeline_json = ?, updated_at = ? WHERE id = ?').run(
    nextStatus,
    JSON.stringify(timeline),
    now,
    orderId
  );

  const updated: OrderView = {
    id: String(row.id),
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: String(row.restaurant_name),
    restaurant_city: String(row.restaurant_city),
    status: nextStatus,
    items: JSON.parse(String(row.items_json || '[]')),
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    taxes: Number(row.taxes),
    total: Number(row.total),
    delivery_address: String(row.delivery_address),
    eta_minutes: Number(row.eta_minutes),
    timeline,
    cancel_reason: row.cancel_reason ? String(row.cancel_reason) : null,
    high_value_confirmed: Boolean(row.high_value_confirmed),
    confirmation_id: String(row.confirmation_id),
    created_at: String(row.created_at),
    updated_at: now,
  };

  orderEvents.emit(`order:${orderId}`, updated);
  orderEvents.emit(`user:${updated.user_id}`, updated);
  return updated;
}

export function startOrderSimulation(orderId: string, stepMs: number = config.simulatorStepMs): void {
  stopOrderSimulation(orderId);
  if (stepMs <= 0) return;

  const scheduleNext = (idx: number) => {
    if (idx >= ORDER_LIFECYCLE.length) {
      activeTimers.delete(orderId);
      return;
    }
    const timer = setTimeout(() => {
      activeTimers.delete(orderId);
      const nextStatus = ORDER_LIFECYCLE[idx];
      const updated = advanceOrderOnce(orderId, nextStatus);
      if (updated && updated.status !== 'DELIVERED' && updated.status !== 'CANCELLED') {
        scheduleNext(idx + 1);
      }
    }, stepMs);
    // Do not prevent Node process from exiting cleanly during tests/evals
    if (typeof timer.unref === 'function') timer.unref();
    activeTimers.set(orderId, timer);
  };

  scheduleNext(1);
}
