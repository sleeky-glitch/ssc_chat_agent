import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Send, Bot, User, Loader2, Plus, Trash2, ChevronRight,
  FileText, Zap, Copy, Check, RefreshCw
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { askStream, createSession, listSessions, getMessages, deleteSession, getModels } from '../api';
import toast from 'react-hot-toast';

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
      className="p-1 rounded text-gray-500 hover:text-gray-300 transition">
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

function SourcesPanel({ sources }) {
  const [open, setOpen] = useState(false);
  if (!sources?.length) return null;
  return (
    <div className="mt-2 border border-gray-700 rounded-lg overflow-hidden text-xs">
      <button onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-3 py-2 bg-gray-800/60 hover:bg-gray-800 text-gray-400 transition">
        <span className="flex items-center gap-1.5">
          <FileText size={12} /> {sources.length} source{sources.length > 1 ? 's' : ''}
        </span>
        <ChevronRight size={12} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="divide-y divide-gray-800">
          {sources.map((s, i) => (
            <div key={i} className="px-3 py-2 bg-gray-900/40">
              <div className="flex justify-between text-gray-500 mb-1">
                <span className="font-medium text-gray-400">{s.filename}{s.page ? ` · p${s.page}` : ''}</span>
                <span>score: {s.score?.toFixed(3)}</span>
              </div>
              <p className="text-gray-500 line-clamp-3">{s.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MessageBubble({ msg }) {
  const isUser = msg.role === 'user';
  let sources = [];
  if (msg.sources) {
    try { sources = typeof msg.sources === 'string' ? JSON.parse(msg.sources) : msg.sources; }
    catch { sources = []; }
  }
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-1
        ${isUser ? 'bg-blue-600' : 'bg-purple-700'}`}>
        {isUser ? <User size={16} /> : <Bot size={16} />}
      </div>
      <div className={`max-w-[80%] ${isUser ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
        <div className={`rounded-2xl px-4 py-3 ${isUser
          ? 'bg-blue-600 text-white rounded-tr-sm'
          : 'bg-gray-800 text-gray-100 rounded-tl-sm'}`}>
          {isUser ? (
            <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
          ) : (
            <div className="prose prose-invert prose-sm max-w-none">
              <ReactMarkdown>{msg.content}</ReactMarkdown>
            </div>
          )}
        </div>
        {!isUser && (
          <div className="flex items-center gap-2 px-1">
            <CopyButton text={msg.content} />
            {msg.response_time && (
              <span className="text-gray-600 text-xs flex items-center gap-1">
                <Zap size={10} /> {msg.response_time.toFixed(1)}s
              </span>
            )}
          </div>
        )}
        {!isUser && <SourcesPanel sources={sources} />}
      </div>
    </div>
  );
}

export default function ChatInterface({ selectedFileIds }) {
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamBuffer, setStreamBuffer] = useState('');
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState('');
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    listSessions().then(r => setSessions(r.data)).catch(() => {});
    getModels().then(r => {
      const availableModels = r.data.models || [];
      const defaultModel = r.data.default_model;
      setModels(availableModels);
      setSelectedModel(
        (defaultModel && availableModels.includes(defaultModel) && defaultModel)
        || availableModels[0]
        || ''
      );
    }).catch(() => {});
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamBuffer]);

  const loadSession = async (session) => {
    setActiveSession(session);
    try {
      const { data } = await getMessages(session.id);
      setMessages(data);
    } catch { toast.error('Could not load messages'); }
  };

  const newChat = async () => {
    const title = `Chat ${new Date().toLocaleTimeString()}`;
    try {
      const { data } = await createSession({
        title,
        file_ids: selectedFileIds?.length ? selectedFileIds : null,
        llm_model: selectedModel,
      });
      setSessions(prev => [data, ...prev]);
      setActiveSession(data);
      setMessages([]);
    } catch { toast.error('Could not create session'); }
  };

  const removeSession = async (id, e) => {
    e.stopPropagation();
    try {
      await deleteSession(id);
      setSessions(prev => prev.filter(s => s.id !== id));
      if (activeSession?.id === id) { setActiveSession(null); setMessages([]); }
    } catch { toast.error('Delete failed'); }
  };

  const sendMessage = async () => {
    if (!input.trim() || streaming) return;
    const question = input.trim();
    setInput('');

    // Optimistically add user message
    const tempUserMsg = { id: `tmp-${Date.now()}`, role: 'user', content: question, sources: null };
    setMessages(prev => [...prev, tempUserMsg]);
    setStreaming(true);
    setStreamBuffer('');

    try {
      const resp = await askStream({
        question,
        session_id: activeSession?.id || null,
        file_ids: selectedFileIds?.length ? selectedFileIds : null,
        llm_model: selectedModel || null,
        stream: true,
      });

      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let sessionId = activeSession?.id;
      let sources = [];
      let fullAnswer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === 'meta') {
              sessionId = ev.session_id;
              sources = ev.sources || [];
              // Update/add session
              if (!activeSession) {
                const newSess = { id: sessionId, title: question.slice(0, 50), message_count: 0 };
                setActiveSession(newSess);
                setSessions(prev => [newSess, ...prev.filter(s => s.id !== sessionId)]);
              }
            } else if (ev.type === 'token') {
              fullAnswer += ev.content;
              setStreamBuffer(fullAnswer);
            } else if (ev.type === 'done') {
              setMessages(prev => [
                ...prev,
                { id: `a-${Date.now()}`, role: 'assistant', content: fullAnswer, sources, response_time: ev.response_time }
              ]);
              setStreamBuffer('');
              // Refresh sessions list
              listSessions().then(r => setSessions(r.data)).catch(() => {});
            }
          } catch { /* partial JSON */ }
        }
      }
    } catch (err) {
      toast.error('Failed to get response');
      setMessages(prev => prev.filter(m => m.id !== tempUserMsg.id));
      setStreamBuffer('');
    } finally {
      setStreaming(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  return (
    <div className="h-full flex gap-4">
      {/* Sessions Sidebar */}
      <div className="w-56 flex-shrink-0 flex flex-col gap-2">
        <button onClick={newChat}
          className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm text-white font-medium transition w-full">
          <Plus size={15} /> New Chat
        </button>

        {selectedFileIds?.length > 0 && (
          <div className="text-xs text-blue-400 bg-blue-950/40 border border-blue-800 rounded px-2 py-1">
            📎 {selectedFileIds.length} file{selectedFileIds.length > 1 ? 's' : ''} scoped
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1">
          {sessions.map(s => (
            <div key={s.id} onClick={() => loadSession(s)}
              className={`group flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-sm transition
                ${activeSession?.id === s.id ? 'bg-gray-700 text-white' : 'hover:bg-gray-800 text-gray-400'}`}>
              <span className="truncate flex-1">{s.title}</span>
              <button onClick={e => removeSession(s.id, e)}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:text-red-400 transition flex-shrink-0">
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>

        {/* Model selector */}
        <select value={selectedModel} onChange={e => setSelectedModel(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-2 text-xs text-gray-300 w-full focus:outline-none focus:border-blue-500">
          {models.map(m => <option key={m} value={m}>{m.split(':')[0]}</option>)}
        </select>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col bg-gray-900/50 rounded-xl border border-gray-700 overflow-hidden">
        {!activeSession ? (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-500 gap-3">
            <Bot size={48} className="opacity-20" />
            <p className="text-sm">Start a new chat or select a session</p>
            <button onClick={newChat}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm transition">
              New Chat
            </button>
          </div>
        ) : (
          <>
            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {messages.length === 0 && !streaming && (
                <div className="text-center text-gray-600 text-sm mt-8">
                  Ask anything about your uploaded documents.
                  {selectedFileIds?.length > 0 && <><br /><span className="text-blue-500">Searching {selectedFileIds.length} selected file{selectedFileIds.length > 1 ? 's' : ''}.</span></>}
                </div>
              )}
              {messages.map(msg => <MessageBubble key={msg.id} msg={msg} />)}
              {streaming && (
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-full bg-purple-700 flex items-center justify-center flex-shrink-0 mt-1">
                    <Bot size={16} />
                  </div>
                  <div className="max-w-[80%] bg-gray-800 rounded-2xl rounded-tl-sm px-4 py-3">
                    {streamBuffer ? (
                      <div className="prose prose-invert prose-sm max-w-none">
                        <ReactMarkdown>{streamBuffer}</ReactMarkdown>
                      </div>
                    ) : (
                      <div className="flex gap-1 items-center py-1">
                        {[0, 1, 2].map(i => (
                          <span key={i} className="w-2 h-2 bg-gray-500 rounded-full animate-bounce"
                            style={{ animationDelay: `${i * 0.15}s` }} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="px-4 pb-4">
              <div className="flex gap-2 items-end bg-gray-800 border border-gray-700 rounded-xl p-2 focus-within:border-blue-600 transition">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask a question about your documents… (Enter to send, Shift+Enter for newline)"
                  disabled={streaming}
                  className="flex-1 bg-transparent text-white text-sm resize-none focus:outline-none placeholder-gray-600 max-h-40 overflow-y-auto leading-relaxed py-1 px-1"
                  style={{ minHeight: '1.75rem' }}
                  onInput={e => { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; }}
                />
                <button onClick={sendMessage} disabled={!input.trim() || streaming}
                  className={`p-2 rounded-lg transition flex-shrink-0 self-end
                    ${input.trim() && !streaming ? 'bg-blue-600 hover:bg-blue-500 text-white' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}>
                  {streaming ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
