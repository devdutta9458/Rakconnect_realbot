import { Clock } from 'lucide-react';
import { CATEGORIES } from '../lib/constants';

export function ChatHeader({ pdfName, pdfReady, category, onCategoryChange }) {
  return (
    <header className="h-[50px] bg-white border-b border-gray-200 flex items-center justify-between px-4 shrink-0">
      <div>
        <h1 className="text-sm font-bold text-navy-900">AI Assistant</h1>
        <p className="text-[10px] text-gray-400">
          {pdfReady
            ? <>Source: <span className="text-green-600 font-medium">{pdfName?.length > 40 ? pdfName.slice(0, 40) + '…' : pdfName}</span></>
            : <span className="text-amber-500 font-medium">⚠ Upload process PDF to begin</span>
          }
        </p>
      </div>

      {/* Category Filter */}
      <div className="flex gap-1">
        {CATEGORIES.map(c => (
          <button key={c.id} onClick={() => onCategoryChange(c.id)}
            className="px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all"
            style={{
              background: category === c.id ? c.bg : 'transparent',
              color: category === c.id ? c.color : '#9ca3af',
              border: `1px solid ${category === c.id ? c.border : 'transparent'}`,
            }}>
            {c.id}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        {pdfReady ? (
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-green-50 border border-green-200">
            <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
            <span className="text-[10px] font-semibold text-green-700">PDF Active</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200">
            <span className="text-[10px] font-semibold text-amber-700">No PDF</span>
          </div>
        )}
        <div className="flex items-center gap-1 text-[11px] text-gray-400">
          <Clock size={10} />
          {new Date().toLocaleTimeString('en-AE', { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    </header>
  );
}
