import { CheckCircle2, Clock, Bike, ChefHat, XCircle, PackageCheck } from 'lucide-react';
import type { OrderStatus, OrderView } from '../types';

const STEPS: Array<{ key: OrderStatus; label: string; icon: typeof Clock }> = [
  { key: 'PLACED', label: 'Placed', icon: Clock },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Bike },
  { key: 'DELIVERED', label: 'Delivered', icon: PackageCheck },
];

export function OrderTracker({
  order,
  onCancel,
  compact = false,
}: {
  order: OrderView;
  onCancel?: (orderId: string) => void;
  compact?: boolean;
}) {
  const isCancelled = order.status === 'CANCELLED';
  const currentIdx = STEPS.findIndex((s) => s.key === order.status);
  const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);

  return (
    <div className={`bg-white border rounded-2xl ${compact ? 'p-3.5' : 'p-4'} ${isCancelled ? 'border-slate-200 opacity-85' : 'border-emerald-200/80 shadow-xs'}`}>
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-semibold text-slate-500">{order.id}</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                isCancelled
                  ? 'bg-slate-200 text-slate-600'
                  : order.status === 'DELIVERED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-orange-100 text-[#C84D00] animate-pulse-soft'
              }`}
            >
              {order.status.replace(/_/g, ' ')}
            </span>
          </div>
          <div className="text-sm font-bold text-slate-900 mt-0.5">{order.restaurant_name}</div>
          <div className="text-xs text-slate-500">
            ₹{order.total} · {order.items.reduce((s, i) => s + i.quantity, 0)} item(s) · ~{order.eta_minutes} mins
          </div>
        </div>
        {canCancel && onCancel && (
          <button
            type="button"
            onClick={() => onCancel(order.id)}
            className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer"
          >
            Cancel
          </button>
        )}
      </div>

      {isCancelled ? (
        <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
          <XCircle className="w-4 h-4 text-slate-400 shrink-0" />
          <span>{order.cancel_reason || 'Order was cancelled.'}</span>
        </div>
      ) : (
        <div className="grid grid-cols-5 gap-1">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            const done = idx <= currentIdx;
            const active = idx === currentIdx && order.status !== 'DELIVERED';
            return (
              <div key={step.key} className="flex flex-col items-center text-center">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center mb-1 transition ${
                    done
                      ? active
                        ? 'bg-[#E85D04] text-white ring-4 ring-orange-100'
                        : 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <span className={`text-[9px] font-semibold leading-tight ${done ? 'text-slate-800' : 'text-slate-400'}`}>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {!compact && order.timeline.length > 0 && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500">
          Latest: {order.timeline[order.timeline.length - 1].note}
        </div>
      )}
    </div>
  );
}
