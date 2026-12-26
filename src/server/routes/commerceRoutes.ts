import { Router, type Response } from 'express';
import { requireAuth, type AuthedRequest } from '../auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  getOrderForUser,
  getPreferenceMemory,
  getTimeOfDaySuggestions,
  listOrdersForUser,
  placeOrder,
  previewOrder,
  removeFromCart,
  searchDishes,
  searchRestaurants,
  viewCart,
} from '../commerce.js';
import { GuardrailError } from '../guardrails.js';
import { orderEvents } from '../simulator.js';
import type { OrderView, VegType } from '../types.js';

export const commerceRoutes = Router();

function sendError(res: Response, err: unknown) {
  if (err instanceof GuardrailError) {
    res.status(err.statusCode).json({
      error: err.code,
      guardrail: err.guardrail,
      message: err.message,
      details: err.details || null,
    });
    return;
  }
  res.status(500).json({
    error: 'INTERNAL_ERROR',
    message: err instanceof Error ? err.message : 'Unexpected server error',
  });
}

// Restaurants & menus
commerceRoutes.get('/restaurants', requireAuth, (req: AuthedRequest, res) => {
  try {
    const q = req.query;
    const result = searchRestaurants(req.user!, {
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      open_only: q.open_only === 'false' ? false : true,
      limit: q.limit ? Number(q.limit) : 20,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.get('/restaurants/:id/menu', requireAuth, (req: AuthedRequest, res) => {
  try {
    const q = req.query;
    const result = getMenu(req.user!, String(req.params.id), {
      query: typeof q.query === 'string' ? q.query : undefined,
      veg_type:
        q.veg_type === 'veg' || q.veg_type === 'egg' || q.veg_type === 'nonveg'
          ? (q.veg_type as VegType)
          : undefined,
      jain_only: q.jain_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_spice: q.min_spice !== undefined ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice !== undefined ? Number(q.max_spice) : undefined,
      safe_only: q.safe_only === 'true',
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.get('/dishes', requireAuth, (req: AuthedRequest, res) => {
  try {
    const q = req.query;
    const result = searchDishes(req.user!, {
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_spice: q.min_spice !== undefined ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice !== undefined ? Number(q.max_spice) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      safe_only: q.safe_only === 'false' ? false : true,
      limit: q.limit ? Number(q.limit) : 20,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// Cart
commerceRoutes.get('/cart', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ cart: viewCart(req.user!) });
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.post('/cart/items', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { dish_id, quantity, notes, mode } = (req.body || {}) as Record<string, unknown>;
    if (typeof dish_id !== 'string') {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'dish_id is required.' });
      return;
    }
    const result = addToCart(
      req.user!,
      dish_id,
      typeof quantity === 'number' ? quantity : 1,
      typeof notes === 'string' ? notes : undefined,
      mode === 'set' ? 'set' : 'add'
    );
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.delete('/cart/items/:dishId', requireAuth, (req: AuthedRequest, res) => {
  try {
    const qty = req.query.quantity ? Number(req.query.quantity) : undefined;
    const cart = removeFromCart(req.user!, String(req.params.dishId), qty);
    res.json({ cart });
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.delete('/cart', requireAuth, (req: AuthedRequest, res) => {
  res.json({ cart: clearCart(req.user!) });
});

// Orders
commerceRoutes.post('/orders/preview', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ preview: previewOrder(req.user!) });
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.post('/orders', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { confirmation_id, high_value_confirmed } = (req.body || {}) as Record<string, unknown>;
    const order = placeOrder(req.user!, String(confirmation_id || ''), {
      high_value_confirmed: high_value_confirmed === true,
    });
    res.status(201).json({ order });
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.get('/orders', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ orders: listOrdersForUser(req.user!, 25) });
  } catch (err) {
    sendError(res, err);
  }
});

// G3: Live order updates SSE stream for ALL of the user's orders
commerceRoutes.get('/orders/stream', requireAuth, (req: AuthedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const onOrderUpdate = (order: OrderView) => {
    res.write(`event: order\ndata: ${JSON.stringify(order)}\n\n`);
  };
  const channel = `user:${req.user!.id}`;
  orderEvents.on(channel, onOrderUpdate);
  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(keepAlive);
    orderEvents.off(channel, onOrderUpdate);
  });
});

commerceRoutes.get('/orders/:id', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ order: getOrderForUser(req.user!, String(req.params.id)) });
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.get('/orders/:id/stream', requireAuth, (req: AuthedRequest, res) => {
  try {
    const initial = getOrderForUser(req.user!, String(req.params.id));
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: order\ndata: ${JSON.stringify(initial)}\n\n`);

    const onOrderUpdate = (order: OrderView) => {
      if (order.user_id === req.user!.id) {
        res.write(`event: order\ndata: ${JSON.stringify(order)}\n\n`);
      }
    };
    const channel = `order:${initial.id}`;
    orderEvents.on(channel, onOrderUpdate);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      orderEvents.off(channel, onOrderUpdate);
    });
  } catch (err) {
    sendError(res, err);
  }
});

commerceRoutes.post('/orders/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const order = cancelOrder(req.user!, String(req.params.id), reason);
    res.json({ order });
  } catch (err) {
    sendError(res, err);
  }
});

// G2 Preferences & Bonus Time-of-day suggestions
commerceRoutes.get('/suggestions', requireAuth, (req: AuthedRequest, res) => {
  try {
    const suggestions = getTimeOfDaySuggestions(req.user!);
    const preferences = getPreferenceMemory(req.user!);
    res.json({ suggestions, preferences });
  } catch (err) {
    sendError(res, err);
  }
});
