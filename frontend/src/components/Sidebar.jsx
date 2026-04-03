import { Zap, Plus, Download, Search } from 'lucide-react';
import { useState } from 'react';
import { QUICK_ACTIONS } from '../lib/constants';

export function Sidebar({ onSend, isLoading, sessionActive, timer, queryCount, pdfName, pdfReady, onUploadClick, onRemovePdf, onNewChat, onExport, hasMessages }) {
  const [search, setSearch] = useState('');
  const filtered = search
    ? QUICK_ACTIONS.filter(a => a.label.toLowerCase().includes(search.toLowerCase()))
    : QUICK_ACTIONS;

  return (
    <aside className="w-[260px] bg-navy-900 flex flex-col shrink-0">
      {/* Logo */}
      <div className="p-4 border-b border-white/5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gold-500 flex items-center justify-center">
            <Zap size={14} className="text-navy-900" strokeWidth={2.5} />
          </div>
          <div>
            <div className="text-white font-extrabold text-sm">RakConnect</div>
            <div className="text-white/25 text-[8px] font-semibold uppercase tracking-[1.5px]">Contact Center AI</div>
          </div>
        </div>
      </div>

      {/* Session */}
      <div className="px-3 pt-3 pb-2">
        <div className="bg-white/5 rounded-lg p-2.5 border border-white/5">
          {sessionActive ? (
            <>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                <span className="text-green-500 text-[10px] font-semibold">Live Session</span>
                <span className="ml-auto text-white/35 text-[10px] font-mono">{timer}</span>
              </div>
              <p className="text-white/20 text-[9px] mt-1">{queryCount} queries</p>
            </>
          ) : (
            <p className="text-white/25 text-[10px] text-center">Upload PDF & start asking</p>
          )}
        </div>
      </div>

      {/* PDF Status */}
      <div className="px-3 pb-2">
        <p className="text-[9px] font-bold text-white/20 uppercase tracking-wide mb-1.5">Process Document</p>
        {pdfReady ? (
          <div className="bg-green-500/10 rounded-lg p-2.5 border border-green-500/15">
            <div className="flex items-center gap-1.5 mb-1">
              <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              <span className="text-green-500 text-[9px] font-bold uppercase tracking-wide">Active</span>
            </div>
            <p className="text-white/50 text-[10px] break-words leading-snug">📄 {pdfName}</p>
            <div className="flex gap-1.5 mt-2">
              <button onClick={onUploadClick} className="flex-1 py-1 bg-white/5 border border-white/8 rounded text-white/40 text-[9px] font-semibold hover:bg-white/10 transition-colors">Replace</button>
              <button onClick={onRemovePdf} className="px-2.5 py-1 bg-red-500/12 border border-red-500/15 rounded text-red-300 text-[9px] hover:bg-red-500/20 transition-colors">Remove</button>
            </div>
          </div>
        ) : (
          <button onClick={onUploadClick} className="w-full bg-white/3 rounded-lg p-4 border-2 border-dashed border-white/10 text-center hover:border-white/20 hover:bg-white/5 transition-all">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" className="mx-auto mb-1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            <p className="text-white/45 text-[11px] font-semibold">Upload Process Bible</p>
            <p className="text-white/20 text-[9px] mt-0.5">PDF · Max 30MB</p>
            <p className="text-gold-500 text-[9px] font-semibold mt-1.5">↑ Required for answers</p>
          </button>
        )}
      </div>

      {/* Quick Actions */}
      <div className="px-3">
        <p className="text-[9px] font-bold text-white/20 uppercase tracking-wide mb-1.5">Quick Actions</p>
        <div className="relative mb-1.5">
          <Search size={10} className="absolute left-2 top-1/2 -translate-y-1/2 text-white/20" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…"
            className="w-full py-1.5 pl-6 pr-2 bg-white/4 border border-white/6 rounded text-white text-[10px] outline-none placeholder:text-white/20" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3">
        {filtered.map(a => (
          <button key={a.label} onClick={() => onSend(a.q)} disabled={isLoading}
            className="flex items-center gap-2 w-full px-2 py-2 rounded-md text-white/45 text-[11px] font-medium text-left hover:bg-white/5 hover:text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed">
            <span className="text-sm w-5 text-center shrink-0">{a.icon}</span>
            <span>{a.label}</span>
          </button>
        ))}
      </div>

      {/* Bottom */}
      <div className="p-3 border-t border-white/5 flex gap-1.5">
        <button onClick={onNewChat} className="flex-1 py-1.5 rounded-md border border-white/8 bg-white/4 text-white/35 text-[9px] font-semibold hover:bg-white/8 transition-colors flex items-center justify-center gap-1">
          <Plus size={10} /> New Chat
        </button>
        {hasMessages && (
          <button onClick={onExport} className="flex-1 py-1.5 rounded-md border border-white/8 bg-white/4 text-white/35 text-[9px] font-semibold hover:bg-white/8 transition-colors flex items-center justify-center gap-1">
            <Download size={10} /> Export
          </button>
        )}
      </div>
    </aside>
  );
}
