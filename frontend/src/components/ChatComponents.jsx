import { Zap, User, Clock, Copy, Check, ThumbsUp, ThumbsDown, FileText } from 'lucide-react';
import { useState } from 'react';

// ─── Markdown-lite Renderer ──────────────────
export function Md({ text }) {
  return (
    <div className="flex flex-col gap-0.5">
      {text.split('\n').map((line, i) => {
        const b = line.replace(/\*\*(.+?)\*\*/g, '<b class="text-navy-900 font-semibold">$1</b>');

        if (/^\d+[\.\)]\s/.test(line)) {
          const n = line.match(/^\d+/)[0];
          return (
            <div key={i} className="flex gap-2.5 p-2 bg-gradient-to-r from-slate-50 to-gray-50 rounded-lg border-l-[3px] border-gold-500 my-0.5">
              <span className="font-extrabold text-navy-900 text-[11px] w-5 h-5 rounded-full bg-gold-50 border border-gold-300 flex items-center justify-center shrink-0">{n}</span>
              <span className="text-[13px] text-gray-700 leading-relaxed" dangerouslySetInnerHTML={{ __html: b.replace(/^\d+[\.\)]\s*/, '') }} />
            </div>
          );
        }
        if (line.startsWith('⚠️') || line.toLowerCase().startsWith('important:') || line.toLowerCase().startsWith('note:'))
          return <div key={i} className="p-2 bg-amber-50 rounded-md border border-amber-200 my-1 text-[13px] text-amber-800 leading-relaxed" dangerouslySetInnerHTML={{ __html: b }} />;
        if (line.startsWith('- ') || line.startsWith('• '))
          return <div key={i} className="flex gap-2 pl-3 text-[13px] text-gray-700 leading-relaxed"><span className="text-gold-500 font-bold">•</span><span dangerouslySetInnerHTML={{ __html: b.replace(/^[-•]\s/, '') }} /></div>;
        if (line.startsWith('**SLA:'))
          return <div key={i} className="p-2 bg-navy-50 rounded-md mt-1.5 text-[12px] text-navy-800 font-medium leading-snug" dangerouslySetInnerHTML={{ __html: b }} />;
        if (!line.trim()) return <div key={i} className="h-1" />;
        return <p key={i} className="text-[13px] text-gray-600 leading-relaxed" dangerouslySetInnerHTML={{ __html: b }} />;
      })}
    </div>
  );
}

// ─── Message Bubble ──────────────────────────
const ft = d => new Date(d).toLocaleTimeString('en-AE', { hour: '2-digit', minute: '2-digit' });

