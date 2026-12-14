import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  MessageSquare,
  Users,
  Radio,
  Bell,
  Sun,
  Moon,
  Activity,
  LogOut,
  Settings,
} from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { useChatStore } from '../../stores/chatStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { cn } from '../../core/utils/cn';

/**
 * Discord-style leftmost vertical navigation rail.
 * Isolates workspace switching (DMs, Friends, Live Stage Preview), Notifications,
 * Theme toggle, Diagnostics Debugger (`Ctrl+Shift+D`), and Profile/Logout controls.
 */
export const WorkspaceRail = memo(() => {
  const { user, logout } = useAuth();
  const { isConnected } = useSocket();
  const unreadNotifs = useNotificationStore((s) => s.unreadCount);
  const unreadDmTotal = useChatStore((s) =>
    Object.values(s.unreadCounts).reduce((acc, n) => acc + n, 0)
  );

  const {
    theme,
    activeNav,
    diagnosticsOpen,
    notificationsOpen,
    toggleTheme,
    setActiveNav,
    setMobileSidebarOpen,
    setNotificationsOpen,
    toggleDiagnostics,
    setProfileModalOpen,
    openLiveStageModal,
  } = useUiStore(
    useShallow((s) => ({
      theme: s.theme,
      activeNav: s.activeNav,
      diagnosticsOpen: s.diagnosticsOpen,
      notificationsOpen: s.notificationsOpen,
      toggleTheme: s.toggleTheme,
      setActiveNav: s.setActiveNav,
      setMobileSidebarOpen: s.setMobileSidebarOpen,
      setNotificationsOpen: s.setNotificationsOpen,
      toggleDiagnostics: s.toggleDiagnostics,
      setProfileModalOpen: s.setProfileModalOpen,
      openLiveStageModal: s.openLiveStageModal,
    }))
  );

  const initials = `${user?.firstName?.[0] || ''}${user?.lastName?.[0] || ''}`.toUpperCase() || 'PM';

  return (
    <aside className="w-[68px] shrink-0 h-full bg-[var(--bg-rail)] border-r border-[var(--border)] flex flex-col items-center py-3 justify-between select-none z-20">
      {/* Top Workspace Icons */}
      <div className="flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveNav('dms');
            setMobileSidebarOpen(true);
          }}
          title="PulseMesh Direct Messages"
          className="w-11 h-11 rounded-2xl bg-[var(--gradient-primary)] text-white font-extrabold text-sm flex items-center justify-center shadow-md hover:rounded-xl transition-all cursor-pointer"
          style={{ background: 'var(--gradient-primary)' }}
        >
          PM
        </button>

        <div className="w-8 h-px bg-[var(--border)] my-0.5" />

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

        {/* Friends & Social Hub */}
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

        {/* Live Stage / Voice Rooms Preview (Phase 4 LiveKit SFU) */}
        <button
          type="button"
          onClick={() => openLiveStageModal('stage')}
          title="Live Voice & Stage Channels (LiveKit SFU Preview)"
          className="w-11 h-11 rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-emerald-500/20 hover:text-emerald-400 flex items-center justify-center transition-all cursor-pointer"
        >
          <Radio size={20} />
        </button>
      </div>

      {/* Bottom Utility Controls */}
      <div className="flex flex-col items-center gap-2">
        {/* Notifications Bell */}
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

        {/* Theme Switch */}
        <button
          type="button"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          className="w-10 h-10 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>

        {/* Diagnostics & Audit Console */}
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

        {/* Profile Settings */}
        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          title="Profile & Settings"
          className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-[var(--border)] hover:border-[var(--primary)] transition-colors cursor-pointer"
        >
          {user?.profileImage ? (
            <img
              src={user.profileImage}
              alt={user.username}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-[var(--primary)] text-white text-xs font-bold flex items-center justify-center">
              {initials}
            </div>
          )}
          <span
            title={isConnected ? 'Socket Connected' : 'Socket Disconnected'}
            className={cn(
              'absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-rail)]',
              isConnected ? 'bg-[var(--online)]' : 'bg-[var(--offline)]'
            )}
          />
        </button>

        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          title="Settings"
          className="w-9 h-9 rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer md:hidden"
        >
          <Settings size={17} />
        </button>

        {/* Logout */}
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
