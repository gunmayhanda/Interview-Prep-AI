import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import * as api from '../api';

export default function ResearchPanel({ sessionId }) {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const chatContainerRef = useRef(null);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    // Only auto-scroll when new messages are added, not on initial load.
    if (!isInitialLoad && messages.length > 0) {
      scrollToBottom();
    }
  }, [messages, isInitialLoad]);

  useEffect(() => {
    // Load conversation history from backend when component mounts or sessionId changes.
    const loadHistory = async () => {
      if (!sessionId) return;
      setIsInitialLoad(true);
      try {
        const result = await api.getResearchHistory(sessionId);
        if (result.history && Array.isArray(result.history)) {
          setMessages(result.history);
        }
      } catch (err) {
        // Silently fail if history can't be loaded (e.g., new session).
        console.error('Failed to load research history:', err);
      } finally {
        // Mark initial load as complete after a short delay to allow DOM to update.
        setTimeout(() => {
          setIsInitialLoad(false);
        }, 100);
      }
    };
    loadHistory();
  }, [sessionId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!inputText.trim() || loading) return;

    const userMessage = inputText.trim();
    setInputText('');
    setError('');
    setLoading(true);

    // Add user message immediately.
    setMessages((prev) => [...prev, { role: 'user', content: userMessage }]);

    try {
      const result = await api.research(sessionId, userMessage);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: result.answer },
      ]);
    } catch (err) {
      setError(err.message);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Error: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', height: '800px' }}>
      <h2>Research Mode</h2>
      <p style={{ color: 'var(--text-muted)', marginBottom: 'var(--spacing-base)', fontSize: 'var(--font-sm)' }}>
        Ask questions about your CV, job descriptions, or notes.
      </p>

      <div
        ref={chatContainerRef}
        className="chat-messages"
        style={{
          flex: 1,
          overflowY: 'auto',
          marginBottom: 'var(--spacing-base)',
          padding: 'var(--spacing-base)',
          background: 'var(--bg-secondary)',
          borderRadius: '6px',
          minHeight: '600px',
          scrollBehavior: 'smooth',
          transition: 'background-color var(--transition-base) var(--ease-in-out)',
        }}
      >
        {messages.length === 0 && (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 'var(--spacing-xxl)' }}>
            Start a conversation by asking a question...
          </div>
        )}
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`message ${msg.role === 'user' ? 'message-user' : 'message-assistant'}`}
            style={{
              marginBottom: '15px',
              display: 'flex',
              justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              className="message-content"
              style={{
                maxWidth: '70%',
                padding: 'var(--spacing-sm) var(--spacing-base)',
                borderRadius: '12px',
                background: msg.role === 'user' ? 'var(--purple-primary)' : 'var(--green-lightest)',
                borderLeft: msg.role === 'assistant' ? '3px solid var(--green-primary)' : 'none',
                color: msg.role === 'user' ? 'var(--text-inverse)' : 'var(--green-darker)',
                boxShadow: 'var(--shadow-sm)',
                wordBreak: 'break-word',
                transition: 'background-color var(--transition-base) var(--ease-in-out), color var(--transition-base) var(--ease-in-out), box-shadow var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)',
                animation: 'fadeIn 200ms ease-out',
              }}
            >
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeKatex]}
                components={{
                  code({ node, inline, className, children, ...props }) {
                    const match = /language-(\w+)/.exec(className || '');
                    return !inline && match ? (
                      <SyntaxHighlighter
                        style={vscDarkPlus}
                        language={match[1]}
                        PreTag="div"
                        {...props}
                      >
                        {String(children).replace(/\n$/, '')}
                      </SyntaxHighlighter>
                    ) : (
                      <code className={className} {...props}>
                        {children}
                      </code>
                    );
                  },
                }}
              >
                {msg.content}
              </ReactMarkdown>
            </div>
          </div>
        ))}
        {loading && (
          <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: 'var(--spacing-base)' }}>
            <div
              style={{
                padding: 'var(--spacing-sm) var(--spacing-base)',
                borderRadius: '12px',
                background: 'var(--bg-panel)',
                color: 'var(--text-muted)',
                fontStyle: 'italic',
                transition: 'background-color var(--transition-base) var(--ease-in-out), color var(--transition-base) var(--ease-in-out)',
              }}
            >
              Thinking...
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {error && <div className="error" style={{ marginBottom: 'var(--spacing-sm)' }}>{error}</div>}

      <form onSubmit={handleSubmit}>
        <div style={{ display: 'flex', gap: 'var(--spacing-sm)' }}>
          <textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Type your question here..."
            disabled={loading}
            style={{ flex: 1, minHeight: '60px', resize: 'none' }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
          />
          <button type="submit" disabled={loading || !inputText.trim()} style={{ alignSelf: 'flex-end' }}>
            {loading ? '...' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  );
}

