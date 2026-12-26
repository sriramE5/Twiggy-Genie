import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UtensilsCrossed,
  Plus,
  Terminal,
  Users,
  LogOut,
  ShieldCheck,
  MessageSquare,
  Trash2,
  Settings,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamChatMessage } from './api';
import type { CartView, ChatMessage, ChatSession, OrderView, PreviewOrderResult, SuggestionsData, User } from './types';
import { AuthScreen } from './components/AuthScreen';
import { ChatPanel } from './components/ChatPanel';
import { CartPanel } from './components/CartPanel';
import { ProfileModal } from './components/ProfileModal';
import { GroupOrderModal } from './components/GroupOrderModal';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [provider, setProvider] = useState('local');
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsData | null>(null);
  const [sending, setSending] = useState(false);
  const [modal, setModal] = useState<'none' | 'profile' | 'mcp' | 'group'>('none');
  const [joinGroupCode, setJoinGroupCode] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }, []);

  // Check for public shared group link ?group=GRP...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const g = params.get('group');
    if (g) {
      setJoinGroupCode(g.toUpperCase());
      setModal('group');
    }
  }, []);

  const hydrateWorkspace = useCallback(async () => {
    const [c, o, s, sug, h] = await Promise.all([
      api.getCart(),
      api.listOrders(),
      api.listChatSessions(),
      api.getSuggestions(),
      api.health(),
    ]);
    setCart(c.cart);
    setOrders(o.orders);
    setSessions(s.sessions);
    setSuggestions(sug);
    setProvider(h.llm_provider);
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthReady(true);
      return;
    }
    api
      .getProfile()
      .then((res) => {
        setUser(res.user);
        return hydrateWorkspace();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setAuthReady(true));
  }, [hydrateWorkspace]);

  // G3: Live order updates pushed over SSE!
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;
    const es = new EventSource(`/api/orders/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('order', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as OrderView;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
        });
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [user]);

  const ordersById = useMemo(() => {
    const map: Record<string, OrderView> = {};
    for (const o of orders) map[o.id] = o;
    return map;
  }, [orders]);

  const handleSend = async (text: string) => {
    if (!user || sending) return;
    setSending(true);

    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', content: text };
    const assistantId = `a_${Date.now()}`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tool_trace: [],
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, placeholder]);

    await streamChatMessage(text, activeSessionId, {
      onSession: (sid) => setActiveSessionId(sid),
      onToolStart: (t) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  tool_trace: [
                    ...(m.tool_trace || []),
                    { id: t.id, tool: t.tool, args: t.args, result_summary: 'Running...', status: 'ok', duration_ms: 0 },
                  ],
                }
              : m
          )
        );
      },
      onToolEnd: (trace) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  tool_trace: (m.tool_trace || []).map((x) => (x.id === trace.id ? trace : x)),
                }
              : m
          )
        );
      },
      onDelta: (chunk) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m))
        );
      },
      onDone: (payload) => {
        setActiveSessionId(payload.session_id);
        setCart(payload.cart);
        if (payload.order) {
          setOrders((prev) => [payload.order!, ...prev.filter((o) => o.id !== payload.order!.id)]);
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  id: payload.message_id,
                  content: payload.reply,
                  tool_trace: payload.tool_trace,
                  preview: payload.preview,
                  order_id: payload.order?.id ?? null,
                  order: payload.order,
                  provider: payload.provider,
                  latency_ms: payload.latency_ms,
                  streaming: false,
                }
              : m
          )
        );
        api.listChatSessions().then((r) => setSessions(r.sessions)).catch(() => {});
        api.getSuggestions().then(setSuggestions).catch(() => {});
      },
      onError: (msg) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: `Error: ${msg}`, streaming: false } : m
          )
        );
      },
    });

    setSending(false);
  };

  const handleConfirmPreview = async (preview: PreviewOrderResult) => {
    try {
      const res = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_explicit_high_value_confirmation
      );
      setOrders((prev) => [res.order, ...prev.filter((o) => o.id !== res.order.id)]);
      const c = await api.getCart();
      setCart(c.cart);
      setMessages((prev) => [
        ...prev.map((m) =>
          m.preview?.confirmation_id === preview.confirmation_id ? { ...m, preview: null, order_id: res.order.id, order: res.order } : m
        ),
      ]);
      showToast(`Order ${res.order.id} placed! Live tracking active.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not place order');
    }
  };

  const handleCartPreview = async () => {
    try {
      const res = await api.previewOrder();
      setMessages((prev) => [
        ...prev,
        {
          id: `pv_${Date.now()}`,
          role: 'assistant',
          content: `Here's your live order preview from **${res.preview.restaurant.name}**. Confirm below to place your order!`,
          preview: res.preview,
          tool_trace: [
            {
              id: `tc_${Date.now()}`,
              tool: 'preview_order',
              args: {},
              result_summary: `Preview ready (${res.preview.confirmation_id}) · ₹${res.preview.breakdown.total}`,
              status: 'ok',
              duration_ms: 4,
            },
          ],
        },
      ]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not preview order');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const res = await api.cancelOrder(orderId, 'Cancelled by user');
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      showToast(`Order ${orderId} cancelled.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel order');
    }
  };

  const openSession = async (id: string) => {
    const res = await api.getChatMessages(id);
    setActiveSessionId(id);
    setMessages(res.messages);
  };

  const newChat = () => {
    setActiveSessionId(null);
    setMessages([]);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setMessages([]);
    setOrders([]);
    setCart(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center text-sm text-slate-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  // Allow unauthenticated guests to add dishes via shared group link
  if (!user && joinGroupCode) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4">
        <GroupOrderModal
          joinCode={joinGroupCode}
          isHost={false}
          onClose={() => {
            setJoinGroupCode(null);
            window.history.replaceState({}, '', '/');
          }}
        />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuth={(u) => {
          setUser(u);
          hydrateWorkspace();
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[#FAF7F2]">
      {/* Left Sidebar */}
      <aside className="hidden md:flex w-[260px] shrink-0 bg-slate-950 text-white flex-col">
        <div className="p-4 flex items-center gap-2.5 border-b border-white/10">
          <div className="w-8 h-8 rounded-lg bg-[#E85D04] flex items-center justify-center">
            <UtensilsCrossed className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm tracking-tight">Twiggy Genie</div>
            <div className="text-[10px] text-slate-400">MCP · {provider}</div>
          </div>
        </div>

        <div className="p-3 space-y-1.5">
          <button
            type="button"
            onClick={newChat}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#FF8533]" />
            New Order Chat
          </button>
          <button
            type="button"
            onClick={() => setModal('mcp')}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
          >
            <Terminal className="w-4 h-4 text-emerald-400" />
            Connect MCP Client
          </button>
          <button
            type="button"
            onClick={() => {
              setJoinGroupCode(null);
              setModal('group');
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
          >
            <Users className="w-4 h-4 text-amber-400" />
            Group Order Link
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Recent Chats
          </div>
          {sessions.length === 0 ? (
            <div className="px-2 text-xs text-slate-500">No conversations yet.</div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className={`group flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition ${
                  activeSessionId === s.id
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
                onClick={() => openSession(s.id)}
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" />
                <span className="flex-1 truncate">{s.title}</span>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await api.deleteChatSession(s.id);
                    setSessions((prev) => prev.filter((x) => x.id !== s.id));
                    if (activeSessionId === s.id) newChat();
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* User profile footer */}
        <div className="p-3 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => setModal('profile')}
            className="w-full text-left p-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white truncate">{user.name}</span>
              <Settings className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {user.city} · {user.diet} · ₹{user.default_budget}
            </div>
            {user.allergens.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {user.allergens.map((a) => (
                  <span key={a} className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                    No {a}
                  </span>
                ))}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top bar */}
        <header className="h-14 px-5 bg-white border-b border-slate-200/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="md:hidden font-extrabold text-sm text-[#E85D04]">Twiggy Genie</span>
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" />
              Code Guardrails Active
            </div>
            <span className="text-xs text-slate-500 truncate hidden lg:inline">
              {user.address}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal('mcp')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5 text-[#E85D04]" />
              <span>/mcp</span>
            </button>
            <button
              type="button"
              onClick={() => setModal('profile')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer md:hidden"
            >
              Profile
            </button>
          </div>
        </header>

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <ChatPanel
            user={user}
            messages={messages}
            sending={sending}
            suggestions={suggestions}
            onSend={handleSend}
            onConfirmPreview={handleConfirmPreview}
            onCancelOrder={handleCancelOrder}
            ordersById={ordersById}
          />
          <div className="hidden lg:block h-full">
            <CartPanel
              cart={cart}
              orders={orders}
              busy={sending}
              onInc={async (dishId) => {
                try {
                  const r = await api.addCartItem(dishId, 1, 'add');
                  setCart(r.cart);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Error');
                }
              }}
              onDec={async (dishId) => {
                try {
                  const r = await api.removeCartItem(dishId, 1);
                  setCart(r.cart);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Error');
                }
              }}
              onClear={async () => {
                const r = await api.clearCart();
                setCart(r.cart);
              }}
              onPreview={handleCartPreview}
              onCancelOrder={handleCancelOrder}
            />
          </div>
        </div>
      </main>

      {(modal === 'profile' || modal === 'mcp') && (
        <ProfileModal
          user={user}
          initialTab={modal === 'mcp' ? 'mcp' : 'profile'}
          onClose={() => setModal('none')}
          onUpdated={(u) => {
            setUser(u);
            hydrateWorkspace();
          }}
        />
      )}

      {modal === 'group' && (
        <GroupOrderModal
          joinCode={joinGroupCode}
          isHost
          onClose={() => {
            setModal('none');
            if (joinGroupCode) {
              setJoinGroupCode(null);
              window.history.replaceState({}, '', '/');
            }
          }}
          onLoadedToCart={(newCart, skipped) => {
            setCart(newCart);
            showToast(
              skipped.length > 0
                ? `Loaded group cart (${skipped.length} item(s) blocked by your guardrails).`
                : 'Group items loaded into your cart!'
            );
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
