import { create } from 'zustand';
import { appStorage, STORAGE_KEYS } from '../core/storage/storageAdapter';

/**
 * Resolves initial UI theme via `appStorage` and applies it to `document.documentElement`.
 * @returns {'dark' | 'light'}
 */
function getInitialTheme() {
  const saved = appStorage.get(STORAGE_KEYS.THEME);
  const theme = saved === 'light' ? 'light' : 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
  return theme;
}

/**
 * Resolves initial compact message density preference via `appStorage`.
 * @returns {boolean}
 */
function getInitialCompactMode() {
  return appStorage.get(STORAGE_KEYS.COMPACT_MODE) === 'true';
}

/**
 * Client UI State Store (ISP: isolated from server/domain chat data).
 * Manages workspace navigation (`dms` | `friends` | `guild`), theme & density preferences,
 * command palette (`Ctrl+K`), keyboard shortcuts (`Ctrl+/`), composer modes, and drawers/modals.
 */
export const useUiStore = create((set) => ({
  theme: getInitialTheme(),
  compactMode: getInitialCompactMode(),
  activeNav: 'dms', // 'dms' | 'friends' | 'guild'
  mobileSidebarOpen: false,
  contactDrawerOpen: false,
  notificationsOpen: false,
  diagnosticsOpen: false,
  commandPaletteOpen: false,
  shortcutsModalOpen: false,
  createGuildModalOpen: false,
  profileModalOpen: false,
  newChatModalOpen: false,
  liveStageModalOpen: false,
  liveStageMode: 'voice',
  replyingTo: null,
  editingMessage: null,
  chatSearchOpen: false,
  chatSearchQuery: '',

  /** Toggles between Dark and Light themes and persists preference. */
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      appStorage.set(STORAGE_KEYS.THEME, next);
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = next;
      }
      return { theme: next };
    }),

  /** Sets explicit theme ('dark' | 'light'). */
  setTheme: (theme) => {
    appStorage.set(STORAGE_KEYS.THEME, theme);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = theme;
    }
    set({ theme });
  },

  /** Toggles compact message bubble density and persists via `appStorage`. */
  toggleCompactMode: () =>
    set((state) => {
      const next = !state.compactMode;
      appStorage.set(STORAGE_KEYS.COMPACT_MODE, String(next));
      return { compactMode: next };
    }),

  setActiveNav: (activeNav) => set({ activeNav }),
  setMobileSidebarOpen: (mobileSidebarOpen) => set({ mobileSidebarOpen }),
  setContactDrawerOpen: (contactDrawerOpen) => set({ contactDrawerOpen }),
  setNotificationsOpen: (notificationsOpen) => set({ notificationsOpen }),
  setDiagnosticsOpen: (diagnosticsOpen) => set({ diagnosticsOpen }),
  toggleDiagnostics: () => set((s) => ({ diagnosticsOpen: !s.diagnosticsOpen })),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  toggleCommandPalette: () =>
    set((s) => ({ commandPaletteOpen: !s.commandPaletteOpen })),
  setShortcutsModalOpen: (shortcutsModalOpen) => set({ shortcutsModalOpen }),
  toggleShortcutsModal: () =>
    set((s) => ({ shortcutsModalOpen: !s.shortcutsModalOpen })),
  setCreateGuildModalOpen: (createGuildModalOpen) =>
    set({ createGuildModalOpen }),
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
