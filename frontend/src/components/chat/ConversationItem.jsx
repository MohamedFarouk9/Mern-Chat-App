import { useChatStore } from '../../stores/chatStore';
import { useSocket } from '../../context/SocketContext';

export const ConversationItem = ({ conversation, currentUser }) => {
  const { selectedConv, setSelectedConv, typingUsers, onlineUsers } = useChatStore();
  const { isConnected } = useSocket();

  // Find the other participant
  const otherParticipant = conversation.participants.find(
    (p) => p._id !== currentUser?._id
  );

  const isSelected = selectedConv?._id === conversation._id;
  
  // Check if they are typing in this conversation
  const isTyping = (typingUsers[conversation._id] || []).includes(otherParticipant?._id);
  
  // Basic mock for online status (you'd normally check if otherParticipant._id is in onlineUsers array)
  // For now we'll just show it if socket is generally connected for demo purposes
  const isOnline = isConnected && true; // Replace with actual logic when onlineUsers is populated

  if (!otherParticipant) return null;

  // Generate initials for avatar fallback
  const initials = `${otherParticipant.firstName?.[0] || ''}${otherParticipant.lastName?.[0] || ''}`.toUpperCase();

  return (
    <div
      onClick={() => setSelectedConv(conversation)}
      className={`p-4 cursor-pointer border-b border-[var(--border)] flex items-center gap-3 transition-colors ${
        isSelected ? 'bg-[var(--bg-hover)] border-l-4 border-l-[var(--primary)]' : 'hover:bg-[var(--bg-elevated)] border-l-4 border-l-transparent'
      }`}
    >
      {/* Avatar Container */}
      <div className="relative">
        {otherParticipant.profileImage ? (
          <img
            src={otherParticipant.profileImage}
            alt={otherParticipant.firstName}
            className="w-12 h-12 rounded-full object-cover"
          />
        ) : (
          <div className="w-12 h-12 rounded-full bg-[var(--primary)] flex items-center justify-center text-white font-bold">
            {initials}
          </div>
        )}
        
        {/* Online Indicator */}
        <div className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[var(--bg-surface)] ${isOnline ? 'bg-[var(--online)]' : 'bg-[var(--offline)]'}`}></div>
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-baseline mb-1">
          <h3 className="font-semibold text-sm truncate text-[var(--text-primary)]">
            {otherParticipant.firstName} {otherParticipant.lastName}
          </h3>
          <span className="text-xs text-[var(--text-muted)]">
            {conversation.lastMessage ? new Date(conversation.updatedAt).toLocaleDateString() : ''}
          </span>
        </div>
        
        {isTyping ? (
          <p className="text-xs text-[var(--primary)] font-medium italic">typing...</p>
        ) : (
          <p className={`text-sm truncate ${isSelected ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]'}`}>
            {conversation.lastMessage?.content || 'No messages yet'}
          </p>
        )}
      </div>
    </div>
  );
};
