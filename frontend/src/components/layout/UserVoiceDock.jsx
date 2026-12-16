import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Mic, MicOff, Headphones, Settings, PhoneOff, Radio } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useGuildStore } from '../../stores/guildStore';
import { useUiStore } from '../../stores/uiStore';
import { UserAvatar } from '../common/UserAvatar';
import { cn } from '../../core/utils/cn';

/**
 * Shared Discord-style Bottom User & Voice Control Dock (DRY + SRP).
 * Synchronizes global microphone mute, deafen, active Voice/Stage connection banner,
 * quick "Return to Stage", and Profile Settings across both DM and Guild sidebars.
 *
 * @returns {import('react').ReactElement}
 */
export const UserVoiceDock = memo(() => {
  const { user } = useAuth();
  const { isConnected } = useSocket();
  const setProfileModalOpen = useUiStore((s) => s.setProfileModalOpen);
  const setActiveNav = useUiStore((s) => s.setActiveNav);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);

  const {
    guilds,
    channelsByGuild,
    activeMediaChannelId,
    micMuted,
    deafened,
    toggleMicMuted,
    toggleDeafened,
    leaveMediaChannel,
    selectGuild,
    selectChannel,
  } = useGuildStore(
    useShallow((s) => ({
      guilds: s.guilds,
      channelsByGuild: s.channelsByGuild,
      activeMediaChannelId: s.activeMediaChannelId,
      micMuted: s.micMuted,
      deafened: s.deafened,
      toggleMicMuted: s.toggleMicMuted,
      toggleDeafened: s.toggleDeafened,
      leaveMediaChannel: s.leaveMediaChannel,
      selectGuild: s.selectGuild,
      selectChannel: s.selectChannel,
    }))
  );

  // Locate active media channel & its owning guild (if user is connected to Voice/Stage)
  let activeMediaInfo = null;
  if (activeMediaChannelId) {
    for (const [gid, chList] of Object.entries(channelsByGuild)) {
      const ch = chList.find((item) => item._id === activeMediaChannelId);
      if (ch) {
        const g = guilds.find((item) => item._id === gid);
        activeMediaInfo = { guild: g, channel: ch };
        break;
      }
    }
  }

  const handleReturnToStage = async () => {
    if (!activeMediaInfo?.channel) return;
    setActiveNav('guild');
    if (activeMediaInfo.guild?._id) {
      await selectGuild(activeMediaInfo.guild._id);
    }
    await selectChannel(activeMediaInfo.channel._id);
    setMobileSidebarOpen(false);
  };

  return (
    <div className="shrink-0 border-t border-[var(--border)] bg-[var(--bg-card)]">
      {/* Live Voice / Stage Session Strip */}
      {activeMediaInfo && (
        <div className="px-3 py-2 border-b border-[var(--border)] bg-emerald-500/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReturnToStage}
            className="min-w-0 text-left flex items-center gap-2 hover:opacity-90 cursor-pointer flex-1"
            title="Return to active Voice / Stage channel"
          >
            <Radio size={14} className="text-emerald-400 animate-pulse shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-emerald-400 truncate">
                {activeMediaInfo.channel.type === 'stage'
                  ? 'Live Stage Connected'
                  : 'Voice Connected'}
              </p>
              <p className="text-[10px] text-[var(--text-muted)] truncate">
                {activeMediaInfo.channel.name}
                {activeMediaInfo.guild ? ` · ${activeMediaInfo.guild.shortName}` : ''}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={leaveMediaChannel}
            title="Disconnect from Voice / Stage"
            className="p-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors cursor-pointer shrink-0"
          >
            <PhoneOff size={14} />
          </button>
        </div>
      )}

      {/* User Identity + Audio Controls */}
      <div className="h-14 px-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          className="flex items-center gap-2.5 min-w-0 text-left hover:bg-[var(--bg-hover)] p-1.5 rounded-lg transition-colors cursor-pointer flex-1"
        >
          <UserAvatar
            src={user?.profileImage}
            firstName={user?.firstName}
            lastName={user?.lastName}
            username={user?.username}
            size="sm"
            showStatus
            isOnline={isConnected}
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="text-[10px] text-[var(--text-muted)] truncate">
              @{user?.username} · {isConnected ? 'Connected' : 'Reconnecting'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-0.5 text-[var(--text-secondary)]">
          <button
            type="button"
            onClick={toggleMicMuted}
            title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
            className={cn(
              'p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer',
              micMuted && 'text-red-400 bg-red-500/10'
            )}
          >
            {micMuted ? <MicOff size={15} /> : <Mic size={15} />}
          </button>
          <button
            type="button"
            onClick={toggleDeafened}
            title={deafened ? 'Undeafen' : 'Deafen'}
            className={cn(
              'p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer',
              deafened && 'text-red-400 bg-red-500/10'
            )}
          >
            <Headphones size={15} />
          </button>
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            title="Profile & Appearance Settings"
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <Settings size={15} />
          </button>
        </div>
      </div>
    </div>
  );
});

UserVoiceDock.displayName = 'UserVoiceDock';
