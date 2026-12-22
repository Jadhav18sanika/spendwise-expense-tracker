import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

const STARTER_PROMPTS = [
  'How much did I spend this month?',
  'What is my budget status?',
  'Show my top 5 expenses this month',
  'Compare my spending with last month',
];

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function ChatPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  const userInitial = (user?.name?.trim()?.[0] || 'U').toUpperCase();

  useEffect(() => {
    apiFetch('/api/v1/ai/chat/history')
      .then((data) => setMessages(data.messages || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function sendMessage(rawText) {
    const text = rawText.trim();
    if (!text || sending) return;

    setInput('');
    setError('');
    setSending(true);
    const nowIso = new Date().toISOString();
    setMessages((prev) => [
      ...prev,
      { id: `tmp-${Date.now()}`, role: 'user', content: text, createdAt: nowIso },
    ]);

    try {
      const data = await apiFetch('/api/v1/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `reply-${Date.now()}`,
          role: 'assistant',
          content: data.reply,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendMessage(input);
  }

  return (
    <div className="chat-page">
      <div className="page-header" style={{ marginBottom: '1rem' }}>
        <div>
          <h1>AI Chat Assistant</h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--muted)', marginTop: '0.15rem' }}>
            Powered by LangGraph — answers are pulled live from your real expenses &amp; budgets
          </p>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="card chat-container">
        <div className="chat-messages">
          {loading ? (
            <p className="chat-empty-text">Loading chat history...</p>
          ) : messages.length === 0 ? (
            <div className="chat-empty">
              <div className="chat-empty-icon">AI</div>
              <h2>Ask anything about your spending</h2>
              <p className="chat-empty-text">
                Try one of these questions or type your own below:
              </p>
              <div className="chat-prompts">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="chat-prompt-chip"
                    onClick={() => sendMessage(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div key={m.id} className={`chat-row ${isUser ? 'chat-row-user' : 'chat-row-ai'}`}>
                  {!isUser && <div className="chat-avatar chat-avatar-ai">AI</div>}
                  <div className="chat-bubble-wrap">
                    <div className={`chat-meta ${isUser ? 'chat-meta-user' : ''}`}>
                      <span>{isUser ? 'You' : 'SpendWise AI'}</span>
                      {m.createdAt && <span>{formatTime(m.createdAt)}</span>}
                    </div>
                    <div className={`chat-bubble ${isUser ? 'chat-bubble-user' : 'chat-bubble-ai'}`}>
                      {isUser ? (
                        m.content
                      ) : (
                        <div className="chat-markdown">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                        </div>
                      )}
                    </div>
                  </div>
                  {isUser && <div className="chat-avatar chat-avatar-user">{userInitial}</div>}
                </div>
              );
            })
          )}

          {sending && (
            <div className="chat-row chat-row-ai">
              <div className="chat-avatar chat-avatar-ai">AI</div>
              <div className="chat-bubble-wrap">
                <div className="chat-meta">
                  <span>SpendWise AI</span>
                </div>
                <div className="chat-bubble chat-bubble-ai chat-typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        <form onSubmit={handleSubmit} className="chat-input-bar">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about your expenses or budgets..."
            disabled={sending}
          />
          <button className="btn btn-primary" disabled={sending || !input.trim()}>
            {sending ? 'Thinking...' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
}
