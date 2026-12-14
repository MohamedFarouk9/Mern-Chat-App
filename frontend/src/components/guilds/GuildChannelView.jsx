import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Hash,
  MessageSquareText,
  Menu,
  Send,
  Users,
  Search,
  Smile,
  X,
} from 'lucide-react';
import { useGuildStore } from '../../stores/guildStore';
import { useUiStore } from '../../stores/uiStore';
import { useAuth } from '../../context/AuthContext';
import { UserAvatar } from '../common/UserAvatar';
import { EmojiPopover } from '../chat/EmojiPopover';
import { cn } from '../../core/utils/cn';

/**
 * Discord-style Guild Text / Forum Channel Canvas.
 * Supports chronological channel feed with auto-scroll, inline message search,
 * emoji insertion, live composer, and a toggleable right-hand Guild Members Roster.
 *
 * @returns {import('react').ReactElement | null}
 */
export const GuildChannelView = () => {
  const [text, setText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [membersOpen, setMembersOpen] = useState(true);

  const feedEndRef = useRef(null);
  const { user } = useAuth();
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);

  const {
    guilds,
    selectedGuildId,
    channelsByGuild,
    membersByGuild,
    selectedChannelId,
    channelMessagesByChannel,
    sendChannelMessage,
  } = useGuildStore(
    useShallow((s) => ({
      guilds: s.guilds,
      selectedGuildId: s.selectedGuildId,
      channelsByGuild: s.channelsByGuild,
      membersByGuild: s.membersByGuild,
      selectedChannelId: s.selectedChannelId,
      channelMessagesByChannel: s.channelMessagesByChannel,
      sendChannelMessage: s.sendChannelMessage,
    }))
  );

  const guild = guilds.find((g) => g._id === selectedGuildId);
  const channel = (channelsByGuild[selectedGuildId] || []).find(
    (c) => c._id === selectedChannelId
  );
  const members = membersByGuild[selectedGuildId] || guild?.members || [];
  const rawMessages = channel
    ? channelMessagesByChannel[channel._id] || []
    : [];

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rawMessages;
    return rawMessages.filter(
      (m) =>
        (m.content || '').toLowerCase().includes(q) ||
        (m.senderName || '').toLowerCase().includes(q)
    );
  }, [rawMessages, searchQuery]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [channel?._id, rawMessages.length]);

  if (!channel) return null;

  const Icon = channel.type === 'forum' ? MessageSquareText : Hash;
  const onlineMembers = members.filter((m) => m.status === 'online');
  const offlineMembers = members.filter((m) => m.status !== 'online');

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setText('');
    setShowEmoji(false);
    await sendChannelMessage({
      channelId: channel._id,
      senderName: `${user?.firstName || 'You'} ${user?.lastName || ''}`.trim(),
      senderHandle: user?.username || 'you',
      content: trimmed,
    });
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[var(--bg-deep)]">
      {/* Header */}
      <header className="border-b border-[var(--border)] bg-[var(--bg-card)] shrink-0">
        <div className="h-16 px-4 md:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] md:hidden cursor-pointer"
            >
              <Menu size={18} />
            </button>
            <Icon size={20} className="text-[var(--text-muted)] shrink-0" />
            <h2 className="font-bold text-sm md:text-base text-[var(--text-primary)] truncate">
              {channel.name}
            </h2>
            {channel.topic && (
              <span className="hidden lg:inline text-xs text-[var(--text-muted)] border-l border-[var(--border)] pl-3 truncate">
                {channel.topic}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) setSearchQuery('');
              }}
              title="Search channel messages"
              className={cn(
                'p-2 rounded-lg transition-colors cursor-pointer',
                searchOpen
                  ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              <Search size={16} />
            </button>
            <button
              type="button"
              onClick={() => setMembersOpen((prev) => !prev)}
              title="Toggle Member Roster"
              className={cn(
                'px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer',
                membersOpen
                  ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
              )}
            >
              <Users size={15} />
              <span>{guild?.memberCount || members.length}</span>
            </button>
          </div>
        </div>

        {searchOpen && (
          <div className="px-4 md:px-6 pb-3 flex items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <Search
                size={14}
                className="absolute left-3 top-2.5 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter messages in #${channel.name}...`}
                autoFocus
                className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-lg py-1.5 pl-9 pr-8 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Channel Body + Optional Members Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0">
          {/* Feed */}
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
            <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)]">
              <div className="w-11 h-11 rounded-2xl bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center mb-2">
                <Icon size={22} />
              </div>
              <h3 className="font-extrabold text-lg text-[var(--text-primary)]">
                Welcome to #{channel.name}!
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {channel.topic || 'Start collaborating with your community.'}
              </p>
            </div>

            {filteredMessages.length === 0 && searchQuery ? (
              <p className="text-center text-xs text-[var(--text-muted)] py-10">
                No messages match "{searchQuery}".
              </p>
            ) : (
              filteredMessages.map((m) => (
                <div
                  key={m._id}
                  className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-[var(--bg-surface)] transition-colors"
                >
                  <UserAvatar
                    firstName={m.senderName}
                    username={m.senderHandle}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-semibold text-sm text-[var(--text-primary)]">
                        {m.senderName}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        @{m.senderHandle} ·{' '}
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--text-secondary)] mt-0.5 break-words whitespace-pre-wrap">
                      {m.content}
                    </p>
                  </div>
                </div>
              ))
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Composer */}
          <div className="px-4 py-3 bg-[var(--bg-card)] border-t border-[var(--border)] shrink-0 relative">
            {showEmoji && (
              <EmojiPopover
                onSelect={(emoji) => setText((prev) => `${prev}${emoji}`)}
              />
            )}
            <form
              onSubmit={handleSend}
              className="flex items-center gap-2.5 max-w-4xl mx-auto"
            >
              <div className="flex-1 flex items-center bg-[var(--bg-surface)] border border-[var(--border)] rounded-2xl focus-within:border-[var(--primary)]">
                <button
                  type="button"
                  onClick={() => setShowEmoji((s) => !s)}
                  title="Insert Emoji"
                  className="p-3 text-[var(--text-muted)] hover:text-[var(--primary)] cursor-pointer"
                >
                  <Smile size={19} />
                </button>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={`Message #${channel.name}...`}
                  className="flex-1 bg-transparent py-3 pr-4 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!text.trim()}
                className="p-3.5 bg-[var(--primary)] text-white rounded-full hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer"
              >
                <Send size={17} />
              </button>
            </form>
          </div>
        </div>

        {/* Toggleable Guild Member Presence Roster */}
        {membersOpen && (
          <aside className="hidden lg:flex w-60 shrink-0 border-l border-[var(--border)] bg-[var(--bg-surface)] flex-col overflow-y-auto p-3 space-y-4">
            {onlineMembers.length > 0 && (
              <div className="space-y-1.5">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Online — {onlineMembers.length}
                </p>
                {onlineMembers.map((m) => (
                  <div
                    key={m._id}
                    className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <UserAvatar
                      firstName={m.name}
                      username={m.handle}
                      size="sm"
                      showStatus
                      isOnline
                      statusBorderClass="border-[var(--bg-surface)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {m.name}
                      </p>
                      <p className="text-[10px] text-[var(--primary)] truncate">
                        {m.role}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {offlineMembers.length > 0 && (
              <div className="space-y-1.5 opacity-70">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Offline — {offlineMembers.length}
                </p>
                {offlineMembers.map((m) => (
                  <div
                    key={m._id}
                    className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl"
                  >
                    <UserAvatar
                      firstName={m.name}
                      username={m.handle}
                      size="sm"
                      showStatus
                      isOnline={false}
                      statusBorderClass="border-[var(--bg-surface)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[var(--text-secondary)] truncate">
                        {m.name}
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)] truncate">
                        {m.role}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
