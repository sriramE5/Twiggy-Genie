import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { config, getActiveLlmProvider } from './config.js';
import { getDb } from './db.js';
import { ensureSeeded } from './seed.js';
import { authenticateUser, createUserAccount } from './auth.js';
import { authRoutes } from './routes/authRoutes.js';
import { commerceRoutes } from './routes/commerceRoutes.js';
import { chatRoutes } from './routes/chatRoutes.js';
import { groupRoutes } from './routes/groupRoutes.js';
import { handleMcpMethodNotAllowed, handleMcpPost } from './mcp.js';

export function createApp() {
  const db = getDb();
  ensureSeeded(db);

  // Ensure a friendly demo user exists so visitors can click "Try Demo User" immediately
  const existingDemo = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@twiggy.in');
  if (!existingDemo) {
    createUserAccount({
      email: 'demo@twiggy.in',
      password: 'twiggy-demo-password',
      name: 'Priya Sharma',
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      address: '12th Main, Indiranagar, Bengaluru 560038',
      default_budget: 500,
    });
  }

  const app = express();
  app.use(
    cors({
      origin: true,
      credentials: true,
      exposedHeaders: ['Mcp-Session-Id'],
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'twiggy-genie',
      version: '1.0.0',
      llm_provider: getActiveLlmProvider(),
      mcp_endpoint: '/mcp',
      high_value_threshold: config.highValueThreshold,
    });
  });

  // One-click demo sign-in helper for the web UI
  app.post('/api/auth/demo', (_req, res) => {
    const auth = authenticateUser('demo@twiggy.in', 'twiggy-demo-password');
    if (!auth) {
      res.status(500).json({ error: 'DEMO_UNAVAILABLE', message: 'Demo user not initialized.' });
      return;
    }
    res.json(auth);
  });

  // Required API routes
  app.use('/api', authRoutes);
  app.use('/api', commerceRoutes);
  app.use('/api', chatRoutes);
  app.use('/api', groupRoutes);

  // Remote Streamable HTTP MCP Endpoint at /mcp (authenticated per user via Bearer token)
  app.post('/mcp', handleMcpPost);
  app.get('/mcp', handleMcpMethodNotAllowed);
  app.delete('/mcp', handleMcpMethodNotAllowed);

  // Serve built React frontend in production
  const webDist = path.resolve(process.cwd(), 'dist', 'web');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get(/^(?!\/api\/|\/mcp).*/, (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  return app;
}

const isMain =
  process.argv[1] &&
  (path.resolve(process.argv[1]).endsWith(path.join('server', 'index.ts')) ||
    path.resolve(process.argv[1]).endsWith(path.join('server', 'index.js')));

if (isMain) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`\n🍽️  Twiggy Genie server running at http://localhost:${config.port}`);
    console.log(`🔌 MCP Streamable HTTP endpoint: http://localhost:${config.port}/mcp`);
    console.log(`🔑 Eval token endpoint: POST http://localhost:${config.port}/api/eval/token`);
    console.log(`🤖 Active agent provider: ${getActiveLlmProvider()}\n`);
  });
}
