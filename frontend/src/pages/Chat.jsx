import { useEffect } from 'react';
import api from '../api/axios';
import { useChatStore } from '../stores/chatStore';
import { useSocketEvents } from '../hooks/useSocketEvents';
import { Sidebar } from '../components/chat/Sidebar';
import { ChatHeader } from '../components/chat/ChatHeader';
import { MessageList } from '../components/chat/MessageList';
import { MessageInput } from '../components/chat/MessageInput';

export const Chat = () => {
  // Initialize socket listeners
  useSocketEvents();
  
  const { setConversations, selectedConv, setMessages } = useChatStore();

  // Load conversations on mount
  useEffect(() => {
    const fetchConversations = async () => {
      try {
        const res = await api.get('/api/message/conversations');
        setConversations(res.data.conversations);
      } catch (error) {
        console.error('Failed to load conversations:', error);
      }
    };
    fetchConversations();
  }, [setConversations]);

  // Load messages when conversation changes
  useEffect(() => {
    if (!selectedConv) return;
    
    const fetchMessages = async () => {
      try {
        const res = await api.get(`/api/message/conversation/${selectedConv._id}`);
        setMessages(res.data.messages);
      } catch (error) {
        console.error('Failed to load messages:', error);
      }
    };
    fetchMessages();
  }, [selectedConv, setMessages]);

  return (
    <div className="flex h-screen bg-[var(--bg-deep)] overflow-hidden font-sans">
      <Sidebar />
      
      <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-deep)] relative">
        {selectedConv ? (
          <>
            <ChatHeader />
            <MessageList />
            <MessageInput />
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-muted)] p-8 text-center bg-[var(--bg-deep)]">
            <div className="w-24 h-24 mb-6 rounded-full bg-[var(--bg-surface)] flex items-center justify-center shadow-inner">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--primary)] opacity-80">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-[var(--text-primary)] mb-2">Welcome to ChatFlow</h2>
            <p className="max-w-md">Select a conversation from the sidebar to start messaging, or click the + button to start a new chat with a friend.</p>
          </div>
        )}
      </div>
    </div>
  );
};