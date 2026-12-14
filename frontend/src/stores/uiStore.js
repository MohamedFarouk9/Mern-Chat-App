import { create } from 'zustand';

/**
 * Resolves initial UI theme from localStorage and applies it to `document.documentElement`.
 * @returns {'dark' | 'light'}
 */
function getInitialTheme() {
  const saved =
    typeof window !== 'undefined' ? localStorage.getItem('pulsemesh-theme') : null;
  const theme = saved === 'light' ? 'light' : 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
  return theme;
}

/**
 * Client UI State Store (ISP: isolated from server/domain chat data).
 * Manages workspace navigation, theme preference, active composer modes, and drawers/modals.
 */
export const useUiStore = create((set) => ({
  theme: getInitialTheme(),
  activeNav: 'dms', // 'dms' | 'friends'
  mobileSidebarOpen: false,
  contactDrawerOpen: false,
  notificationsOpen: false,
  diagnosticsOpen: false,
  profileModalOpen: false,
  newChatModalOpen: false,
  liveStageModalOpen: false,
  liveStageMode: 'voice', // 'voice' | 'video' | 'stage'
  replyingTo: null,
  editingMessage: null,
  chatSearchOpen: false,
  chatSearchQuery: '',

  /** Toggles between Dark and Light themes and persists preference. */
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('pulsemesh-theme', next);
      document.documentElement.dataset.theme = next;
      return { theme: next };
    }),

  /** Sets explicit theme ('dark' | 'light'). */
  setTheme: (theme) => {
    localStorage.setItem('pulsemesh-theme', theme);
    document.documentElement.dataset.theme = theme;
    set({ theme });
  },

  setActiveNav: (activeNav) => set({ activeNav }),
  setMobileSidebarOpen: (mobileSidebarOpen) => set({ mobileSidebarOpen }),
  setContactDrawerOpen: (contactDrawerOpen) => set({ contactDrawerOpen }),
  setNotificationsOpen: (notificationsOpen) => set({ notificationsOpen }),
  setDiagnosticsOpen: (diagnosticsOpen) => set({ diagnosticsOpen }),
  toggleDiagnostics: () => set((s) => ({ diagnosticsOpen: !s.diagnosticsOpen })),
  setProfileModalOpen: (profileModalOpen) => set({ profileModalOpen }),
  setNewChatModalOpen: (newChatModalOpen) => set({ newChatModalOpen }),
  openLiveStageModal: (liveStageMode = 'voice') =>
    set({ liveStageModalOpen: true, liveStageMode }),
  closeLiveStageModal: () => set({ liveStageModalOpen: false }),
  setReplyingTo: (replyingTo) => set({ replyingTo, editingMessage: null }),
  setEditingMessage: (editingMessage) => set({ editingMessage, replyingTo: null }),
  clearComposerContext: () => set({ replyingTo: null, editingMessage: null }),
  toggleChatSearch: () =>
    set((s) => ({
      chatSearchOpen: !s.chatSearchOpen,
      chatSearchQuery: s.chatSearchOpen ? '' : s.chatSearchQuery,
    })),
  setChatSearchQuery: (chatSearchQuery) => set({ chatSearchQuery }),
}));
