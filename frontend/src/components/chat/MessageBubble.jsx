import { useAuth } from '../../context/AuthContext';
import { Check, CheckCheck } from 'lucide-react';

export const MessageBubble = ({ message }) => {
  const { user } = useAuth();
  
  const isMine = message.senderId?._id === user?._id || message.senderId === user?._id;
  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className={`flex w-full mb-4 ${isMine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[70%] group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
        <div 
          className={`px-4 py-2.5 rounded-2xl relative ${
            isMine 
              ? 'bg-[var(--primary)] text-white rounded-br-sm' 
              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] rounded-bl-sm border border-[var(--border)]'
          }`}
          style={{ boxShadow: isMine ? 'var(--shadow-glow)' : 'var(--shadow-sm)' }}
        >
          <p className="text-[15px] leading-relaxed break-words whitespace-pre-wrap">{message.content}</p>
          
          <div className={`flex items-center gap-1.5 mt-1 text-[11px] ${isMine ? 'text-blue-100 justify-end' : 'text-[var(--text-muted)]'}`}>
            <span>{time}</span>
            {isMine && (
              <span className="flex items-center">
                {message.isRead ? (
                  <CheckCheck size={14} className="text-blue-200" />
                ) : (
                  <Check size={14} className="opacity-70" />
                )}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
