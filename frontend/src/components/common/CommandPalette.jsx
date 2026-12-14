import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Hash,
  MessageSquare,
  Users,
  Activity,
  Sun,
  X,
  Volume2,
  Radio,
  Plus,
  Keyboard,
  Code2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useShallow } from 'zustand/react/shallow';
import { buildWidgetEmbedSnippet } from '../../core/widget/widgetBridge';
import { useUiStore } from '../../stores/uiStore';
import { useChatStore } from '../../stores/chatStore';
import { useGuildStore } from '../../stores/guildStore';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../core/utils/cn';

/**
 * Discord-style `Ctrl+K` Command Palette & Quick Switcher.
 * Enables instant keyboard-navigable jumping across DMs, Guild Channels, and Workspace Actions.
 */
export const CommandPalette = () => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const { user } = useAuth();

  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    setActiveNav,
    toggleTheme,
    toggleDiagnostics,
    setNewChatModalOpen,
    setCreateGuildModalOpen,
    toggleShortcutsModal,
  } = useUiStore(
    useShallow((s) => ({
      commandPaletteOpen: s.commandPaletteOpen,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      setActiveNav: s.setActiveNav,
      toggleTheme: s.toggleTheme,
      toggleDiagnostics: s.toggleDiagnostics,
      setNewChatModalOpen: s.setNewChatModalOpen,
      setCreateGuildModalOpen: s.setCreateGuildModalOpen,
      toggleShortcutsModal: s.toggleShortcutsModal,
    }))
  );

  const { conversations, setSelectedConv } = useChatStore(
    useShallow((s) => ({
      conversations: s.conversations,
      setSelectedConv: s.setSelectedConv,
    }))
  );

  const { guilds, channelsByGuild, selectGuild, selectChannel } = useGuildStore(
    useShallow((s) => ({
      guilds: s.guilds,
      channelsByGuild: s.channelsByGuild,
      selectGuild: s.selectGuild,
      selectChannel: s.selectChannel,
    }))
  );

  const items = useMemo(() => {
    const list = [];

    // Direct message entries
    conversations.forEach((conv) => {
      const other = conv.participants?.find((p) => p._id !== user?._id);
      if (!other) return;
      list.push({
        id: `dm-${conv._id}`,
        group: 'Direct Messages',
        label: `${other.firstName} ${other.lastName} (@${other.username})`,
        icon: MessageSquare,
        action: () => {
          setSelectedConv(conv);
          setActiveNav('dms');
        },
      });
    });

    // Loaded guild channels
    guilds.forEach((g) => {
      const chs = channelsByGuild[g._id] || [];
      chs.forEach((ch) => {
        list.push({
          id: `ch-${ch._id}`,
          group: g.name,
          label: `${ch.name} (${ch.type})`,
          icon: ch.type === 'stage' ? Radio : ch.type === 'voice' ? Volume2 : Hash,
          action: async () => {
            setActiveNav('guild');
            await selectGuild(g._id);
            await selectChannel(ch._id);
          },
        });
      });
    });

    // Global commands
    list.push(
      {
        id: 'cmd-friends',
        group: 'Actions',
        label: 'Open Friends & Discovery Hub',
        icon: Users,
        action: () => setActiveNav('friends'),
      },
      {
        id: 'cmd-new-chat',
        group: 'Actions',
        label: 'Start New Direct Message',
        icon: MessageSquare,
        action: () => setNewChatModalOpen(true),
      },
      {
        id: 'cmd-theme',
        group: 'Actions',
        label: 'Toggle Dark / Light Theme',
        icon: Sun,
        action: () => toggleTheme(),
      },
      {
        id: 'cmd-diag',
        group: 'Actions',
        label: 'Open Diagnostics & Audit Debugger',
        icon: Activity,
        action: () => toggleDiagnostics(),
      },
      {
        id: 'cmd-guild-create',
        group: 'Actions',
        label: 'Create or Join Guild Server',
        icon: Plus,
        action: () => setCreateGuildModalOpen(true),
      },
      {
        id: 'cmd-shortcuts',
        group: 'Actions',
        label: 'View Keyboard Shortcuts (Ctrl+/)',
        icon: Keyboard,
        action: () => toggleShortcutsModal(),
      },
      {
        id: 'cmd-embed-sdk',
        group: 'Actions',
        label: 'Copy Embeddable Widget <script> Snippet',
        icon: Code2,
        action: () => {
          const snippet = buildWidgetEmbedSnippet();
          navigator.clipboard?.writeText(snippet).catch(() => {});
          toast.success('Copied PulseMesh Widget SDK <script> snippet!');
        },
      }
    );

    const q = query.trim().toLowerCase();
    return q
      ? list.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.group.toLowerCase().includes(q)
        )
      : list.slice(0, 12);
  }, [
    conversations,
    guilds,
    channelsByGuild,
    query,
    user?._id,
    setSelectedConv,
    setActiveNav,
    selectGuild,
    selectChannel,
    setNewChatModalOpen,
    setCreateGuildModalOpen,
    toggleTheme,
    toggleDiagnostics,
    toggleShortcutsModal,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, commandPaletteOpen]);

  if (!commandPaletteOpen) return null;

  const close = () => {
    setCommandPaletteOpen(false);
    setQuery('');
  };

  const executeItem = (item) => {
    if (!item) return;
    item.action();
    close();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (items.length ? (idx + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) =>
        items.length ? (idx - 1 + items.length) % items.length : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(items[activeIndex]);
    }
  };

  return (
    <div
      onClick={close}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-20 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in"
      >
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center gap-3">
          <Search size={17} className="text-[var(--primary)] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to a channel, DM, or command..."
            autoFocus
            className="flex-1 bg-transparent border-none focus:outline-none text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={close}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <p className="text-center text-xs text-[var(--text-muted)] py-8">
              No matching channels, DMs, or commands.
            </p>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => executeItem(item)}
                  className={cn(
                    'w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer',
                    idx === activeIndex
                      ? 'bg-[var(--primary)] text-white'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon size={15} className="shrink-0" />
                    <span className="font-medium truncate">{item.label}</span>
                  </span>
                  <span
                    className={cn(
                      'text-[10px] shrink-0',
                      idx === activeIndex
                        ? 'text-blue-100'
                        : 'text-[var(--text-muted)]'
                    )}
                  >
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
