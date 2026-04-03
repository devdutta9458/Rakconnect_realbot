import { useState, useCallback, useRef } from 'react';
import { sendQuery } from '../lib/api';

export function useChat() {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [category, setCategory] = useState('All');
  const sessionIdRef = useRef(null);

  const addSystemMessage = useCallback((content) => {
    setMessages(prev => [...prev, {
      id: Date.now(), role: 'system', content, time: new Date(),
    }]);
  }, []);

  const send = useCallback(async (query) => {
    if (!query.trim() || isLoading) return;
    setError(null);

    const userMsg = { id: Date.now(), role: 'user', content: query.trim(), time: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    const t0 = Date.now();
    try {
      const result = await sendQuery(
        query, category, sessionIdRef.current,
        [...messages, userMsg]
      );
      const ms = Date.now() - t0;

      setMessages(prev => [...prev, {
        id: Date.now() + 1,
        role: 'bot',
        content: result.answer,
        time: new Date(),
        ms,
        confidence: result.confidence,
        sources: result.sources || [],
        found: result.found_in_kb,
      }]);
    } catch (err) {
      setError(err.message);
      setMessages(prev => [...prev, {
        id: Date.now() + 1,
        role: 'bot',
        content: `⚠️ **Error:** ${err.message}\n\nPlease try again. If the issue persists, escalate to IT support.`,
        time: new Date(),
        ms: Date.now() - t0,
        isError: true,
      }]);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, category, messages]);

  const clearChat = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  return {
    messages, isLoading, error, category,
    setCategory, send, clearChat, addSystemMessage,
    setError, sessionIdRef,
  };
}
