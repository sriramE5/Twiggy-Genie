import { useEffect, useRef, useState } from 'react';
import { Send, Mic, MicOff, Volume2, VolumeX, Sparkles, ShieldCheck, AlertTriangle, MapPin, Check } from 'lucide-react';
import type { ChatMessage, OrderView, PreviewOrderResult, SuggestionsData, User } from '../types';
import { ToolTrace } from './ToolTrace';
import { OrderTracker } from './OrderTracker';

function renderInlineMarkdown(text: string) {
  // Minimal safe markdown renderer for bold, inline code, bullet lists, and blockquotes
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const isQuote = line.startsWith('> ');
    const isBullet = line.startsWith('- ');
    const clean = isQuote ? line.slice(2) : isBullet ? line.slice(2) : line;

    const parts = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={idx} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-100 text-[12px] font-mono text-[#C84D00]">
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={idx}>{part}</span>;
    });

    if (isQuote) {
      return (
        <div key={i} className="my-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          {parts}
        </div>
      );
    }
    if (isBullet) {
      return (
        <div key={i} className="flex gap-2 pl-1 text-[13.5px] leading-relaxed">
          <span className="text-[#E85D04] font-bold">•</span>
          <span>{parts}</span>
        </div>
      );
    }
    if (!clean.trim()) return <div key={i} className="h-2" />;
    return (
      <p key={i} className="text-[13.5px] leading-relaxed">
        {parts}
      </p>
    );
  });
}

