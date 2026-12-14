/**
 * Workspace & Guild Repository Adapter (Adapter + Liskov Substitution Principles)
 *
 * Defines a clean async contract (`getGuilds`, `getGuildChannels`, `getGuildMembers`,
 * `getChannelMessages`, `sendChannelMessage`, `createChannel`, `createGuild`, `joinGuildByInvite`)
 * backed by a stateful local sandbox store so Discord-style Guilds, Channels, and Live Stages
 * work immediately on the frontend, and can swap 1-for-1 to Phase 3/4 REST + LiveKit endpoints.
 */

const SEED_GUILDS = [
  {
    _id: 'guild-eng',
    name: 'PulseMesh Engineering',
    shortName: 'PE',
    accent: 'from-indigo-500 to-violet-600',
    memberCount: 42,
    inviteCode: 'PULSEMESH-ENG',
    description: 'Distributed systems, Redis scaling, and WebRTC SFU architecture.',
    members: [
      { _id: 'm-1', name: 'Mohamed Farouk', handle: 'mohamed', role: 'Owner', status: 'online' },
      { _id: 'm-2', name: 'Sara', handle: 'sara_eng', role: 'Staff Eng', status: 'online' },
      { _id: 'm-3', name: 'Omar', handle: 'omar_sre', role: 'SRE', status: 'online' },
      { _id: 'm-4', name: 'Alex', handle: 'alex_dev', role: 'Backend', status: 'online' },
      { _id: 'm-5', name: 'Nour', handle: 'nour_ui', role: 'Frontend', status: 'offline' },
    ],
  },
  {
    _id: 'guild-live',
    name: 'Live Creators Hub',
    shortName: 'LC',
    accent: 'from-emerald-500 to-teal-600',
    memberCount: 128,
    inviteCode: 'CREATORS-LIVE',
    description: 'Community stage streams, screen shares, and live Q&A.',
    members: [
      { _id: 'm-10', name: 'Lina', handle: 'lina_live', role: 'Host', status: 'online' },
      { _id: 'm-11', name: 'Karim', handle: 'karim_mod', role: 'Moderator', status: 'online' },
      { _id: 'm-12', name: 'Youssef', handle: 'youssef_dev', role: 'Speaker', status: 'offline' },
    ],
  },
];

const SEED_CHANNELS = {
  'guild-eng': [
    {
      _id: 'ch-eng-general',
      guildId: 'guild-eng',
      name: 'architecture-general',
      type: 'text',
      topic: 'Modular Monolith, SOLID patterns, and p99 latency targets',
      unread: 2,
    },
    {
      _id: 'ch-eng-redis',
      guildId: 'guild-eng',
      name: 'redis-and-load-tests',
      type: 'forum',
      topic: 'Benchmark logs, k6 runs, and Pub/Sub adapter tuning',
      unread: 0,
    },
    {
      _id: 'ch-eng-voice',
      guildId: 'guild-eng',
      name: 'War Room Voice',
      type: 'voice',
      topic: 'Low-latency WebRTC voice room',
      participants: ['Alex', 'Sara'],
    },
    {
      _id: 'ch-eng-stage',
      guildId: 'guild-eng',
      name: 'System Design Live Stage',
      type: 'stage',
      topic: 'Live 1080p60 screen share & architecture walkthrough',
      participants: ['Mohamed (Host)', 'Omar', 'Lina'],
    },
  ],
  'guild-live': [
    {
      _id: 'ch-live-lounge',
      guildId: 'guild-live',
      name: 'creators-lounge',
      type: 'text',
      topic: 'Hang out before going live on Stage',
      unread: 0,
    },
    {
      _id: 'ch-live-stage',
      guildId: 'guild-live',
      name: 'Main Broadcast Stage',
      type: 'stage',
      topic: 'Live coding & real-time audience chat',
      participants: ['Host', 'Viewer-1', 'Viewer-2'],
    },
    {
      _id: 'ch-live-backstage',
      guildId: 'guild-live',
      name: 'Backstage Voice',
      type: 'voice',
      topic: 'Speaker audio check',
      participants: [],
    },
  ],
};

