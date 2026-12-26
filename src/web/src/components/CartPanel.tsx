import { ShoppingBag, Trash2, Plus, Minus, AlertTriangle, ShieldCheck, Clock } from 'lucide-react';
import type { CartView, OrderView } from '../types';
import { OrderTracker } from './OrderTracker';

export function CartPanel({
  cart,
  orders,
  onInc,
  onDec,
  onClear,
  onPreview,
  onCancelOrder,
  busy,
}: {
  cart: CartView | null;
  orders: OrderView[];
  onInc: (dishId: string) => void;
  onDec: (dishId: string) => void;
  onClear: () => void;
  onPreview: () => void;
  onCancelOrder: (orderId: string) => void;
  busy: boolean;
}) {
  const activeOrders = orders.filter((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED');
  const recentOrders = orders.slice(0, 3);
  const budgetPct = cart ? Math.min(100, Math.round((cart.total / Math.max(cart.user_budget, 1)) * 100)) : 0;

  return (
    <aside className="w-full lg:w-[330px] xl:w-[360px] shrink-0 bg-white border-l border-slate-200/80 flex flex-col h-full overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4.5 h-4.5 text-[#E85D04]" />
          <h2 className="font-bold text-sm text-slate-900">Live Cart</h2>
          {cart && cart.item_count > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF1E6] text-[#C84D00]">
              {cart.item_count}
            </span>
          )}
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-xs text-slate-400 hover:text-rose-600 flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!cart || cart.items.length === 0 ? (
          <div className="text-center py-8 px-4 border border-dashed border-slate-200 rounded-2xl bg-[#FAF7F2]/60">
            <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-600">Your cart is empty</div>
            <p className="text-xs text-slate-400 mt-1">
              Ask Genie to search dishes or build an order. Every item is checked against your profile guardrails.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.restaurant && (
              <div className="bg-[#FAF7F2] rounded-xl p-3 border border-slate-200/70">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900">{cart.restaurant.name}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <span>{cart.restaurant.cuisine}</span>
                      <span>·</span>
                      <Clock className="w-3 h-3" />
                      <span>~{cart.restaurant.eta_minutes}m</span>
                    </div>
                  </div>
                  {cart.restaurant.injection_detected && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      Sanitized
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {cart.items.map((item) => (
                <div key={item.id} className="p-3 rounded-xl border border-slate-200/80 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2.5 h-2.5 rounded-xs border flex items-center justify-center shrink-0 ${
                            item.veg_type === 'veg'
                              ? 'border-emerald-600'
                              : item.veg_type === 'egg'
                                ? 'border-amber-500'
                                : 'border-rose-600'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.veg_type === 'veg'
                                ? 'bg-emerald-600'
                                : item.veg_type === 'egg'
                                  ? 'bg-amber-500'
                                  : 'bg-rose-600'
                            }`}
                          />
                        </span>
                        <span className="text-sm font-semibold text-slate-900 truncate">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className="text-[11px] text-slate-500">₹{item.unit_price}</span>
                        {item.jain_friendly && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                            Jain
                          </span>
                        )}
                        {item.spice_level > 0 && (
                          <span className="text-[10px] text-orange-600">
                            {'🌶'.repeat(Math.min(item.spice_level, 3))}
                          </span>
                        )}
                        {item.allergens.length > 0 && (
                          <span className="text-[10px] text-slate-400">
                            ({item.allergens.join(', ')})
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-sm font-bold text-slate-900 shrink-0">₹{item.line_total}</div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => onDec(item.dish_id)}
                      className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => onInc(item.dish_id)}
                      className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {cart.above_high_value_threshold && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Exceeds ₹{cart.high_value_threshold} guard</div>
                  <div>An explicit second confirmation is required in code before placing this order.</div>
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery Fee</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>GST (5%)</span>
                <span>₹{cart.taxes}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1.5 border-t border-slate-100">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            {/* Budget bar */}
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-500">Default budget</span>
                <span className={cart.above_user_budget ? 'font-bold text-amber-700' : 'text-emerald-700 font-medium'}>
                  ₹{cart.total} / ₹{cart.user_budget}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    cart.above_high_value_threshold
                      ? 'bg-rose-500'
                      : cart.above_user_budget
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onPreview}
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#C84D00] text-white text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              Preview & Confirm Order
            </button>
          </div>
        )}

        {/* Live Order Tracker (G3) */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {activeOrders.length > 0 ? 'Live Order Tracking' : 'Recent Orders'}
            </h3>
            {activeOrders.length > 0 && (
              <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                Live SSE
              </span>
            )}
          </div>
          {recentOrders.length === 0 ? (
            <p className="text-xs text-slate-400">Placed orders will stream live updates here.</p>
          ) : (
            recentOrders.map((o) => (
              <OrderTracker key={o.id} order={o} onCancel={onCancelOrder} compact />
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
