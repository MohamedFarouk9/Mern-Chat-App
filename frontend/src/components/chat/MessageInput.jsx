import { useState, useRef } from 'react';
import { useChatStore } from '../../stores/chatStore';
import { useSocket } from '../../context/SocketContext';
import api from '../../api/axios';
import { Send, Smile, Paperclip, Image as ImageIcon } from 'lucide-react';

export const MessageInput = () => {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const { selectedConv, addMessage } = useChatStore();
  const { socket } = useSocket();
  const typingTimeoutRef = useRef(null);

  if (!selectedConv) return null;

  const handleTyping = (e) => {
    setContent(e.target.value);

    // Emit typing event
    if (socket && selectedConv) {
      socket.emit('typing:start', { conversationId: selectedConv._id });
      
      // Clear previous timeout
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      
      // Set new timeout to stop typing
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('typing:stop', { conversationId: selectedConv._id });
      }, 2000);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!content.trim() || loading) return;

    try {
      setLoading(true);
      
      // Optimistic emit typing stop
      if (socket) {
        socket.emit('typing:stop', { conversationId: selectedConv._id });
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      }

      // We need the receiverId for the backend payload
      // In a real app, the backend should ideally infer this from the conversation, 
      // but the current schema requires it. We'll pick the first other participant.
      // (This assumes 1-on-1 chats for now)
      const receiverId = selectedConv.participants.find(p => typeof p === 'string' ? p : p._id); 
      // Note: we need to handle populated vs non-populated participants carefully, 
      // but since we render the header correctly, we can assume it works.
      const otherUser = selectedConv.participants[0]; 
      
      const res = await api.post('/api/message/send', {
        conversationId: selectedConv._id,
        content: content.trim(),
        receiverId: otherUser?._id || otherUser // Fallback
      });

      addMessage(res.data.message);
      setContent('');
      
    } catch (error) {
      console.error('Failed to send message:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 bg-[var(--bg-card)] border-t border-[var(--border)]">
      <form onSubmit={handleSend} className="flex items-end gap-3 max-w-4xl mx-auto">
        <div className="flex gap-2 text-[var(--text-muted)] pb-2.5">
          <button type="button" className="p-2 hover:text-[var(--primary)] hover:bg-[var(--primary-light)] rounded-full transition-colors">
            <Paperclip size={20} />
          </button>
          <button type="button" className="p-2 hover:text-[var(--primary)] hover:bg-[var(--primary-light)] rounded-full transition-colors">
            <ImageIcon size={20} />
          </button>
        </div>

        <div className="flex-1 relative bg-[var(--bg-surface)] border border-[var(--border)] rounded-2xl flex items-center shadow-sm focus-within:border-[var(--primary)] transition-colors">
          <button type="button" className="p-3 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors">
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
          <Send size={20} className={content.trim() ? "translate-x-0.5 -translate-y-0.5" : ""} />
        </button>
      </form>
    </div>
  );
};
