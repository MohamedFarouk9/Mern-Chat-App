import { lazy, Suspense, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import { MessageCircle, Users, Radio, Sparkles } from 'lucide-react';
import * as messagingApi from '../services/api/messagingApi';
import * as notificationApi from '../services/api/notificationApi';
import { useChatStore } from '../stores/chatStore';
import { useNotificationStore } from '../stores/notificationStore';
import { useUiStore } from '../stores/uiStore';
import { useSocketEvents } from '../hooks/useSocketEvents';
import { WorkspaceRail } from '../components/layout/WorkspaceRail';
import { Sidebar } from '../components/chat/Sidebar';
import { ChatHeader } from '../components/chat/ChatHeader';
import { MessageList } from '../components/chat/MessageList';
import { MessageInput } from '../components/chat/MessageInput';
import { CircuitBreakerBanner } from '../components/common/CircuitBreakerBanner';

// Lazy-load secondary drawers and modals so main chat shell loads lean and fast
const FriendsHub = lazy(() =>
  import('../components/social/FriendsHub').then((m) => ({
    default: m.FriendsHub,
  }))
);
const NewChatModal = lazy(() =>
  import('../components/social/NewChatModal').then((m) => ({
    default: m.NewChatModal,
  }))
);
const ContactInfoDrawer = lazy(() =>
  import('../components/chat/ContactInfoDrawer').then((m) => ({
    default: m.ContactInfoDrawer,
  }))
);
const NotificationsDrawer = lazy(() =>
  import('../components/notifications/NotificationsDrawer').then((m) => ({
    default: m.NotificationsDrawer,
  }))
);
const ProfileModal = lazy(() =>
  import('../components/profile/ProfileModal').then((m) => ({
    default: m.ProfileModal,
  }))
);
const LiveStagePreviewModal = lazy(() =>
  import('../components/live/LiveStagePreviewModal').then((m) => ({
    default: m.LiveStagePreviewModal,
  }))
);
const DiagnosticsDrawer = lazy(() =>
  import('../components/diagnostics/DiagnosticsDrawer').then((m) => ({
    default: m.DiagnosticsDrawer,
  }))
);

/**
 * Main Authenticated PulseMesh Workspace Page.
 * Orchestrates React Query server hydration, real-time Socket.IO events,
 * Discord-style layout rail, virtualized messaging, and lazy-loaded drawers.
 */
export const Chat = () => {
  useSocketEvents();

  const {
    selectedConv,
    draftRecipient,
    setConversations,
    setMessages,
  } = useChatStore(
    useShallow((s) => ({
      selectedConv: s.selectedConv,
      draftRecipient: s.draftRecipient,
      setConversations: s.setConversations,
      setMessages: s.setMessages,
    }))
  );

  const setNotifications = useNotificationStore((s) => s.setNotifications);
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);

  const { activeNav, setActiveNav, setNewChatModalOpen, toggleDiagnostics } =
    useUiStore(
      useShallow((s) => ({
        activeNav: s.activeNav,
        setActiveNav: s.setActiveNav,
        setNewChatModalOpen: s.setNewChatModalOpen,
        toggleDiagnostics: s.toggleDiagnostics,
      }))
    );

  // Keyboard shortcut: Ctrl+Shift+D opens Engineering Diagnostics & Audit Drawer
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleDiagnostics();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleDiagnostics]);

  // Hydrate conversations list via TanStack React Query
  const convsQuery = useQuery({
    queryKey: ['conversations'],
    queryFn: messagingApi.getConversations,
  });

  useEffect(() => {
    if (convsQuery.data) {
      setConversations(convsQuery.data);
    }
  }, [convsQuery.data, setConversations]);

  // Hydrate initial unread notification counter on workspace entry
  const notifsQuery = useQuery({
    queryKey: ['notifications-badge'],
    queryFn: () => notificationApi.getNotifications({ page: 1, limit: 15 }),
  });

  useEffect(() => {
    if (notifsQuery.data) {
      setNotifications(notifsQuery.data.notifications);
      setUnreadCount(notifsQuery.data.unreadCount);
    }
  }, [notifsQuery.data, setNotifications, setUnreadCount]);

  // Fetch cursor-paginated messages & mark conversation read when selection changes
  const messagesQuery = useQuery({
    queryKey: ['messages', selectedConv?._id],
    queryFn: () =>
      messagingApi.getConversationMessages(selectedConv._id, { limit: 50 }),
    enabled: Boolean(selectedConv?._id),
  });

  useEffect(() => {
    if (messagesQuery.data && selectedConv?._id) {
      setMessages(messagesQuery.data.messages, messagesQuery.data.pagination);
      messagingApi.markConversationRead(selectedConv._id).catch(() => {});
    }
  }, [messagesQuery.data, selectedConv?._id, setMessages]);

  const handleRetryFailedMessage = (failedMsg) => {
    window.dispatchEvent(
      new CustomEvent('pulsemesh:retry-message', { detail: failedMsg })
    );
  };

  const hasActiveChat = Boolean(selectedConv || draftRecipient);

  return (
    <div className="flex flex-col h-screen bg-[var(--bg-deep)] overflow-hidden font-sans">
      <CircuitBreakerBanner />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <WorkspaceRail />

        {activeNav === 'friends' ? (
          <Suspense fallback={<div className="flex-1 bg-[var(--bg-deep)]" />}>
            <FriendsHub />
          </Suspense>
        ) : (
          <>
            <Sidebar isLoading={convsQuery.isLoading} />

            <main className="flex-1 flex flex-col min-w-0 bg-[var(--bg-deep)] relative">
              {hasActiveChat ? (
                <>
                  <ChatHeader />
                  <MessageList
                    isLoading={messagesQuery.isLoading}
                    onRetryFailed={handleRetryFailedMessage}
                  />
                  <MessageInput />
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-muted)] p-8 text-center">
                  <div className="w-20 h-20 mb-5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-center shadow-lg">
                    <MessageCircle
                      size={36}
                      className="text-[var(--primary)]"
                    />
                  </div>
                  <h2 className="text-2xl font-extrabold text-[var(--text-primary)] mb-2">
                    Welcome to PulseMesh
                  </h2>
                  <p className="max-w-md text-sm text-[var(--text-secondary)] mb-6">
                    Select a direct message, discover friends, or inspect live
                    system telemetry via{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border)] text-xs">
                      Ctrl+Shift+D
                    </kbd>
                    .
                  </p>

                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setNewChatModalOpen(true)}
                      className="px-4 py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold hover:bg-[var(--primary-hover)] flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Sparkles size={15} />
                      Start New Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveNav('friends')}
                      className="btn-secondary flex items-center gap-2 text-xs"
                    >
                      <Users size={15} />
                      Open Friends Hub
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleDiagnostics()}
                      className="btn-secondary flex items-center gap-2 text-xs"
                    >
                      <Radio size={15} />
                      Diagnostics Console
                    </button>
                  </div>
                </div>
              )}
            </main>

            <Suspense fallback={null}>
              <ContactInfoDrawer />
            </Suspense>
          </>
        )}
      </div>

      {/* Lazy-Loaded Global Modals & Drawers */}
      <Suspense fallback={null}>
        <NewChatModal />
        <NotificationsDrawer />
        <ProfileModal />
        <LiveStagePreviewModal />
        <DiagnosticsDrawer />
      </Suspense>
    </div>
  );
};
