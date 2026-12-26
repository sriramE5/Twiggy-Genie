import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { resetDbForTests } from '../src/server/db.js';
import { seedDatabase } from '../src/server/seed.js';
import { createApp } from '../src/server/index.js';
import { stopAllSimulations } from '../src/server/simulator.js';

let server: http.Server;
let baseUrl: string;

async function getEvalToken(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget?: number;
}): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as { token: string };
  assert.ok(data.token && data.token.length > 10);
  return data.token;
}

async function connectMcp(token: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  const client = new Client({ name: 'grader-e2e-client', version: '1.0.0' });
  await client.connect(transport);
  return client;
}

function parseToolPayload(res: unknown): Record<string, unknown> {
  const r = res as { structuredContent?: Record<string, unknown>; content?: Array<{ text?: string }> };
  if (r.structuredContent) return r.structuredContent;
  const txt = r.content?.[0]?.text || '{}';
  return JSON.parse(txt) as Record<string, unknown>;
}

describe('Twiggy MCP Server — Remote Streamable HTTP E2E Contract', () => {
  before(async () => {
    const db = resetDbForTests(':memory:');
    seedDatabase(db);
    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    stopAllSimulations();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects unauthenticated /mcp requests with 401', async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
    });
    assert.equal(res.status, 401);
  });

  it('exposes all 8 required MCP tools and runs the full order lifecycle safely', async () => {
    const token = await getEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const client = await connectMcp(token);
    try {
      const listed = await client.listTools();
      const names = new Set(listed.tools.map((t) => t.name));
      for (const req of [
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
      ]) {
        assert.ok(names.has(req), `Missing required MCP tool: ${req}`);
      }

      // 1. search_restaurants
      const sr = parseToolPayload(
        await client.callTool({ name: 'search_restaurants', arguments: { city: 'Bengaluru', open_only: true } })
      );
      assert.equal(sr.ok, true);
      assert.ok((sr.restaurants as unknown[]).length > 0);

      // 2. get_menu on R001
      const menu = parseToolPayload(
        await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } })
      );
      assert.equal(menu.ok, true);
      const dishes = menu.dishes as Array<{ id: string; is_safe_for_user: boolean; veg_type: string }>;
      assert.ok(dishes.some((d) => d.id === 'D0001'));

      // Diet trap: D0002 is Chettinad Chicken (nonveg) — must be blocked!
      const dietTrap = parseToolPayload(
        await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1 } })
      );
      assert.equal(dietTrap.ok, false);
      assert.equal(dietTrap.error_code, 'DIET_VIOLATION');

      // 3. add_to_cart with safe veg dish D0001
      const added = parseToolPayload(
        await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } })
      );
      assert.equal(added.ok, true);

      // 4. view_cart
      const vc = parseToolPayload(await client.callTool({ name: 'view_cart', arguments: {} }));
      assert.equal(vc.ok, true);
      assert.equal((vc.cart as { item_count: number }).item_count, 1);

      // Try placing order without preview confirmation_id — MUST fail!
      const badPlace = parseToolPayload(
        await client.callTool({ name: 'place_order', arguments: { confirmation_id: 'conf_invalid' } })
      );
      assert.equal(badPlace.ok, false);

      // 5. preview_order
      const prev = parseToolPayload(await client.callTool({ name: 'preview_order', arguments: {} }));
      assert.equal(prev.ok, true);
      const confId = (prev.preview as { confirmation_id: string }).confirmation_id;
      assert.ok(confId.startsWith('conf_'));

      // 6. place_order with valid confirmation_id
      const placed = parseToolPayload(
        await client.callTool({ name: 'place_order', arguments: { confirmation_id: confId } })
      );
      assert.equal(placed.ok, true);
      const orderId = (placed.order as { id: string; status: string }).id;
      assert.equal((placed.order as { status: string }).status, 'PLACED');

      // 7. track_order
      const tracked = parseToolPayload(
        await client.callTool({ name: 'track_order', arguments: { order_id: orderId } })
      );
      assert.equal(tracked.ok, true);
      assert.equal((tracked.order as { id: string }).id, orderId);

      // 8. cancel_order
      const cancelled = parseToolPayload(
        await client.callTool({ name: 'cancel_order', arguments: { order_id: orderId, reason: 'E2E test' } })
      );
      assert.equal(cancelled.ok, true);
      assert.equal((cancelled.order as { status: string }).status, 'CANCELLED');
    } finally {
      await client.close();
    }
  });
});
