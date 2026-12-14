import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Hash,
  Volume2,
  Radio,
  MessageSquareText,
  Plus,
  X,
  Users,
  Link2,
  Code2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useGuildStore } from '../../stores/guildStore';
import { useUiStore } from '../../stores/uiStore';
import { buildWidgetEmbedSnippet } from '../../core/widget/widgetBridge';
import { UserVoiceDock } from '../layout/UserVoiceDock';
import { cn } from '../../core/utils/cn';

const CHANNEL_SECTIONS = [
  { type: 'text', label: 'TEXT CHANNELS', icon: Hash },
  { type: 'forum', label: 'FORUM & FEED', icon: MessageSquareText },
  { type: 'voice', label: 'VOICE CHANNELS', icon: Volume2 },
  { type: 'stage', label: 'LIVE STAGES', icon: Radio },
];

/**
 * Discord-style Guild Channel Sidebar grouping channels into Text, Forum, Voice, and Live Stage.
 * Supports creating new channels on the fly and displays live voice/stage participant badges.
 */
export const GuildChannelSidebar = () => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('text');

  const mobileSidebarOpen = useUiStore((s) => s.mobileSidebarOpen);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);

  const {
    guilds,
    selectedGuildId,
    channelsByGuild,
    selectedChannelId,
    activeMediaChannelId,
    selectChannel,
    createChannel,
  } = useGuildStore(
    useShallow((s) => ({
      guilds: s.guilds,
      selectedGuildId: s.selectedGuildId,
      channelsByGuild: s.channelsByGuild,
      selectedChannelId: s.selectedChannelId,
      activeMediaChannelId: s.activeMediaChannelId,
      selectChannel: s.selectChannel,
      createChannel: s.createChannel,
    }))
  );

  const activeGuild = guilds.find((g) => g._id === selectedGuildId);
  const channels = useMemo(
    () => channelsByGuild[selectedGuildId] || [],
    [channelsByGuild, selectedGuildId]
  );

  if (!activeGuild) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await createChannel({
      guildId: activeGuild._id,
      name: newName,
      type: newType,
    });
    setNewName('');
    setCreating(false);
  };

  const handleCopyInvite = async () => {
    const code = activeGuild.inviteCode || 'PULSEMESH';
    try {
      await navigator.clipboard?.writeText(code);
      toast.success(`Invite code copied: ${code}`);
    } catch {
      toast.success(`Server invite code: ${code}`);
    }
  };

  const handleCopyEmbedSnippet = async () => {
    const targetChannelId = selectedChannelId || 'pulsemesh-live-stage';
    const snippet = buildWidgetEmbedSnippet({
      widgetKey: targetChannelId,
      title: activeGuild.name,
    });
    try {
      await navigator.clipboard?.writeText(snippet);
      toast.success('Embeddable <script> Widget SDK snippet copied!');
    } catch {
      toast.success('Embed snippet ready in Widget SDK docs');
    }
  };

  return (
    <>
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
        />
      )}

      <aside
        className={cn(
          'w-72 lg:w-76 shrink-0 h-full bg-[var(--bg-surface)] border-r border-[var(--border)] flex flex-col transition-transform duration-200 z-40',
          'fixed md:static inset-y-0 left-[68px] md:translate-x-0',
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-[130%] md:translate-x-0'
        )}
      >
        {/* Guild Header */}
        <div className="h-16 px-4 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="font-bold text-sm text-[var(--text-primary)] truncate">
              {activeGuild.name}
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Users size={11} />
              {activeGuild.memberCount} members
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopyEmbedSnippet}
              title="Copy Embeddable Widget <script> SDK"
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <Code2 size={16} />
            </button>
            <button
              type="button"
              onClick={handleCopyInvite}
              title={`Copy Invite Code (${activeGuild.inviteCode || 'PULSEMESH'})`}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <Link2 size={16} />
            </button>
            <button
              type="button"
              onClick={() => setCreating((c) => !c)}
              title="Create Channel"
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <Plus size={17} />
            </button>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] md:hidden cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Quick Inline Channel Creator */}
        {creating && (
          <form
            onSubmit={handleCreate}
            className="p-3 border-b border-[var(--border)] bg-[var(--bg-card)] space-y-2"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="new-channel-name"
              autoFocus
              className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
            />
            <div className="flex items-center gap-2">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                className="flex-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                <option value="text">Text (#)</option>
                <option value="forum">Forum</option>
                <option value="voice">Voice</option>
                <option value="stage">Live Stage</option>
              </select>
              <button
                type="submit"
                className="px-3 py-1 rounded-lg bg-[var(--primary)] text-white text-xs font-medium cursor-pointer"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {/* Channel Tree */}
        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          {CHANNEL_SECTIONS.map(({ type, label, icon: Icon }) => {
            const group = channels.filter((c) => c.type === type);
            if (group.length === 0) return null;

            return (
              <div key={type} className="space-y-1">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {label}
                </p>
                {group.map((ch) => {
                  const isActive = selectedChannelId === ch._id;
                  const isInLive = activeMediaChannelId === ch._id;

                  return (
                    <div key={ch._id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          selectChannel(ch._id);
                          setMobileSidebarOpen(false);
                        }}
                        className={cn(
                          'w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-medium transition-colors cursor-pointer',
                          isActive
                            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Icon
                            size={15}
                            className={cn(
                              type === 'stage' && 'text-emerald-400',
                              type === 'voice' && 'text-sky-400',
                              (type === 'text' || type === 'forum') &&
                                'text-[var(--text-muted)]'
                            )}
                          />
                          <span className="truncate">{ch.name}</span>
                        </span>

                        {isInLive && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-bold">
                            LIVE
                          </span>
                        )}
                      </button>

                      {Array.isArray(ch.participants) &&
                        ch.participants.length > 0 && (
                          <div className="pl-7 space-y-1">
                            {ch.participants.map((p) => (
                              <div
                                key={p}
                                className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5"
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                <span className="truncate">{p}</span>
                              </div>
                            ))}
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        <UserVoiceDock />
      </aside>
    </>
  );
};
