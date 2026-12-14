import { memo, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  MessageSquare,
  Users,
  Bell,
  Sun,
  Moon,
  Activity,
  LogOut,
  Search,
  Plus,
  Keyboard,
} from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { useChatStore } from '../../stores/chatStore';
import { useGuildStore } from '../../stores/guildStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { UserAvatar } from '../common/UserAvatar';
import { cn } from '../../core/utils/cn';

/**
 * Discord-style leftmost vertical workspace rail.
 * Displays Direct Messages, Friends Hub, Guild Server Switcher, `Ctrl+K` Quick Switcher,
 * Notifications, Theme toggle, Diagnostics (`Ctrl+Shift+D`), and Profile/Logout controls.
 */
export const WorkspaceRail = memo(() => {
  const { user, logout } = useAuth();
  const { isConnected } = useSocket();
  const unreadNotifs = useNotificationStore((s) => s.unreadCount);
  const unreadDmTotal = useChatStore((s) =>
    Object.values(s.unreadCounts).reduce((acc, n) => acc + n, 0)
  );

  const { guilds, selectedGuildId, loadGuilds, selectGuild } = useGuildStore(
    useShallow((s) => ({
      guilds: s.guilds,
      selectedGuildId: s.selectedGuildId,
      loadGuilds: s.loadGuilds,
      selectGuild: s.selectGuild,
    }))
  );

  useEffect(() => {
    loadGuilds();
  }, [loadGuilds]);

  const {
    theme,
    activeNav,
    diagnosticsOpen,
    notificationsOpen,
    shortcutsModalOpen,
    toggleTheme,
    setActiveNav,
    setMobileSidebarOpen,
    setNotificationsOpen,
    toggleDiagnostics,
    setCommandPaletteOpen,
    setCreateGuildModalOpen,
    toggleShortcutsModal,
    setProfileModalOpen,
  } = useUiStore(
    useShallow((s) => ({
      theme: s.theme,
      activeNav: s.activeNav,
      diagnosticsOpen: s.diagnosticsOpen,
      notificationsOpen: s.notificationsOpen,
      shortcutsModalOpen: s.shortcutsModalOpen,
      toggleTheme: s.toggleTheme,
      setActiveNav: s.setActiveNav,
      setMobileSidebarOpen: s.setMobileSidebarOpen,
      setNotificationsOpen: s.setNotificationsOpen,
      toggleDiagnostics: s.toggleDiagnostics,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      setCreateGuildModalOpen: s.setCreateGuildModalOpen,
      toggleShortcutsModal: s.toggleShortcutsModal,
      setProfileModalOpen: s.setProfileModalOpen,
    }))
  );

  return (
    <aside className="w-[68px] shrink-0 h-full bg-[var(--bg-rail)] border-r border-[var(--border)] flex flex-col items-center py-3 justify-between select-none z-20">
      {/* Top Workspace & Guild Icons */}
      <div className="flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveNav('dms');
            setMobileSidebarOpen(true);
          }}
          title="PulseMesh Home"
          className="w-11 h-11 rounded-2xl text-white font-extrabold text-sm flex items-center justify-center shadow-md hover:rounded-xl transition-all cursor-pointer"
          style={{ background: 'var(--gradient-primary)' }}
        >
          PM
        </button>

        {/* Direct Messages */}
        <button
          type="button"
          onClick={() => {
            setActiveNav('dms');
            setMobileSidebarOpen(true);
          }}
          title="Direct Messages"
          className={cn(
            'relative w-11 h-11 rounded-2xl flex items-center justify-center transition-all cursor-pointer',
            activeNav === 'dms'
              ? 'bg-[var(--primary)] text-white rounded-xl shadow-md'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <MessageSquare size={20} />
          {unreadDmTotal > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--danger)] text-white text-[10px] font-bold flex items-center justify-center">
              {unreadDmTotal > 99 ? '99+' : unreadDmTotal}
            </span>
          )}
        </button>

        {/* Friends & Network */}
        <button
          type="button"
          onClick={() => setActiveNav('friends')}
          title="Friends & Discovery"
          className={cn(
            'w-11 h-11 rounded-2xl flex items-center justify-center transition-all cursor-pointer',
            activeNav === 'friends'
              ? 'bg-[var(--primary)] text-white rounded-xl shadow-md'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <Users size={20} />
        </button>

        <div className="w-8 h-px bg-[var(--border)] my-0.5" />

        {/* Discord Guild Servers */}
        {guilds.map((guild) => {
          const isActive =
            activeNav === 'guild' && selectedGuildId === guild._id;
          return (
            <button
              key={guild._id}
              type="button"
              onClick={async () => {
                setActiveNav('guild');
                await selectGuild(guild._id);
                setMobileSidebarOpen(true);
              }}
              title={guild.name}
              className={cn(
                'w-11 h-11 rounded-2xl text-xs font-extrabold flex items-center justify-center transition-all cursor-pointer relative',
                isActive
                  ? `bg-gradient-to-br ${guild.accent} text-white rounded-xl shadow-md ring-2 ring-white/30`
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] hover:rounded-xl'
              )}
            >
              {guild.shortName}
            </button>
          );
        })}

        {/* Create or Join Server */}
        <button
          type="button"
          onClick={() => setCreateGuildModalOpen(true)}
          title="Create or Join Server"
          className="w-11 h-11 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] text-emerald-400 hover:bg-emerald-500/15 hover:border-emerald-500/50 hover:rounded-xl flex items-center justify-center transition-all cursor-pointer"
        >
          <Plus size={19} />
        </button>
      </div>

      {/* Bottom Utility Controls */}
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="Quick Switcher (Ctrl+K)"
          className="w-10 h-10 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Search size={18} />
        </button>

        <button
          type="button"
          onClick={toggleShortcutsModal}
          title="Keyboard Shortcuts (Ctrl+/)"
          className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer',
            shortcutsModalOpen
              ? 'bg-[var(--primary-light)] text-[var(--primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <Keyboard size={18} />
        </button>

        <button
          type="button"
          onClick={() => setNotificationsOpen(!notificationsOpen)}
          title="Notifications"
          className={cn(
            'relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer',
            notificationsOpen
              ? 'bg-[var(--primary-light)] text-[var(--primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <Bell size={19} />
          {unreadNotifs > 0 && (
            <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--danger)] text-white text-[10px] font-bold flex items-center justify-center">
              {unreadNotifs > 9 ? '9+' : unreadNotifs}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          className="w-10 h-10 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>

        <button
          type="button"
          onClick={toggleDiagnostics}
          title="Engineering Diagnostics & Audit Log (Ctrl+Shift+D)"
          className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer',
            diagnosticsOpen
              ? 'bg-[var(--primary-light)] text-[var(--primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <Activity size={19} />
        </button>

        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          title="Profile & Settings"
          className="rounded-full border-2 border-[var(--border)] hover:border-[var(--primary)] transition-colors cursor-pointer"
        >
          <UserAvatar
            src={user?.profileImage}
            firstName={user?.firstName}
            lastName={user?.lastName}
            username={user?.username}
            size="sm"
            showStatus
            isOnline={isConnected}
            statusBorderClass="border-[var(--bg-rail)]"
          />
        </button>

        <button
          type="button"
          onClick={logout}
          title="Log Out"
          className="w-10 h-10 rounded-xl text-[var(--text-muted)] hover:bg-red-500/15 hover:text-red-400 flex items-center justify-center transition-colors cursor-pointer"
        >
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
});

WorkspaceRail.displayName = 'WorkspaceRail';
