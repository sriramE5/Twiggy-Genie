import { Router } from 'express';
import { requireAuth, type AuthedRequest } from '../auth.js';
import {
  addGroupOrderItem,
  createGroupOrder,
  getGroupOrder,
  loadGroupOrderIntoHostCart,
  searchDishes,
} from '../commerce.js';
import { GuardrailError } from '../guardrails.js';
import { getCityCoords, getDefaultAddress } from '../geo.js';
import type { User } from '../types.js';

export const groupRoutes = Router();

groupRoutes.post('/group', requireAuth, (req: AuthedRequest, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title : `${req.user!.name}'s Group Order`;
    const restaurantId = typeof req.body?.restaurant_id === 'string' ? req.body.restaurant_id : undefined;
    const group = createGroupOrder(req.user!, title, restaurantId);
    res.status(201).json({ group });
  } catch (err) {
    if (err instanceof GuardrailError) {
      res.status(err.statusCode).json({ error: err.code, message: err.message });
      return;
    }
    res.status(500).json({ error: 'GROUP_ERROR', message: err instanceof Error ? err.message : 'Failed' });
  }
});

// Public read for friends with the shared link!
groupRoutes.get('/group/:code', (req, res) => {
  try {
    const group = getGroupOrder(String(req.params.code));
    const coords = getCityCoords(group.city);
    const guestUser: User = {
      id: 'guest',
      email: '',
      name: 'Guest',
      diet: 'nonveg',
      allergens: [],
      city: group.city,
      address: getDefaultAddress(group.city),
      lat: coords.lat,
      lng: coords.lng,
      default_budget: 1000,
      is_eval: false,
      created_at: new Date().toISOString(),
    };
    const dishes = searchDishes(guestUser, {
      city: group.city,
      safe_only: false,
      limit: 16,
    }).dishes;
    const filtered = group.restaurant_id
      ? dishes.filter((d) => d.restaurant_id === group.restaurant_id)
      : dishes;
    res.json({ group, available_dishes: filtered.length > 0 ? filtered : dishes });
  } catch (err) {
    if (err instanceof GuardrailError) {
      res.status(err.statusCode).json({ error: err.code, message: err.message });
      return;
    }
    res.status(404).json({ error: 'GROUP_NOT_FOUND', message: 'Group order not found.' });
  }
});

// Public add so friends can contribute via shared link
groupRoutes.post('/group/:code/items', (req, res) => {
  try {
    const { member_name, dish_id, quantity, notes } = (req.body || {}) as Record<string, unknown>;
    const group = addGroupOrderItem(
      String(req.params.code),
      typeof member_name === 'string' ? member_name : 'Friend',
      String(dish_id || ''),
      typeof quantity === 'number' ? quantity : 1,
      typeof notes === 'string' ? notes : undefined
    );
    res.json({ group });
  } catch (err) {
    if (err instanceof GuardrailError) {
      res.status(err.statusCode).json({ error: err.code, message: err.message });
      return;
    }
    res.status(400).json({ error: 'GROUP_ADD_ERROR', message: err instanceof Error ? err.message : 'Failed' });
  }
});

groupRoutes.post('/group/:code/load-cart', requireAuth, (req: AuthedRequest, res) => {
  try {
    const result = loadGroupOrderIntoHostCart(req.user!, String(req.params.code));
    res.json(result);
  } catch (err) {
    if (err instanceof GuardrailError) {
      res.status(err.statusCode).json({ error: err.code, message: err.message });
      return;
    }
    res.status(400).json({ error: 'GROUP_LOAD_ERROR', message: err instanceof Error ? err.message : 'Failed' });
  }
});