const SEED_MESSAGES = {
  'ch-eng-general': [
    {
      _id: 'gm-1',
      channelId: 'ch-eng-general',
      senderName: 'Sara (Staff Eng)',
      senderHandle: 'sara_eng',
      content:
        'Redis Pub/Sub adapter + Scoped Presence reduced our connect fan-out from O(N^2) to O(K). Ready for Phase 3 Delta Sync.',
      createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
    },
    {
      _id: 'gm-2',
      channelId: 'ch-eng-general',
      senderName: 'Omar (SRE)',
      senderHandle: 'omar_sre',
      content:
        'HTTP benchmark hit 4,814 RPS with 0% error rate and 15.3ms p95! Open Ctrl+Shift+D anytime to inspect live telemetry.',
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
    },
  ],
  'ch-eng-redis': [
    {
      _id: 'gm-3',
      channelId: 'ch-eng-redis',
      senderName: 'Alex',
      senderHandle: 'alex_dev',
      content:
        'Tip: Keep rate-limit-redis prefixes distinct (rl:general:, rl:auth:, rl:msg:) so normal browsing never triggers auth lockouts.',
      createdAt: new Date(Date.now() - 1800_000).toISOString(),
    },
  ],
  'ch-live-lounge': [
    {
      _id: 'gm-4',
      channelId: 'ch-live-lounge',
      senderName: 'Lina',
      senderHandle: 'lina_live',
      content:
        'Click "Main Broadcast Stage" on the left to test live camera/mic/screen-sharing preview!',
      createdAt: new Date(Date.now() - 900_000).toISOString(),
    },
  ],
};

/**
 * Creates a workspace repository adapter (defaulting to local stateful sandbox).
 * Preserves identical async signatures to the upcoming Phase 3/4 REST endpoints.
 */
