import { useState, useRef, useEffect } from 'react';
import { useChatStore } from '../../stores/chatStore';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { Send, Smile, Paperclip, Image as ImageIcon } from 'lucide-react';

export const MessageInput = () => {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const { selectedConv, addMessage } = useChatStore();
  const { socket } = useSocket();
  const { user } = useAuth();
  const typingTimeoutRef = useRef(null);

  const otherParticipant = selectedConv?.participants?.find(
    (p) => (p._id || p) !== user?._id
  );
  const receiverId = otherParticipant?._id || otherParticipant;

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      if (socket && selectedConv && receiverId) {
        socket.emit('user:stopped-typing', {
          conversationId: selectedConv._id,
          receiverId,
        });
      }
    };
  }, [socket, selectedConv?._id, receiverId]);

  if (!selectedConv) return null;

  const handleTyping = (e) => {
    setContent(e.target.value);

    if (socket && selectedConv && receiverId) {
      socket.emit('user:typing', {
        conversationId: selectedConv._id,
        receiverId,
      });

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('user:stopped-typing', {
          conversationId: selectedConv._id,
          receiverId,
        });
      }, 2000);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!content.trim() || loading) return;

    try {
      setLoading(true);

      if (socket && receiverId) {
        socket.emit('user:stopped-typing', {
          conversationId: selectedConv._id,
          receiverId,
        });
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      }

      const res = await api.post('/api/message/send', {
        conversationId: selectedConv._id,
        content: content.trim(),
        receiverId,
      });

      addMessage(res.data.message);
      setContent('');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to send message');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 bg-[var(--bg-card)] border-t border-[var(--border)]">
      <form onSubmit={handleSend} className="flex items-end gap-3 max-w-4xl mx-auto">
        <div className="flex gap-2 text-[var(--text-muted)] pb-2.5">
          <button
            type="button"
            className="p-2 hover:text-[var(--primary)] hover:bg-[var(--primary-light)] rounded-full transition-colors"
          >
            <Paperclip size={20} />
          </button>
          <button
            type="button"
            className="p-2 hover:text-[var(--primary)] hover:bg-[var(--primary-light)] rounded-full transition-colors"
          >
            <ImageIcon size={20} />
          </button>
        </div>

        <div className="flex-1 relative bg-[var(--bg-surface)] border border-[var(--border)] rounded-2xl flex items-center shadow-sm focus-within:border-[var(--primary)] transition-colors">
          <button
            type="button"
            className="p-3 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors"
          >
            <Smile size={20} />
          </button>
          <input
            type="text"
            value={content}
            onChange={handleTyping}
            placeholder="Type a message..."
            className="w-full bg-transparent border-none focus:outline-none py-3 pr-4 text-[var(--text-primary)] placeholder-[var(--text-muted)]"
          />
        </div>

        <button
          type="submit"
          disabled={!content.trim() || loading}
          className="p-3.5 bg-[var(--primary)] text-white rounded-full hover:bg-[var(--primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md active:scale-95"
        >
          <Send
            size={20}
            className={content.trim() ? 'translate-x-0.5 -translate-y-0.5' : ''}
          />
        </button>
      </form>
    </div>
  );
};
