import { useEffect, useState } from 'react';
import { X, Users, Copy, Check, Plus, ShoppingBag } from 'lucide-react';
import { api, type GroupDish, type GroupOrderView } from '../api';
import type { CartView } from '../types';

export function GroupOrderModal({
  onClose,
  onLoadedToCart,
  joinCode,
  isHost = true,
}: {
  onClose: () => void;
  onLoadedToCart?: (cart: CartView, skipped: Array<{ member_name: string; dish_name: string; reason: string }>) => void;
  joinCode?: string | null;
  isHost?: boolean;
}) {
  const [title, setTitle] = useState('Team Lunch Order');
  const [group, setGroup] = useState<GroupOrderView | null>(null);
  const [dishes, setDishes] = useState<GroupDish[]>([]);
  const [memberName, setMemberName] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadGroup = async (code: string) => {
    try {
      const res = await api.getGroupOrder(code);
      setGroup(res.group);
      setDishes(res.available_dishes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group not found');
    }
  };

  useEffect(() => {
    if (joinCode) loadGroup(joinCode);
  }, [joinCode]);

  const handleCreate = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.createGroupOrder(title);
      await loadGroup(res.group.code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group');
    } finally {
      setBusy(false);
    }
  };

  const handleAddDish = async (dishId: string) => {
    if (!group) return;
    setError('');
    try {
      const res = await api.addGroupItem(group.code, {
        member_name: memberName.trim() || 'Friend',
        dish_id: dishId,
        quantity: 1,
      });
      setGroup(res.group);
      const refreshed = await api.getGroupOrder(group.code);
      setDishes(refreshed.available_dishes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add dish');
    }
  };

  const handleLoadIntoCart = async () => {
    if (!group) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.loadGroupIntoCart(group.code);
      onLoadedToCart?.(res.cart, res.skipped_items);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load cart');
    } finally {
      setBusy(false);
    }
  };

  const shareUrl = group ? `${window.location.origin}/?group=${group.code}` : '';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4.5 h-4.5 text-[#E85D04]" />
            <h2 className="font-bold text-sm text-slate-900">
              {group ? group.title : 'Start a Group Order'}
            </h2>
            {group && (
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-orange-50 text-[#C84D00]">
                {group.code}
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {!group ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                Create a shareable link so friends can add their dishes without signing in. When ready, load the group into your cart (your diet/allergen guardrails still run!).
              </p>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Friday Team Lunch"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleCreate}
                className="w-full py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#C84D00] text-white text-sm font-bold cursor-pointer"
              >
                {busy ? 'Creating...' : 'Create Group Link'}
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 bg-[#FAF7F2] border border-slate-200 rounded-xl p-2.5">
                <code className="flex-1 text-xs font-mono text-slate-700 truncate">{shareUrl}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(shareUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Share Link'}
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Your name</label>
                <input
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="e.g. Rohan"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              {group.items.length > 0 && (
                <div className="border border-slate-200 rounded-xl p-3 space-y-1.5 bg-emerald-50/40">
                  <div className="text-xs font-bold text-slate-700">
                    Added so far ({group.items.length} item(s) · ₹{group.total})
                  </div>
                  {group.items.map((item) => (
                    <div key={item.id} className="flex justify-between text-xs text-slate-700">
                      <span>
                        <strong>{item.member_name}</strong>: {item.quantity}x {item.dish_name}
                      </span>
                      <span className="font-semibold">₹{item.line_total}</span>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">Pick dishes to add</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {dishes.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleAddDish(d.id)}
                      className="text-left p-2.5 rounded-xl border border-slate-200 hover:border-[#E85D04] hover:bg-[#FFF1E6]/40 transition cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{d.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{d.restaurant_name} · ₹{d.price}</div>
                      </div>
                      <Plus className="w-4 h-4 text-[#E85D04] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              {isHost && group.items.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleLoadIntoCart}
                  className="w-full py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#C84D00] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Load Group into My Cart
                </button>
              )}
            </>
          )}

          {error && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