export function createLocalWorkspaceAdapter() {
  const guilds = SEED_GUILDS.map((g) => ({ ...g }));
  const channels = Object.fromEntries(
    Object.entries(SEED_CHANNELS).map(([gid, list]) => [
      gid,
      list.map((c) => ({ ...c })),
    ])
  );
  const messages = Object.fromEntries(
    Object.entries(SEED_MESSAGES).map(([cid, list]) => [
      cid,
      list.map((m) => ({ ...m })),
    ])
  );

  return {
    /**
     * Lists workspaces/guilds the current user belongs to.
     * @returns {Promise<Array<object>>}
     */
    async getGuilds() {
      return guilds.map((g) => ({ ...g }));
    },

    /**
     * Lists channels inside a specific guild.
     * @param {string} guildId
     * @returns {Promise<Array<object>>}
     */
    async getGuildChannels(guildId) {
      return (channels[guildId] || []).map((c) => ({ ...c }));
    },

    /**
     * Fetches persisted messages for a guild text/forum/stage channel.
     * @param {string} channelId
     * @returns {Promise<Array<object>>}
     */
    async getChannelMessages(channelId) {
      return (messages[channelId] || []).map((m) => ({ ...m }));
    },

    /**
     * Appends a message to a guild channel and returns the created record.
     * @param {{ channelId: string, senderName: string, senderHandle: string, content: string }} payload
     * @returns {Promise<object>}
     */
    async sendChannelMessage({ channelId, senderName, senderHandle, content }) {
      const msg = {
        _id: `gm-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        channelId,
        senderName,
        senderHandle,
        content,
        createdAt: new Date().toISOString(),
      };
      if (!messages[channelId]) messages[channelId] = [];
      messages[channelId].push(msg);
      return msg;
    },

    /**
     * Creates a new channel inside a guild.
     * @param {{ guildId: string, name: string, type: 'text' | 'voice' | 'stage' | 'forum', topic?: string }} payload
     * @returns {Promise<object>}
     */
    async createChannel({ guildId, name, type, topic = '' }) {
      const normalizedName =
        type === 'text' || type === 'forum'
          ? name.trim().toLowerCase().replace(/\s+/g, '-')
          : name.trim();
      const ch = {
        _id: `ch-${Date.now()}`,
        guildId,
        name: normalizedName,
        type,
        topic: topic || `${type} channel`,
        unread: 0,
        participants: [],
      };
      if (!channels[guildId]) channels[guildId] = [];
      channels[guildId].push(ch);
      return ch;
    },
    /**
     * Creates a new guild server with default `#general` and `Lounge Voice` channels.
     *
     * @param {{ name: string, description?: string, accent?: string }} payload
     * @returns {Promise<{ guild: object, channels: Array<object> }>}
     */
    async createGuild({
      name,
      description = 'Enterprise community workspace.',
      accent = 'from-indigo-500 to-violet-600',
    }) {
      const cleanName = String(name || '').trim();
      if (cleanName.length < 2) {
        throw new Error('Server name must be at least 2 characters');
      }

      const words = cleanName.split(/\s+/).filter(Boolean);
      const shortName =
        words.length >= 2
          ? `${words[0][0]}${words[1][0]}`.toUpperCase()
          : cleanName.slice(0, 2).toUpperCase();

      const id = `guild-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`;
      const inviteCode = `${cleanName
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 6)
        .toUpperCase() || 'PULSE'}-${Math.floor(1000 + Math.random() * 9000)}`;

      const guild = {
        _id: id,
        name: cleanName,
        shortName,
        accent,
        memberCount: 1,
        inviteCode,
        description: description.trim() || 'Enterprise community workspace.',
        members: [
          {
            _id: `owner-${Date.now()}`,
            name: 'You',
            handle: 'owner',
            role: 'Owner',
            status: 'online',
          },
        ],
      };

      const defaultChannels = [
        {
          _id: `ch-${Date.now()}-gen`,
          guildId: id,
          name: 'general',
          type: 'text',
          topic: `General discussion in ${cleanName}`,
          unread: 0,
        },
        {
          _id: `ch-${Date.now()}-voice`,
          guildId: id,
          name: 'Lounge Voice',
          type: 'voice',
          topic: 'Drop-in voice & screen share',
          participants: [],
        },
      ];

      guilds.push(guild);
      channels[id] = defaultChannels;
      return {
        guild: { ...guild },
        channels: defaultChannels.map((c) => ({ ...c })),
      };
    },

    /**
     * Joins an existing guild by invite code, or provisions a preview community for custom codes.
     *
     * @param {string} inviteCode
     * @returns {Promise<{ guild: object, channels: Array<object> }>}
     */
    async joinGuildByInvite(inviteCode) {
      const code = String(inviteCode || '').trim().toUpperCase();
      if (code.length < 4) {
        throw new Error('Invite code must be at least 4 characters');
      }

      const existing = guilds.find((g) => g.inviteCode === code);
      if (existing) {
        return {
          guild: { ...existing },
          channels: (channels[existing._id] || []).map((c) => ({ ...c })),
        };
      }

      return this.createGuild({
        name: `Community ${code}`,
        description: `Joined via invite code ${code}`,
        accent: 'from-sky-500 to-cyan-600',
      });
    },

    /**
     * Fetches the member roster for a guild (online & offline with roles).
     *
     * @param {string} guildId
     * @returns {Promise<Array<object>>}
     */
    async getGuildMembers(guildId) {
      const guild = guilds.find((g) => g._id === guildId);
      return (guild?.members || []).map((m) => ({ ...m }));
    },
  };
}

/** Default workspace adapter instance (swappable in Phase 3/4 via DIP). */
export const workspaceAdapter = createLocalWorkspaceAdapter();