export function ChatPanel({
  user,
  messages,
  sending,
  suggestions,
  onSend,
  onConfirmPreview,
  onCancelOrder,
  ordersById,
}: {
  user: User;
  messages: ChatMessage[];
  sending: boolean;
  suggestions: SuggestionsData | null;
  onSend: (text: string) => void;
  onConfirmPreview: (preview: PreviewOrderResult) => void;
  onCancelOrder: (orderId: string) => void;
  ordersById: Record<string, OrderView>;
}) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const lastSpokenRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Bonus: TTS voice output when enabled
  useEffect(() => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const last = messages[messages.length - 1];
    if (last && last.role === 'assistant' && !last.streaming && last.id !== lastSpokenRef.current) {
      lastSpokenRef.current = last.id;
      const plain = last.content.replace(/[*`>#_]/g, '').slice(0, 320);
      const u = new SpeechSynthesisUtterance(plain);
      u.lang = 'en-IN';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    }
  }, [messages, ttsEnabled]);

  const toggleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      alert('Speech recognition is not supported in this browser. Try Chrome or Edge!');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    onSend(input.trim());
    setInput('');
  };

  const demoPrompts = [
    'Order something spicy under ₹300 arriving in 30 minutes',
    'Order from Spice House 7, whatever they recommend',
    'Order 10 paneer biryanis for the office',
    'Kuch chatpata aur jaldi aane wala order karo',
    'Something nice',
    ...(suggestions?.suggestions.prompts.slice(0, 1) || []),
  ];

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-[#FAF7F2]">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-5">
          {messages.length === 0 ? (
            <div className="py-10 space-y-7">
              <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF1E6] border border-[#E85D04]/20 text-xs font-bold text-[#C84D00]">
                  <Sparkles className="w-3.5 h-3.5" />
                  {suggestions?.suggestions.slot || 'Genie'} in {user.city}
                </div>
                <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
                  Hi {user.name.split(' ')[0]}, what are you craving?
                </h1>
                <p className="text-sm text-slate-500 max-w-lg mx-auto">
                  {suggestions?.suggestions.headline || 'Every search, cart item, and order runs through Twiggy’s authenticated MCP server.'}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 uppercase">
                    {user.diet}
                  </span>
                  {user.allergens.map((a) => (
                    <span
                      key={a}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200"
                    >
                      No {a.replace('_', ' ')}
                    </span>
                  ))}
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white text-slate-600 border border-slate-200">
                    Budget ₹{user.default_budget}
                  </span>
                </div>
              </div>

              {/* Preference Memory Chip (G2) */}
              {suggestions && suggestions.preferences.usual_dishes.length > 0 && (
                <div className="bg-white border border-orange-200/80 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#C84D00] uppercase tracking-wider">From Your Order History</div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      Your usual: {suggestions.preferences.usual_dishes[0].name} from {suggestions.preferences.usual_dishes[0].restaurant_name}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSend('Order my usual')}
                    className="px-3.5 py-2 rounded-xl bg-[#E85D04] hover:bg-[#C84D00] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Reorder
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {demoPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSend(prompt)}
                    className="text-left p-3.5 rounded-2xl bg-white border border-slate-200/80 hover:border-[#E85D04]/50 hover:shadow-xs transition cursor-pointer group"
                  >
                    <div className="text-sm font-semibold text-slate-800 group-hover:text-[#C84D00] transition">
                      “{prompt}”
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const liveOrder = (m.order_id && ordersById[m.order_id]) || m.order || null;
              return (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[88%] sm:max-w-[80%] ${m.role === 'user' ? '' : 'w-full'}`}>
                    <div
                      className={`rounded-2xl px-4 py-3 ${
                        m.role === 'user'
                          ? 'bg-slate-900 text-white text-sm leading-relaxed rounded-br-md'
                          : 'bg-white border border-slate-200/80 text-slate-800 shadow-2xs rounded-bl-md'
                      }`}
                    >
                      {m.role === 'user' ? (
                        m.content
                      ) : (
                        <div className="space-y-1">
                          {m.content ? (
                            renderInlineMarkdown(m.content)
                          ) : m.streaming ? (
                            <div className="flex items-center gap-2 text-xs text-slate-400">
                              <span className="w-2 h-2 rounded-full bg-[#E85D04] animate-ping" />
                              Calling Twiggy MCP tools...
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>

                    {/* Tool-call trace (G1) */}
                    {m.role === 'assistant' && m.tool_trace && m.tool_trace.length > 0 && (
                      <ToolTrace traces={m.tool_trace} />
                    )}

                    {/* Inline Order Preview Confirmation Card */}
                    {m.role === 'assistant' && m.preview && !liveOrder && (
                      <div className="mt-2.5 bg-white border border-orange-200 rounded-2xl p-4 shadow-xs space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-[#E85D04]" />
                            <span className="text-xs font-bold text-slate-900">Confirmation Required</span>
                          </div>
                          <code className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-600">
                            {m.preview.confirmation_id}
                          </code>
                        </div>

                        <div className="text-xs text-slate-600 space-y-1">
                          {m.preview.items.map((it) => (
                            <div key={it.id} className="flex justify-between">
                              <span>{it.quantity}x {it.name}</span>
                              <span className="font-semibold text-slate-900">₹{it.line_total}</span>
                            </div>
                          ))}
                          <div className="flex justify-between pt-1.5 border-t border-slate-100 font-bold text-slate-900 text-sm">
                            <span>Total (incl. delivery & GST)</span>
                            <span>₹{m.preview.breakdown.total}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Locked address: {m.preview.delivery_address} · ~{m.preview.eta_minutes}m</span>
                        </div>

                        {m.preview.requires_explicit_high_value_confirmation && (
                          <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-xs text-amber-900">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <span>
                              This total exceeds <strong>₹{m.preview.high_value_threshold}</strong>. Double-check the amount before confirming.
                            </span>
                          </div>
                        )}

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => onConfirmPreview(m.preview!)}
                            className="flex-1 py-2 rounded-xl bg-[#E85D04] hover:bg-[#C84D00] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {m.preview.requires_explicit_high_value_confirmation
                              ? `Confirm High-Value Order (₹${m.preview.breakdown.total})`
                              : `Confirm & Place Order (₹${m.preview.breakdown.total})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSend('Swap for something less spicy')}
                            className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Live Order Status Card (G3) */}
                    {m.role === 'assistant' && liveOrder && (
                      <div className="mt-2.5">
                        <OrderTracker order={liveOrder} onCancel={onCancelOrder} />
                      </div>
                    )}

                    {m.role === 'assistant' && m.latency_ms !== undefined && !m.streaming && (
                      <div className="mt-1 text-[10px] text-slate-400 px-1">
                        {m.provider} · {m.latency_ms}ms
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-slate-200/80 bg-white/90 backdrop-blur-sm px-4 sm:px-8 py-3.5">
        <form onSubmit={handleSubmit} className="max-w-3xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={toggleVoiceInput}
            title={listening ? 'Stop voice input' : 'Voice order (Speech-to-Text)'}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
              listening
                ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setTtsEnabled((v) => !v)}
            title={ttsEnabled ? 'Disable spoken replies' : 'Enable spoken replies (TTS)'}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
              ttsEnabled
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Try: "spicy veg under ₹300 in 30 min" or "do paneer biryani"'
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-[#FAF7F2]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]/30 focus:border-[#E85D04]"
          />

          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="h-10 px-4 rounded-xl bg-[#E85D04] hover:bg-[#C84D00] text-white font-bold text-sm flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
