import { useEffect, useRef } from 'react';
import { useChatStore } from '../../stores/chatStore';
import { MessageBubble } from './MessageBubble';
import { MessageSquareDashed } from 'lucide-react';

export const MessageList = () => {
  const { messages, selectedConv } = useChatStore();
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  if (!selectedConv) return null;

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[var(--bg-deep)]">
      {messages.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-[var(--text-muted)] gap-4 opacity-70">
          <MessageSquareDashed size={48} strokeWidth={1} />
          <p>No messages here yet. Say hi!</p>
        </div>
      ) : (
        <div className="flex flex-col">
          {messages.map((msg, index) => {
            // Add date separators logic here if needed in future
            return <MessageBubble key={msg._id || index} message={msg} />;
          })}
          <div ref={messagesEndRef} />
        </div>
      )}
    </div>
  );
};
