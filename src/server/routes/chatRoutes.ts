import { Router } from 'express';
import crypto from 'node:crypto';
import { requireAuth, type AuthedRequest } from '../auth.js';
import { getDb } from '../db.js';
import { runGenieAgent, type ChatTurnMessage } from '../agent.js';

export const chatRoutes = Router();

chatRoutes.get('/chat/sessions', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, created_at, updated_at
       FROM chat_sessions WHERE user_id = ?
       ORDER BY updated_at DESC LIMIT 20`
    )
    .all(req.user!.id);
  res.json({ sessions: rows.map((r) => ({ ...(r as Record<string, unknown>) })) });
});

chatRoutes.get('/chat/sessions/:id/messages', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, role, content, tool_trace_json, preview_json, order_id, created_at
       FROM chat_messages
       WHERE session_id = ? AND user_id = ?
       ORDER BY created_at ASC`
    )
    .all(String(req.params.id), req.user!.id) as unknown as Array<Record<string, unknown>>;

  res.json({
    messages: rows.map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      tool_trace: r.tool_trace_json ? JSON.parse(String(r.tool_trace_json)) : [],
      preview: r.preview_json ? JSON.parse(String(r.preview_json)) : null,
      order_id: r.order_id || null,
      created_at: r.created_at,
    })),
  });
});

chatRoutes.delete('/chat/sessions/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  db.prepare('DELETE FROM chat_sessions WHERE id = ? AND user_id = ?').run(
    String(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

/**
 * G1: Streaming SSE Genie chat endpoint.
 * Events emitted: session, status, tool_start, tool_end, delta, done, error.
 */
chatRoutes.post('/chat', requireAuth, async (req: AuthedRequest, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const requestedSessionId = typeof req.body?.session_id === 'string' ? req.body.session_id.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'EMPTY_MESSAGE', message: 'message is required.' });
    return;
  }

  const db = getDb();
  const user = req.user!;
  const now = new Date().toISOString();

  let sessionId = requestedSessionId;
  if (sessionId) {
    const exists = db
      .prepare('SELECT id FROM chat_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, user.id);
    if (!exists) sessionId = '';
  }
  if (!sessionId) {
    sessionId = `chat_${crypto.randomBytes(6).toString('hex')}`;
    const title = message.slice(0, 48);
    db.prepare(
      'INSERT INTO chat_sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(sessionId, user.id, title, now, now);
  }

  // Load prior history for multi-turn edits ("make it two", "swap paneer", "yes")
  const historyRows = db
    .prepare(
      `SELECT role, content, preview_json, order_id
       FROM chat_messages WHERE session_id = ? AND user_id = ?
       ORDER BY created_at ASC LIMIT 24`
    )
    .all(sessionId, user.id) as unknown as ChatTurnMessage[];

  // Save user message
  db.prepare(
    `INSERT INTO chat_messages (id, session_id, user_id, role, content, created_at)
     VALUES (?, ?, ?, 'user', ?, ?)`
  ).run(`msg_${crypto.randomBytes(6).toString('hex')}`, sessionId, user.id, message, now);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('session', { session_id: sessionId });

  try {
    const result = await runGenieAgent(user, message, historyRows, {
      onStatus: (text) => sendEvent('status', { text }),
      onToolStart: (trace) => sendEvent('tool_start', trace),
      onToolEnd: (trace) => sendEvent('tool_end', trace),
      onDelta: (chunk) => sendEvent('delta', { chunk }),
    });

    const assistantMsgId = `msg_${crypto.randomBytes(6).toString('hex')}`;
    const finishAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO chat_messages (id, session_id, user_id, role, content, tool_trace_json, preview_json, order_id, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?)`
    ).run(
      assistantMsgId,
      sessionId,
      user.id,
      result.reply,
      JSON.stringify(result.tool_trace),
      result.preview ? JSON.stringify(result.preview) : null,
      result.order?.id ?? null,
      finishAt
    );
    db.prepare('UPDATE chat_sessions SET updated_at = ? WHERE id = ?').run(finishAt, sessionId);

    sendEvent('done', {
      session_id: sessionId,
      message_id: assistantMsgId,
      reply: result.reply,
      tool_trace: result.tool_trace,
      preview: result.preview,
      order: result.order,
      cart: result.cart,
      provider: result.provider,
      model: result.model,
      latency_ms: result.latency_ms,
      estimated_cost_usd: result.estimated_cost_usd,
    });
  } catch (err) {
    sendEvent('error', {
      message: err instanceof Error ? err.message : 'Agent execution failed',
    });
  } finally {
    res.end();
  }
});
