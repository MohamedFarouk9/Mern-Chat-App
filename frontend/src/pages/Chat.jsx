import { lazy, Suspense, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import { MessageCircle, Users, Radio, Sparkles, Search } from 'lucide-react';
import * as messagingApi from '../services/api/messagingApi';
import * as notificationApi from '../services/api/notificationApi';
import { useChatStore } from '../stores/chatStore';
import { useGuildStore } from '../stores/guildStore';
import { useNotificationStore } from '../stores/notificationStore';
import { useUiStore } from '../stores/uiStore';
import { useSocketEvents } from '../hooks/useSocketEvents';
import { WorkspaceRail } from '../components/layout/WorkspaceRail';
import { Sidebar } from '../components/chat/Sidebar';
import { ChatHeader } from '../components/chat/ChatHeader';
import { MessageList } from '../components/chat/MessageList';
import { MessageInput } from '../components/chat/MessageInput';
import { CircuitBreakerBanner } from '../components/common/CircuitBreakerBanner';
import { NetworkStatusBanner } from '../components/common/NetworkStatusBanner';

const FriendsHub = lazy(() =>
  import('../components/social/FriendsHub').then((m) => ({
    default: m.FriendsHub,
  }))
);
const GuildChannelSidebar = lazy(() =>
  import('../components/guilds/GuildChannelSidebar').then((m) => ({
    default: m.GuildChannelSidebar,
  }))
);
const GuildChannelView = lazy(() =>
  import('../components/guilds/GuildChannelView').then((m) => ({
    default: m.GuildChannelView,
  }))
);
const ForumChannelView = lazy(() =>
  import('../components/guilds/ForumChannelView').then((m) => ({
    default: m.ForumChannelView,
  }))
);
const LiveMediaStage = lazy(() =>
  import('../components/live/LiveMediaStage').then((m) => ({
    default: m.LiveMediaStage,
  }))
);
const CommandPalette = lazy(() =>
  import('../components/common/CommandPalette').then((m) => ({
    default: m.CommandPalette,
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
const CreateGuildModal = lazy(() =>
  import('../components/guilds/CreateGuildModal').then((m) => ({
    default: m.CreateGuildModal,
  }))
);
const KeyboardShortcutsModal = lazy(() =>
  import('../components/common/KeyboardShortcutsModal').then((m) => ({
    default: m.KeyboardShortcutsModal,
  }))
);

/**
 * Main Authenticated PulseMesh Workspace Page.
 * Orchestrates DMs, Friends Hub, Discord Guilds/Channels, Live Voice/Video/Stage Rooms,
 * `Ctrl+K` Command Palette, `Ctrl+Shift+D` Diagnostics, and resilience banners.
 */
export const Chat = () => {
  useSocketEvents();

  const { selectedConv, draftRecipient, setConversations, setMessages } =
    useChatStore(
      useShallow((s) => ({
        selectedConv: s.selectedConv,
        draftRecipient: s.draftRecipient,
        setConversations: s.setConversations,
        setMessages: s.setMessages,
      }))
    );

  const { selectedGuildId, channelsByGuild, selectedChannelId } = useGuildStore(
    useShallow((s) => ({
      selectedGuildId: s.selectedGuildId,
      channelsByGuild: s.channelsByGuild,
      selectedChannelId: s.selectedChannelId,
    }))
  );

  const setNotifications = useNotificationStore((s) => s.setNotifications);
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);

  const {
    activeNav,
    setActiveNav,
    setNewChatModalOpen,
    toggleDiagnostics,
    toggleCommandPalette,
    toggleShortcutsModal,
  } = useUiStore(
    useShallow((s) => ({
      activeNav: s.activeNav,
      setActiveNav: s.setActiveNav,
      setNewChatModalOpen: s.setNewChatModalOpen,
      toggleDiagnostics: s.toggleDiagnostics,
      toggleCommandPalette: s.toggleCommandPalette,
      toggleShortcutsModal: s.toggleShortcutsModal,
    }))
  );

  // Global keyboard shortcuts: Ctrl+Shift+D (Diagnostics), Ctrl+K (Quick Switcher), Ctrl+/ (Shortcuts)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleDiagnostics();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleCommandPalette();
      } else if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        toggleShortcutsModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleDiagnostics, toggleCommandPalette, toggleShortcutsModal]);

  const convsQuery = useQuery({
    queryKey: ['conversations'],
    queryFn: messagingApi.getConversations,
  });

  useEffect(() => {
    if (convsQuery.data) {
      setConversations(convsQuery.data);
    }
  }, [convsQuery.data, setConversations]);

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

  const activeGuildChannel = (channelsByGuild[selectedGuildId] || []).find(
    (c) => c._id === selectedChannelId
  );
  const isMediaChannel =
    activeGuildChannel &&
    (activeGuildChannel.type === 'voice' || activeGuildChannel.type === 'stage');
  const isForumChannel = activeGuildChannel?.type === 'forum';
  const hasActiveChat = Boolean(selectedConv || draftRecipient);

  return (
    <div className="flex flex-col h-screen bg-[var(--bg-deep)] overflow-hidden font-sans">
      <NetworkStatusBanner />
      <CircuitBreakerBanner />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <WorkspaceRail />

        {activeNav === 'friends' ? (
          <Suspense fallback={<div className="flex-1 bg-[var(--bg-deep)]" />}>
            <FriendsHub />
          </Suspense>
        ) : activeNav === 'guild' ? (
          <Suspense fallback={<div className="flex-1 bg-[var(--bg-deep)]" />}>
            <GuildChannelSidebar />
            {isMediaChannel ? (
              <LiveMediaStage />
            ) : isForumChannel ? (
              <ForumChannelView />
            ) : (
              <GuildChannelView />
            )}
          </Suspense>
        ) : (
          <>
            <Sidebar isLoading={convsQuery.isLoading} />

            <main className="flex-1 flex flex-col min-w-0 bg-[var(--bg-deep)] relative">
              {hasActiveChat ? (
                <>
                  <ChatHeader />
                  <MessageList isLoading={messagesQuery.isLoading} />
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
                    Pick a direct message, switch to a Guild server on the left,
                    press{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border)] text-xs">
                      Ctrl+K
                    </kbd>{' '}
                    to jump anywhere, or{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border)] text-xs">
                      Ctrl+Shift+D
                    </kbd>{' '}
                    for live diagnostics.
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
                      onClick={() => toggleCommandPalette()}
                      className="btn-secondary flex items-center gap-2 text-xs"
                    >
                      <Search size={15} />
                      Quick Switcher (Ctrl+K)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveNav('friends')}
                      className="btn-secondary flex items-center gap-2 text-xs"
                    >
                      <Users size={15} />
                      Friends Hub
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

      <Suspense fallback={null}>
        <CommandPalette />
        <NewChatModal />
        <CreateGuildModal />
        <KeyboardShortcutsModal />
        <NotificationsDrawer />
        <ProfileModal />
        <LiveStagePreviewModal />
        <DiagnosticsDrawer />
      </Suspense>
    </div>
  );
};
