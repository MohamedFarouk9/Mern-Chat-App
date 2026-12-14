import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import toast from 'react-hot-toast';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { useChatStore } from '../stores/chatStore';
import { useNotificationStore } from '../stores/notificationStore';

/**
 * Bridges Socket.IO server events into Zustand stores (`chatStore`, `notificationStore`)
 * using `useShallow` selectors and joins/leaves active conversation rooms cleanly.
 *
 * @returns {void}
 */
export const useSocketEvents = () => {
  const { socket, isConnected } = useSocket();
  const { user } = useAuth();

  const {
    selectedConvId,
    addMessage,
    updateMessage,
    markMessageDeleted,
    updateMessageReactions,
    markMessageRead,
    markConversationRead,
    setOnlineUsers,
    updateUserStatus,
    addUserTyping,
    removeUserTyping,
  } = useChatStore(
    useShallow((state) => ({
      selectedConvId: state.selectedConv?._id || null,
      addMessage: state.addMessage,
      updateMessage: state.updateMessage,
      markMessageDeleted: state.markMessageDeleted,
      updateMessageReactions: state.updateMessageReactions,
      markMessageRead: state.markMessageRead,
      markConversationRead: state.markConversationRead,
      setOnlineUsers: state.setOnlineUsers,
      updateUserStatus: state.updateUserStatus,
      addUserTyping: state.addUserTyping,
      removeUserTyping: state.removeUserTyping,
    }))
  );

  const addNotification = useNotificationStore((s) => s.addNotification);

  // Join/leave scoped conversation rooms on selection change
  useEffect(() => {
    if (!socket || !isConnected || !selectedConvId) return;

    socket.emit('conversation:join', { conversationId: selectedConvId });
    return () => {
      socket.emit('conversation:leave', { conversationId: selectedConvId });
    };
  }, [socket, isConnected, selectedConvId]);

  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleMessageReceive = (message) => {
      addMessage(message, user?._id);
    };

    const handleMessageEdited = (message) => {
      updateMessage(message);
    };

    const handleMessageDeleted = ({ messageId }) => {
      markMessageDeleted(messageId);
    };

    const handleMessageReaction = ({ messageId, reactions }) => {
      updateMessageReactions(messageId, reactions);
    };

    const handleMessageRead = ({ messageId }) => {
      markMessageRead(messageId);
    };

    const handleConversationRead = ({ conversationId }) => {
      markConversationRead(conversationId);
    };

    const handleUserTyping = ({ conversationId, userId }) => {
      addUserTyping(conversationId, userId);
    };

    const handleUserStoppedTyping = ({ conversationId, userId }) => {
      removeUserTyping(conversationId, userId);
    };

    const handleOnlineUsersList = (users) => {
      setOnlineUsers(users || []);
    };

    const handleUserStatusChanged = ({ userId, status }) => {
      updateUserStatus(userId, status);
    };

    const handleNewNotification = (notification) => {
      addNotification(notification);
      if (notification?.type === 'friend_request') {
        toast.success(notification.content || 'New friend request received');
      }
    };

    socket.on('message:receive', handleMessageReceive);
    socket.on('message:edited', handleMessageEdited);
    socket.on('message:deleted', handleMessageDeleted);
    socket.on('message:reaction', handleMessageReaction);
    socket.on('message:read', handleMessageRead);
    socket.on('conversation:read', handleConversationRead);
    socket.on('user:typing', handleUserTyping);
    socket.on('user:stopped-typing', handleUserStoppedTyping);
    socket.on('users:online', handleOnlineUsersList);
    socket.on('user:status-changed', handleUserStatusChanged);
    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.off('message:receive', handleMessageReceive);
      socket.off('message:edited', handleMessageEdited);
      socket.off('message:deleted', handleMessageDeleted);
      socket.off('message:reaction', handleMessageReaction);
      socket.off('message:read', handleMessageRead);
      socket.off('conversation:read', handleConversationRead);
      socket.off('user:typing', handleUserTyping);
      socket.off('user:stopped-typing', handleUserStoppedTyping);
      socket.off('users:online', handleOnlineUsersList);
      socket.off('user:status-changed', handleUserStatusChanged);
      socket.off('notification:new', handleNewNotification);
    };
  }, [
    socket,
    isConnected,
    user?._id,
    addMessage,
    updateMessage,
    markMessageDeleted,
    updateMessageReactions,
    markMessageRead,
    markConversationRead,
    setOnlineUsers,
    updateUserStatus,
    addUserTyping,
    removeUserTyping,
    addNotification,
  ]);
};
