import { create } from 'zustand';
import { workspaceAdapter } from '../services/api/workspaceAdapter';

/**
 * Guild, Channel & Live Media Room Store (Zustand)
 * Manages Discord-style server navigation, channel message feeds, and active WebRTC/LiveKit room controls.
 */
export const useGuildStore = create((set, get) => ({
  guilds: [],
  selectedGuildId: null,
  channelsByGuild: {},
  membersByGuild: {},
  selectedChannelId: null,
  channelMessagesByChannel: {},

  // Active Voice/Video/Stage room state
  activeMediaChannelId: null,
  micMuted: false,
  deafened: false,
  camEnabled: false,
  screenSharing: false,

  /** Hydrates guild list from `workspaceAdapter`. */
  loadGuilds: async () => {
    const guilds = await workspaceAdapter.getGuilds();
    set({ guilds });
    return guilds;
  },

  /** Selects a guild, loads its channels & member roster if needed, and focuses its first channel. */
  selectGuild: async (guildId) => {
    set({ selectedGuildId: guildId });
    let list = get().channelsByGuild[guildId];
    if (!list) {
      list = await workspaceAdapter.getGuildChannels(guildId);
      set((s) => ({
        channelsByGuild: { ...s.channelsByGuild, [guildId]: list },
      }));
    }

    if (!get().membersByGuild[guildId]) {
      const members = await workspaceAdapter.getGuildMembers(guildId);
      set((s) => ({
        membersByGuild: { ...s.membersByGuild, [guildId]: members },
      }));
    }

    const currentSelected = get().selectedChannelId;
    const belongsToGuild = list.some((c) => c._id === currentSelected);
    if (!belongsToGuild && list.length > 0) {
      await get().selectChannel(list[0]._id);
    }
  },

  /** Creates a new guild server, stores default channels/members, and focuses it. */
  createGuild: async ({ name, description, accent }) => {
    const { guild, channels } = await workspaceAdapter.createGuild({
      name,
      description,
      accent,
    });
    set((s) => ({
      guilds: [...s.guilds, guild],
      channelsByGuild: { ...s.channelsByGuild, [guild._id]: channels },
      membersByGuild: { ...s.membersByGuild, [guild._id]: guild.members || [] },
      selectedGuildId: guild._id,
      selectedChannelId: channels[0]?._id || null,
    }));
    return guild;
  },

  /** Joins a guild using an invite code and focuses it. */
  joinGuildByInvite: async (code) => {
    const { guild, channels } = await workspaceAdapter.joinGuildByInvite(code);
    set((s) => {
      const exists = s.guilds.some((g) => g._id === guild._id);
      return {
        guilds: exists ? s.guilds : [...s.guilds, guild],
        channelsByGuild: { ...s.channelsByGuild, [guild._id]: channels },
        membersByGuild: {
          ...s.membersByGuild,
          [guild._id]: guild.members || s.membersByGuild[guild._id] || [],
        },
        selectedGuildId: guild._id,
        selectedChannelId: channels[0]?._id || null,
      };
    });
    return guild;
  },

  /** Selects a channel (text/forum loads messages; voice/stage opens LiveMediaStage). */
  selectChannel: async (channelId) => {
    const state = get();
    const guildId = state.selectedGuildId;
    const guildChannels = state.channelsByGuild[guildId] || [];
    const target = guildChannels.find((c) => c._id === channelId);

    set({ selectedChannelId: channelId });

    if (target && (target.type === 'voice' || target.type === 'stage')) {
      set({ activeMediaChannelId: channelId });
    }

    if (!state.channelMessagesByChannel[channelId]) {
      const msgs = await workspaceAdapter.getChannelMessages(channelId);
      set((s) => ({
        channelMessagesByChannel: {
          ...s.channelMessagesByChannel,
          [channelId]: msgs,
        },
      }));
    }
  },

  /** Creates a new channel inside the active guild. */
  createChannel: async ({ guildId, name, type }) => {
    const ch = await workspaceAdapter.createChannel({ guildId, name, type });
    set((s) => ({
      channelsByGuild: {
        ...s.channelsByGuild,
        [guildId]: [...(s.channelsByGuild[guildId] || []), ch],
      },
    }));
    await get().selectChannel(ch._id);
    return ch;
  },

  /** Sends a message inside a guild text/forum/stage chat channel. */
  sendChannelMessage: async ({ channelId, senderName, senderHandle, content }) => {
    const msg = await workspaceAdapter.sendChannelMessage({
      channelId,
      senderName,
      senderHandle,
      content,
    });
    set((s) => ({
      channelMessagesByChannel: {
        ...s.channelMessagesByChannel,
        [channelId]: [...(s.channelMessagesByChannel[channelId] || []), msg],
      },
    }));
    return msg;
  },

  /** Leaves the active voice/stage media room and resets media toggles. */
  leaveMediaChannel: () =>
    set({
      activeMediaChannelId: null,
      camEnabled: false,
      screenSharing: false,
    }),

  toggleMicMuted: () => set((s) => ({ micMuted: !s.micMuted })),
  toggleDeafened: () => set((s) => ({ deafened: !s.deafened })),
  setCamEnabled: (camEnabled) => set({ camEnabled }),
  setScreenSharing: (screenSharing) => set({ screenSharing }),
}));
