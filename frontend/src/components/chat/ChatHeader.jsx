import { useChatStore } from '../../stores/chatStore';
import { useAuth } from '../../context/AuthContext';
import { MoreVertical, Phone, Video, Info } from 'lucide-react';

export const ChatHeader = () => {
  const { selectedConv, typingUsers, onlineUsers } = useChatStore();
  const { user } = useAuth();

  if (!selectedConv) return null;

  const otherParticipant = selectedConv.participants.find(
    (p) => p._id !== user?._id
  );

  const isTyping = (typingUsers[selectedConv._id] || []).includes(otherParticipant?._id);
  const isOnline =
    onlineUsers.includes(otherParticipant?._id) || otherParticipant?.status === 'online';
  const initials = `${otherParticipant?.firstName?.[0] || ''}${otherParticipant?.lastName?.[0] || ''}`.toUpperCase();

  return (
    <div className="h-16 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between px-6 shadow-sm z-10">
      <div className="flex items-center gap-4">
        <div className="relative">
          {otherParticipant?.profileImage ? (
            <img
              src={otherParticipant.profileImage}
              alt="Profile"
              className="w-10 h-10 rounded-full object-cover"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-[var(--primary)] flex items-center justify-center text-white font-bold text-sm">
              {initials}
            </div>
          )}
          <div
            className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-card)] ${
              isOnline ? 'bg-[var(--online)]' : 'bg-[var(--offline)]'
            }`}
          />
        </div>

        <div>
          <h2 className="font-semibold text-[var(--text-primary)]">
            {otherParticipant?.firstName} {otherParticipant?.lastName}
          </h2>
          <div className="text-xs h-4">
            {isTyping ? (
              <span className="text-[var(--primary)] flex items-center gap-1">
                typing{' '}
                <span className="typing-dots inline-flex ml-1">
                  <span></span>
                  <span></span>
                  <span></span>
                </span>
              </span>
            ) : (
              <span className={isOnline ? 'text-[var(--online)]' : 'text-[var(--text-muted)]'}>
                {isOnline ? 'Online' : 'Offline'}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 text-[var(--text-secondary)]">
        <button className="p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors">
          <Phone size={18} />
        </button>
        <button className="p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors">
          <Video size={18} />
        </button>
        <div className="w-px h-6 bg-[var(--border)] mx-1"></div>
        <button className="p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors">
          <Info size={18} />
        </button>
        <button className="p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors">
          <MoreVertical size={18} />
        </button>
      </div>
    </div>
  );
};
