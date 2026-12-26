import type { CartView, ChatMessage, ChatSession, OrderView, PreviewOrderResult, SuggestionsData, ToolCallTrace, User } from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => request<{ ok: boolean; llm_provider: string; high_value_threshold: number }>('/api/health'),
  demoLogin: () => request<{ token: string; user: User }>('/api/auth/demo', { method: 'POST' }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  signup: (payload: {
    email: string;
    password: string;
    name: string;
    diet: string;
    allergens: string[];
    city: string;
    address: string;
    default_budget: number;
  }) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getProfile: () => request<{ user: User }>('/api/profile'),
  updateProfile: (patch: Partial<User>) =>
    request<{ user: User }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  getCart: () => request<{ cart: CartView }>('/api/cart'),
  addCartItem: (dish_id: string, quantity = 1, mode: 'add' | 'set' = 'add') =>
    request<{ cart: CartView; warnings: string[] }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, mode }),
    }),
  removeCartItem: (dish_id: string, quantity?: number) =>
    request<{ cart: CartView }>(
      `/api/cart/items/${encodeURIComponent(dish_id)}${quantity ? `?quantity=${quantity}` : ''}`,
      { method: 'DELETE' }
    ),
  clearCart: () => request<{ cart: CartView }>('/api/cart', { method: 'DELETE' }),
  previewOrder: () => request<{ preview: PreviewOrderResult }>('/api/orders/preview', { method: 'POST' }),
  placeOrder: (confirmation_id: string, high_value_confirmed = false) =>
    request<{ order: OrderView }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, high_value_confirmed }),
    }),
  listOrders: () => request<{ orders: OrderView[] }>('/api/orders'),
  cancelOrder: (orderId: string, reason?: string) =>
    request<{ order: OrderView }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getSuggestions: () => request<SuggestionsData>('/api/suggestions'),
  listChatSessions: () => request<{ sessions: ChatSession[] }>('/api/chat/sessions'),
  getChatMessages: (sessionId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`),
  deleteChatSession: (sessionId: string) =>
    request<{ ok: boolean }>(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  createGroupOrder: (title: string) =>
    request<{ group: GroupOrderView }>('/api/group', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  getGroupOrder: (code: string) =>
    request<{ group: GroupOrderView; available_dishes: GroupDish[] }>(`/api/group/${encodeURIComponent(code)}`),
  addGroupItem: (code: string, payload: { member_name: string; dish_id: string; quantity: number; notes?: string }) =>
    request<{ group: GroupOrderView }>(`/api/group/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  loadGroupIntoCart: (code: string) =>
    request<{ group: GroupOrderView; cart: CartView; skipped_items: Array<{ member_name: string; dish_name: string; reason: string }> }>(
      `/api/group/${encodeURIComponent(code)}/load-cart`,
      { method: 'POST' }
    ),
};

export interface GroupDish {
  id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  veg_type: string;
}

export interface GroupOrderView {
  code: string;
  host_user_id: string;
  restaurant_id: string | null;
  city: string;
  title: string;
  status: string;
  items: Array<{
    id: string;
    member_name: string;
    dish_id: string;
    dish_name: string;
    restaurant_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    veg_type: string;
  }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  share_path: string;
}

export async function streamChatMessage(
  message: string,
  sessionId: string | null,
  handlers: {
    onSession: (sessionId: string) => void;
    onToolStart: (trace: { id: string; tool: string; args: Record<string, unknown> }) => void;
    onToolEnd: (trace: ToolCallTrace) => void;
    onDelta: (chunk: string) => void;
    onDone: (payload: {
      session_id: string;
      message_id: string;
      reply: string;
      tool_trace: ToolCallTrace[];
      preview: PreviewOrderResult | null;
      order: OrderView | null;
      cart: CartView;
      provider: string;
      latency_ms: number;
    }) => void;
    onError: (msg: string) => void;
  }
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, session_id: sessionId || undefined }),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ message: 'Chat request failed' }));
    handlers.onError(err.message || 'Chat request failed');
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      const lines = part.split('\n');
      let eventName = 'message';
      let dataLine = '';
      for (const l of lines) {
        if (l.startsWith('event:')) eventName = l.slice(6).trim();
        if (l.startsWith('data:')) dataLine += l.slice(5).trim();
      }
      if (!dataLine) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(dataLine);
      } catch {
        continue;
      }

      if (eventName === 'session' && typeof parsed.session_id === 'string') {
        handlers.onSession(parsed.session_id);
      } else if (eventName === 'tool_start') {
        handlers.onToolStart(parsed as unknown as { id: string; tool: string; args: Record<string, unknown> });
      } else if (eventName === 'tool_end') {
        handlers.onToolEnd(parsed as unknown as ToolCallTrace);
      } else if (eventName === 'delta' && typeof parsed.chunk === 'string') {
        handlers.onDelta(parsed.chunk);
      } else if (eventName === 'done') {
        handlers.onDone(parsed as Parameters<typeof handlers.onDone>[0]);
      } else if (eventName === 'error') {
        handlers.onError(String(parsed.message || 'Stream error'));
      }
    }
  }
}
