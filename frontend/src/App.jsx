import { useState, useRef, useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatHeader } from './components/ChatHeader';
import { MessageBubble, TypingIndicator, EmptyState, ChatInput } from './components/ChatComponents';
import { useChat } from './hooks/useChat';
import { useTimer } from './hooks/useTimer';
import { uploadPdf, exportTranscript } from './lib/api';

export default function App() {
  const { messages, isLoading, error, category, setCategory, send, clearChat, addSystemMessage, setError } = useChat();

  const [pdfData, setPdfData] = useState(null);
  const [pdfName, setPdfName] = useState('');
  const [pdfReady, setPdfReady] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);

  const fileRef = useRef(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const [inputValue, setInputValue] = useState('');

  const timer = useTimer(sessionActive);
  const queryCount = messages.filter(m => m.role === 'user').length;

  // Scroll to bottom on new messages
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Start session on first message
  useEffect(() => {
    if (messages.length > 0 && !sessionActive) setSessionActive(true);
  }, [messages, sessionActive]);

  // ─── PDF Upload Handler ────────────────────
  async function handleFile(file) {
    if (!file) return;
    if (file.type !== 'application/pdf') { setError('Only PDF files are supported.'); return; }
    if (file.size > 30 * 1024 * 1024) { setError('File must be under 30 MB.'); return; }

    setError(null);
    addSystemMessage(`⏳ **Uploading "${file.name}"…** Processing and indexing the document.`);

    try {
      const result = await uploadPdf(file, file.name, 'General');
      setPdfName(file.name);
      setPdfReady(true);
      addSystemMessage(
        `📄 **Document loaded: ${file.name}**\n\n` +
        `Processed **${result.pages_processed} pages** into **${result.chunks_created} knowledge chunks**.\n\n` +
        `I will now answer all your questions strictly from this document. Ask me anything about procedures, policies, or FAQs.`
      );
    } catch (err) {
      setError(`Upload failed: ${err.message}`);
      addSystemMessage(`⚠️ **Upload failed:** ${err.message}\n\nPlease try again.`);
    }
  }

  function removePdf() {
    setPdfData(null);
    setPdfName('');
    setPdfReady(false);
    addSystemMessage('⚠️ **Document removed.** Upload a new process PDF to continue getting verified answers.');
  }

  // ─── Send Message ──────────────────────────
  function handleSend() {
    if (!inputValue.trim()) return;
    send(inputValue);
    setInputValue('');
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function handleSendQuery(q) {
    send(q);
  }

  // ─── New Chat ──────────────────────────────
  function handleNewChat() {
    clearChat();
    setSessionActive(false);
  }

  // ─── Export ────────────────────────────────
  function handleExport() {
    exportTranscript(messages, { agent: 'Agent', duration: timer, document: pdfName });
  }

  const empty = messages.length === 0;

  return (
    <div className="h-screen flex bg-gray-50">
      {/* Hidden file input */}
      <input ref={fileRef} type="file" accept=".pdf" className="hidden"
        onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]); e.target.value = ''; }} />

      {/* Sidebar */}
      <Sidebar
        onSend={handleSendQuery}
        isLoading={isLoading}
        sessionActive={sessionActive}
        timer={timer}
        queryCount={queryCount}
        pdfName={pdfName}
        pdfReady={pdfReady}
        onUploadClick={() => fileRef.current?.click()}
        onRemovePdf={removePdf}
        onNewChat={handleNewChat}
        onExport={handleExport}
        hasMessages={messages.length > 0}
      />

      {/* Main Chat */}
      <div className="flex-1 flex flex-col min-w-0">
        <ChatHeader
          pdfName={pdfName}
          pdfReady={pdfReady}
          category={category}
          onCategoryChange={setCategory}
        />

        {/* Error bar */}
        {error && (
          <div className="flex items-center justify-between bg-red-50 border-b border-red-200 px-4 py-2 shrink-0 animate-fade-in">
            <p className="text-[12px] text-red-600">{error}</p>
            <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600">✕</button>
          </div>
        )}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {empty ? (
            <EmptyState
              pdfReady={pdfReady}
              pdfName={pdfName}
              onUploadClick={() => fileRef.current?.click()}
              onSend={handleSendQuery}
            />
          ) : (
            <div className="flex flex-col gap-3.5">
              {messages.map(msg => (
                <MessageBubble key={msg.id} msg={msg} pdfReady={pdfReady} />
              ))}
              {isLoading && <TypingIndicator pdfReady={pdfReady} />}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Input */}
        <ChatInput
          value={inputValue}
          onChange={setInputValue}
          onSend={handleSend}
          isLoading={isLoading}
          pdfReady={pdfReady}
          onUploadClick={() => fileRef.current?.click()}
          showWarning={!pdfReady && empty}
        />
      </div>
    </div>
  );
}
