import { useState, useEffect } from 'react';
import {
  Database, Cpu, FileText, MessageSquare, HardDrive,
  Zap, Server, RefreshCw, ExternalLink
} from 'lucide-react';
import { getStats } from '../api';

// Resolve API origin from configured base URL, fallback to window origin
const API_ORIGIN = (() => {
  try {
    const url = import.meta.env.VITE_API_URL;
    return url ? new URL(url).origin : window.location.origin;
  } catch {
    return window.location.origin;
  }
})();
const APP_ORIGIN = typeof window !== 'undefined' ? window.location.origin : '';
const IS_NIP = typeof window !== 'undefined' && window.location.hostname.includes('nip.io');

function StatCard({ icon, label, value, sub, color }) {
  return (
    <div className="bg-gray-800 border border-gray-700 rounded-xl p-4 flex items-start gap-3">
      <div className={`p-2 rounded-lg ${color} bg-opacity-20 flex-shrink-0`}>
        {icon}
      </div>
      <div>
        <div className="text-2xl font-bold text-white">{value}</div>
        <div className="text-gray-400 text-sm">{label}</div>
        {sub && <div className="text-gray-600 text-xs mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await getStats();
      setStats(data);
    } catch { /* will show error state */ }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-white">System Dashboard</h2>
          <p className="text-gray-500 text-sm mt-0.5">Live stats — SSC Chat Agent</p>
        </div>
        <button onClick={load}
          className="p-2 bg-gray-800 hover:bg-gray-700 rounded-lg border border-gray-700 text-gray-400 hover:text-white transition">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Public URLs (Cloudflare or nip.io depending on host) */}
      <div className="bg-gradient-to-r from-blue-950/60 to-purple-950/60 border border-blue-800/50 rounded-xl p-4 space-y-2">
        <div className="text-xs font-semibold text-blue-400 uppercase tracking-widest mb-3">
          {IS_NIP ? '🌐 Public nip.io URLs' : '🌐 Public URLs'}
        </div>
        {(
          IS_NIP
            ? [
                { label: 'API (Swagger Docs)', url: `${API_ORIGIN}/docs` },
                { label: 'API Base', url: `${API_ORIGIN}/api/v1` },
                { label: 'Frontend App', url: APP_ORIGIN },
              ]
            : [
                { label: 'API (Swagger Docs)', url: `${API_ORIGIN}/docs` },
                { label: 'API Base', url: `${API_ORIGIN}/api/v1` },
                { label: 'Frontend App', url: APP_ORIGIN },
              ]
        ).map(link => (
          <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-between group bg-gray-900/60 hover:bg-gray-900 rounded-lg px-3 py-2 transition">
            <span className="text-gray-400 text-sm group-hover:text-white">{link.label}</span>
            <div className="flex items-center gap-2">
              <span className="text-blue-400 text-xs font-mono truncate max-w-[280px]">{link.url}</span>
              <ExternalLink size={12} className="text-gray-600 group-hover:text-blue-400 flex-shrink-0" />
            </div>
          </a>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-gray-800 border border-gray-700 rounded-xl p-4 h-24 animate-pulse" />
          ))}
        </div>
      ) : stats ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={<FileText size={20} className="text-blue-400" />}
              label="Total Files" value={stats.total_files}
              sub={`${(stats.storage_used_mb).toFixed(1)} MB stored`}
              color="bg-blue-500" />
            <StatCard icon={<Database size={20} className="text-purple-400" />}
              label="Indexed Chunks" value={stats.total_chunks.toLocaleString()}
              sub="Vectorized text segments"
              color="bg-purple-500" />
            <StatCard icon={<MessageSquare size={20} className="text-green-400" />}
              label="Chat Sessions" value={stats.total_sessions}
              sub={`${stats.total_messages} messages total`}
              color="bg-green-500" />
            <StatCard icon={<HardDrive size={20} className="text-orange-400" />}
              label="Storage Used" value={`${stats.storage_used_mb.toFixed(1)} MB`}
              sub="Across all files"
              color="bg-orange-500" />
          </div>

          {/* Files by type */}
          {Object.keys(stats.files_by_type).length > 0 && (
            <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
              <div className="text-sm font-medium text-gray-400 mb-3">Files by Type</div>
              <div className="flex gap-2 flex-wrap">
                {Object.entries(stats.files_by_type).map(([type, count]) => (
                  <span key={type} className="flex items-center gap-1.5 bg-gray-700 rounded-full px-3 py-1 text-sm">
                    <span className="text-white font-medium">{count}</span>
                    <span className="text-gray-400">.{type}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Models */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-400 mb-3">
                <Cpu size={15} /> Embedding Model
              </div>
              <div className="bg-gray-900 rounded-lg px-3 py-2 font-mono text-sm text-green-400">
                {stats.embed_model}
              </div>
            </div>
            <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-400 mb-3">
                <Zap size={15} /> Default LLM
              </div>
              <div className="bg-gray-900 rounded-lg px-3 py-2 font-mono text-sm text-purple-400">
                {stats.default_llm}
              </div>
            </div>
          </div>

          {/* All available models */}
          <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-400 mb-3">
              <Server size={15} /> Available Ollama Models
            </div>
            <div className="flex flex-wrap gap-2">
              {stats.available_models.map(m => (
                <span key={m} className={`px-2 py-1 rounded-lg text-xs font-mono border
                  ${m === stats.default_llm
                    ? 'bg-purple-950/60 border-purple-700 text-purple-300'
                    : m === stats.embed_model
                    ? 'bg-green-950/60 border-green-700 text-green-300'
                    : 'bg-gray-700 border-gray-600 text-gray-300'}`}>
                  {m}
                  {m === stats.default_llm && <span className="ml-1 text-purple-500">★</span>}
                  {m === stats.embed_model && <span className="ml-1 text-green-500">⊕</span>}
                </span>
              ))}
            </div>
            <div className="text-xs text-gray-600 mt-2">★ default LLM · ⊕ embed model</div>
          </div>
        </>
      ) : (
        <div className="text-center text-gray-500 py-8">Could not load stats. Is the backend running?</div>
      )}
    </div>
  );
}
