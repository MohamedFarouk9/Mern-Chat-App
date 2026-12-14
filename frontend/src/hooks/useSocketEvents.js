import { useEffect } from 'react';
import { useSocket } from '../context/SocketContext';
import { useChatStore } from '../stores/chatStore';
import { useNotificationStore } from '../stores/notificationStore';

export const useSocketEvents = () => {
  const { socket, isConnected } = useSocket();
  const {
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
  } = useChatStore();
  const { addNotification } = useNotificationStore();

  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleMessageReceive = (message) => {
      addMessage(message);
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