export function MessageBubble({ msg, pdfReady }) {
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState(null); // 'up' | 'down' | null

  const doCopy = () => {
    navigator.clipboard.writeText(msg.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // System message
  if (msg.role === 'system') {
    return (
      <div className="px-3.5 py-2.5 bg-green-50 border border-green-200 rounded-xl animate-fade-in">
        <Md text={msg.content} />
      </div>
    );
  }

  // User message
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end gap-2 items-start animate-fade-in">
        <div className="max-w-[70%]">
          <div className="bg-navy-900 text-white rounded-[14px] rounded-tr-sm px-3.5 py-2.5">
            <p className="text-[13px] leading-relaxed">{msg.content}</p>
          </div>
          <p className="text-[9px] text-gray-400 mt-1 text-right">{ft(msg.time)}</p>
        </div>
        <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center shrink-0">
          <User size={12} className="text-gray-500" />
        </div>
      </div>
    );
  }

  // Bot message
  return (
    <div className="flex gap-2 items-start animate-fade-in">
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${msg.isError ? 'bg-red-500' : 'bg-navy-900'}`}>
        <Zap size={12} className={msg.isError ? 'text-white' : 'text-gold-500'} strokeWidth={2.5} />
      </div>
      <div className="flex-1 max-w-[88%]">
        <div className={`bg-white rounded-[4px_14px_14px_14px] p-3.5 shadow-sm border ${msg.isError ? 'border-red-200' : 'border-gray-200'}`}>
          <Md text={msg.content} />

          {/* Confidence bar */}
          {msg.confidence > 0 && !msg.isError && (
            <div className="flex items-center gap-2 mt-2.5 pt-2 border-t border-gray-100">
              <span className="text-[9px] text-gray-400 font-semibold">Match:</span>
              <div className="flex-1 max-w-[100px] h-1 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${msg.confidence * 100}%`, background: msg.confidence > 0.75 ? '#16a34a' : msg.confidence > 0.4 ? '#f59e0b' : '#dc2626' }} />
              </div>
              <span className="text-[9px] font-semibold" style={{ color: msg.confidence > 0.75 ? '#16a34a' : msg.confidence > 0.4 ? '#92400e' : '#dc2626' }}>
                {Math.round(msg.confidence * 100)}%
              </span>
            </div>
          )}

          {/* Sources */}
          {msg.sources?.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {msg.sources.map((s, i) => (
                <span key={i} className="text-[9px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">
                  {s.doc_title || s.title} · p.{s.page}
                </span>
              ))}
            </div>
          )}

          {/* Action bar */}
          {!msg.isError && (
            <div className="flex items-center gap-1 mt-2.5 pt-2 border-t border-gray-100">
              <button onClick={doCopy} className="flex items-center gap-1 px-2 py-1 rounded text-[10px] text-gray-400 hover:bg-gray-100 transition-colors">
                {copied ? <><Check size={10} className="text-green-500" /><span className="text-green-500">Copied</span></> : <><Copy size={11} /><span>Copy</span></>}
              </button>
              <div className="w-px h-3 bg-gray-200" />
              <button onClick={() => setVote('up')} className={`p-1 rounded hover:bg-green-50 transition-colors ${vote === 'up' ? 'text-green-500' : 'text-gray-300'}`}>
                <ThumbsUp size={12} fill={vote === 'up' ? 'currentColor' : 'none'} />
              </button>
              <button onClick={() => setVote('down')} className={`p-1 rounded hover:bg-red-50 transition-colors ${vote === 'down' ? 'text-red-500' : 'text-gray-300'}`}>
                <ThumbsDown size={12} fill={vote === 'down' ? 'currentColor' : 'none'} />
              </button>
              <div className="flex-1" />
              {pdfReady && <span className="flex items-center gap-1 text-[9px] text-green-600"><FileText size={9} /> From PDF</span>}
              {msg.ms && <span className="flex items-center gap-1 text-[9px] text-gray-400 ml-2"><Clock size={9} />{msg.ms}ms</span>}
            </div>
          )}
        </div>
        <p className="text-[9px] text-gray-300 mt-1 pl-0.5">{ft(msg.time)}</p>
      </div>
    </div>
  );
}

// ─── Typing Indicator ────────────────────────
export function TypingIndicator({ pdfReady }) {
  return (
    <div className="flex gap-2 items-start animate-fade-in">
      <div className="w-7 h-7 rounded-full bg-navy-900 flex items-center justify-center shrink-0">
        <Zap size={12} className="text-gold-500" strokeWidth={2.5} />
      </div>
      <div className="bg-white border border-gray-200 rounded-[14px_14px_14px_4px] px-4 py-3 shadow-sm">
        <div className="flex gap-1.5">
          {[0, 1, 2].map(i => <div key={i} className="typing-dot" style={{ animationDelay: `${i * 160}ms` }} />)}
        </div>
        <p className="text-[10px] text-gray-400 mt-1.5">
          {pdfReady ? 'Reading document & generating answer…' : 'Processing query…'}
        </p>
      </div>
    </div>
  );
}

