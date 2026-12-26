import { useState } from 'react';
import { X, Copy, Check, Terminal } from 'lucide-react';
import { api, getStoredToken } from '../api';
import type { User } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export function ProfileModal({
  user,
  onClose,
  onUpdated,
  initialTab = 'profile',
}: {
  user: User;
  onClose: () => void;
  onUpdated: (user: User) => void;
  initialTab?: 'profile' | 'mcp';
}) {
  const [tab, setTab] = useState<'profile' | 'mcp'>(initialTab);
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [diet, setDiet] = useState(user.diet);
  const [address, setAddress] = useState(user.address);
  const [budget, setBudget] = useState(user.default_budget);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const token = getStoredToken() || '<your-bearer-token>';
  const mcpUrl = `${window.location.origin}/mcp`;
  const configSnippet = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await api.updateProfile({
        name,
        city,
        diet,
        address,
        default_budget: Number(budget) || 500,
        allergens,
      });
      onUpdated(res.user);
      setSavedMsg('Profile saved! Guardrails updated immediately.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'profile' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              Diet & Profile
            </button>
            <button
              type="button"
              onClick={() => setTab('mcp')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                tab === 'mcp' ? 'bg-[#E85D04] text-white' : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Connect via MCP
            </button>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        {tab === 'profile' ? (
          <form onSubmit={handleSave} className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Dietary Preference</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as User['diet'])}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain (no onion/garlic/root veg)</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Veg</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Default Budget (₹)</label>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Locked Delivery Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Restaurant prompt injections can never override this address.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Hard-Blocked Allergens</label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => {
                  const active = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition ${
                        active
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {a.replace('_', ' ')}
                    </button>
                  );
                })}
              </div>
            </div>

            {savedMsg && (
              <div className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                {savedMsg}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#E85D04] hover:bg-[#C84D00] text-white cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Guardrails'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Use this Streamable HTTP MCP endpoint from <strong>Claude Desktop</strong>, <strong>Cursor</strong>, or <strong>MCP Inspector</strong>. Every request is authenticated as <strong>{user.name}</strong> ({user.diet}{user.allergens.length ? `, no ${user.allergens.join('/')}` : ''}).
            </p>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-700">MCP Endpoint</span>
                <button
                  type="button"
                  onClick={() => copyText('url', mcpUrl)}
                  className="text-xs font-semibold text-[#E85D04] flex items-center gap-1 cursor-pointer"
                >
                  {copied === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'url' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <code className="block bg-slate-100 px-3 py-2 rounded-xl text-xs font-mono text-slate-800 break-all">
                {mcpUrl}
              </code>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-700">Your Bearer Token</span>
                <button
                  type="button"
                  onClick={() => copyText('tok', token)}
                  className="text-xs font-semibold text-[#E85D04] flex items-center gap-1 cursor-pointer"
                >
                  {copied === 'tok' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'tok' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <code className="block bg-slate-100 px-3 py-2 rounded-xl text-xs font-mono text-slate-800 break-all">
                {token}
              </code>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-700">Claude / Cursor MCP JSON</span>
                <button
                  type="button"
                  onClick={() => copyText('json', configSnippet)}
                  className="text-xs font-semibold text-[#E85D04] flex items-center gap-1 cursor-pointer"
                >
                  {copied === 'json' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'json' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="bg-slate-900 text-emerald-300 p-3 rounded-xl text-[11px] font-mono overflow-x-auto">
                {configSnippet}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
