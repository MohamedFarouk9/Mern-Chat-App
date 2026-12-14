import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Radio, Send, X, Sun, Moon } from 'lucide-react';
import api from '../api/axios';
import {
  createWidgetEnvelope,
  isValidOrigin,
  parseWidgetEnvelope,
  WIDGET_COMMANDS,
  WIDGET_EVENTS,
} from '../core/widget/widgetBridge';

const SOCKET_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

/**
 * Isolated Embeddable PulseMesh Chat & Live Stage Widget (`/embed`).
 * Loaded inside an `<iframe>` by `pulsemesh-widget.js`, synced in real time via a
 * scoped guest Socket.IO connection (`auth: { widgetKey }`), and controlled securely
 * over origin-verified `window.postMessage` events.
 *
 * @returns {import('react').ReactElement}
 */
export const EmbedWidget = () => {
  const [searchParams] = useSearchParams();
  const widgetKey = searchParams.get('key') || 'pulsemesh-live-stage';
  const parentOrigin = searchParams.get('parentOrigin') || '';
  const initialTheme = searchParams.get('theme') === 'light' ? 'light' : 'dark';
  const customTitle = searchParams.get('title') || '';

  const [theme, setTheme] = useState(initialTheme);
  const [guestName, setGuestName] = useState('Guest Viewer');
  const [roomTitle, setRoomTitle] = useState(customTitle || 'PulseMesh Live');
  const [topic, setTopic] = useState('Real-time embedded chat feed');
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [connected, setConnected] = useState(false);

  const endRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const sendMessage = useCallback(
    async (text) => {
      const clean = String(text || '').trim();
      if (!clean) return;
      const clientMessageId = `w-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;

      try {
        const { data } = await api.post(`/api/widget/channels/${widgetKey}/messages`, {
          guestName,
          content: clean,
          clientMessageId,
        });
        const created = data?.message;
        if (created) {
          setMessages((prev) =>
            prev.some((m) => m._id === created._id) ? prev : [...prev, created]
          );
        }
      } catch {
        // Offline local echo fallback so standalone `/embed` testing always works
        setMessages((prev) => [
          ...prev,
          {
            _id: clientMessageId,
            senderName: guestName,
            content: clean,
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    },
    [widgetKey, guestName]
  );

  // Hydrate initial messages + subscribe to guest Socket.IO `widget:<key>` room
  useEffect(() => {
    let active = true;

    api
      .get(`/api/widget/channels/${widgetKey}`)
      .then(({ data }) => {
        if (!active) return;
        if (data?.title && !customTitle) setRoomTitle(data.title);
        if (data?.topic) setTopic(data.topic);
        setMessages(data?.messages || []);
      })
      .catch(() => {
        if (!active) return;
        setMessages([
          {
            _id: 'offline-welcome',
            senderName: 'PulseMesh Widget',
            content:
              'Embedded widget preview active. Start the PulseMesh backend to sync live across tabs!',
            createdAt: new Date().toISOString(),
          },
        ]);
      });

    const socket = io(SOCKET_URL, {
      auth: { widgetKey },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 3,
    });

    socket.on('connect', () => {
      if (!active) return;
      setConnected(true);
      socket.emit('widget:join', { widgetKey });
    });
    socket.on('disconnect', () => {
      if (active) setConnected(false);
    });
    socket.on('widget:message', (msg) => {
      if (!active || !msg) return;
      setMessages((prev) =>
        prev.some(
          (m) =>
            m._id === msg._id ||
            (msg.clientMessageId && m.clientMessageId === msg.clientMessageId)
        )
          ? prev
          : [...prev, msg]
      );
    });

    return () => {
      active = false;
      socket.emit('widget:leave', { widgetKey });
      socket.disconnect();
    };
  }, [widgetKey, customTitle]);

  // Bidirectional `window.postMessage` bridge with host window
  useEffect(() => {
    const targetOrigin = isValidOrigin(parentOrigin) ? parentOrigin : '*';
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        createWidgetEnvelope(WIDGET_EVENTS.READY, { widgetKey }),
        targetOrigin
      );
    }

    const onMessage = (event) => {
      const cmd = parseWidgetEnvelope(event, parentOrigin);
      if (!cmd) return;
      if (cmd.type === WIDGET_COMMANDS.SET_THEME && cmd.payload.theme) {
        setTheme(cmd.payload.theme === 'light' ? 'light' : 'dark');
      } else if (cmd.type === WIDGET_COMMANDS.IDENTIFY && cmd.payload.guestName) {
        setGuestName(String(cmd.payload.guestName).slice(0, 40));
      } else if (cmd.type === WIDGET_COMMANDS.SEND_MESSAGE && cmd.payload.content) {
        sendMessage(cmd.payload.content);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [parentOrigin, widgetKey, sendMessage]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const notifyClose = () => {
    if (window.parent && window.parent !== window) {
      const targetOrigin = isValidOrigin(parentOrigin) ? parentOrigin : '*';
      window.parent.postMessage(
        createWidgetEnvelope(WIDGET_EVENTS.CLOSE, { widgetKey }),
        targetOrigin
      );
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft;
    setDraft('');
    sendMessage(text);
  };

  const renderedCount = useMemo(() => messages.length, [messages.length]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--bg-deep)] text-[var(--text-primary)] font-sans overflow-hidden">
      {/* Compact Widget Header */}
      <header className="px-4 py-3 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Radio
              size={13}
              className={connected ? 'text-emerald-400 animate-pulse' : 'text-[var(--primary)]'}
            />
            <h1 className="font-bold text-xs sm:text-sm truncate">{roomTitle}</h1>
          </div>
          <p className="text-[10px] text-[var(--text-muted)] truncate">
            {topic} · {renderedCount} msgs
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title="Toggle Widget Theme"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button
            type="button"
            onClick={notifyClose}
            title="Minimize Widget"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {/* Guest Identity Strip */}
      <div className="px-4 py-1.5 border-b border-[var(--border)] bg-[var(--bg-surface)] flex items-center gap-2 text-[11px] shrink-0">
        <span className="text-[var(--text-muted)]">Posting as:</span>
        <input
          type="text"
          value={guestName}
          onChange={(e) => setGuestName(e.target.value)}
          maxLength={40}
          className="flex-1 bg-transparent font-semibold text-[var(--primary)] focus:outline-none"
        />
      </div>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {messages.map((m) => (
          <div
            key={m._id}
            className="p-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] text-xs space-y-0.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--primary)] truncate">
                {m.senderName || m.guestName || 'Guest'}
              </span>
              {m.createdAt && (
                <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>
            <p className="text-[var(--text-primary)] break-words whitespace-pre-wrap">
              {m.content}
            </p>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-[var(--border)] bg-[var(--bg-card)] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask a question or join live chat..."
          className="flex-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="p-2.5 rounded-xl bg-[var(--primary)] text-white disabled:opacity-50 cursor-pointer"
        >
          <Send size={14} />
        </button>
      </form>
    </div>
  );
};