// ─── Empty State ─────────────────────────────
export function EmptyState({ pdfReady, pdfName, onUploadClick, onSend }) {
  const quickItems = [
    { icon: '🔒', label: 'Block Card', q: 'Customer wants to block a lost debit card' },
    { icon: '📈', label: 'Credit Limit', q: 'Customer requesting credit limit increase' },
    { icon: '💸', label: 'Balance Transfer', q: 'Balance transfer from another bank' },
    { icon: '🏦', label: 'Account Opening', q: 'Open a new savings account' },
    { icon: '📋', label: 'KYC Update', q: 'Emirates ID expired, KYC update process' },
    { icon: '💳', label: 'Card Dispute', q: 'Dispute unauthorized card transaction' },
  ];

  return (
    <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in">
      <div className="w-[50px] h-[50px] bg-navy-900 rounded-[14px] flex items-center justify-center mb-3.5 shadow-lg shadow-navy-900/20">
        <span className="text-gold-500 text-xl font-extrabold">R</span>
      </div>
      <h3 className="text-[17px] font-bold text-navy-900 mb-1.5">RakConnect AI Assistant</h3>

      {!pdfReady ? (
        <>
          <p className="text-[13px] text-gray-500 max-w-[440px] leading-relaxed mb-5">
            Upload your <strong className="text-navy-900">process bible PDF</strong> to get started. The AI will read the document and answer your questions strictly from it.
          </p>
          <button onClick={onUploadClick} className="btn-primary flex items-center gap-2 px-6 py-3 text-[13px] shadow-lg shadow-navy-900/20">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            Upload Process PDF
          </button>
          <p className="text-[11px] text-gray-400 mt-3">Or use Quick Actions on the left</p>
        </>
      ) : (
        <>
          <p className="text-[13px] text-gray-500 max-w-[440px] leading-relaxed mb-5">
            <strong className="text-green-600">✓ Document loaded.</strong> Ask anything about procedures, policies, or FAQs — answers come from your process bible.
          </p>
          <div className="grid grid-cols-2 gap-2 w-full max-w-[480px]">
            {quickItems.map(a => (
              <button key={a.label} onClick={() => onSend(a.q)}
                className="flex items-center gap-2 px-3 py-2.5 bg-white border border-gray-200 rounded-xl text-[12px] font-medium text-gray-600 text-left hover:border-navy-800 hover:bg-navy-50 hover:-translate-y-0.5 transition-all">
                <span className="text-base">{a.icon}</span>
                <span>{a.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Chat Input ──────────────────────────────
export function ChatInput({ value, onChange, onSend, isLoading, pdfReady, onUploadClick, showWarning }) {
  const handleKeyDown = e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <div className="bg-white border-t border-gray-200 px-4 py-2.5 shrink-0">
      {showWarning && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded-md mb-2 text-[11px] text-amber-800">
          ⚠️ Upload the process bible PDF for verified answers.
          <button onClick={onUploadClick} className="text-navy-800 font-bold underline ml-1">Upload now</button>
        </div>
      )}
      <div className="flex gap-2 items-end">
        <div className="flex-1 relative">
          <textarea value={value} onChange={e => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={pdfReady ? 'Ask about any procedure from the process bible…' : 'Upload the process PDF first, or ask a question…'}
            rows={1} disabled={isLoading}
            className="input-field resize-none pr-8 py-2.5 min-h-[42px] max-h-[100px] overflow-y-auto leading-relaxed disabled:opacity-50"
            onInput={e => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 100) + 'px'; }} />
          <span className="absolute right-2.5 bottom-3 text-[9px] text-gray-300">↵</span>
        </div>
        <button onClick={onSend} disabled={!value.trim() || isLoading}
          className="w-[42px] h-[42px] rounded-xl bg-navy-900 text-white flex items-center justify-center hover:bg-navy-800 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors shrink-0">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        </button>
      </div>
      <div className="flex justify-between mt-1.5 px-0.5">
        <span className="text-[9px] text-gray-300">Enter to send · Shift+Enter new line</span>
        <span className="text-[9px] text-gray-300">Powered by self-hosted LLM · {pdfReady ? 'Answers from document' : 'Upload PDF for verified answers'}</span>
      </div>
    </div>
  );
}
