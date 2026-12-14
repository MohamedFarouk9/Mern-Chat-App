/**
 * Social Forum & Thread Feed Repository Adapter (Adapter + ZSET Ranking Mirror)
 *
 * Supports local stateful sandbox threads ranked via the exact same logarithmic gravity formula
 * (`computeHotScore`) as `forumFeedCache.js`, and switches seamlessly to `/api/forum/*`
 * for persisted 24-hex MongoDB Forum channel IDs when authenticated.
 */

import { appStorage, STORAGE_KEYS } from '../../core/storage/storageAdapter.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Computes logarithmic engagement + time-decay score mirroring backend Redis ZSET scoring.
 *
 * @param {{ upvoteCount?: number, commentCount?: number, createdAt?: string | number | Date }} post
 * @returns {number}
 */
export function computeHotScore({ upvoteCount = 0, commentCount = 0, createdAt }) {
  const ts = createdAt ? new Date(createdAt).getTime() : Date.now();
  const engagement = Math.max(1, upvoteCount + commentCount * 2);
  return Number((Math.log10(engagement) + (ts - 1700000000000) / 45000000).toFixed(6));
}

const SEED_POSTS = {
  'ch-eng-redis': [
    {
      _id: 'fp-1',
      channelId: 'ch-eng-redis',
      title: 'How Redis ZSET + Partial Unique Indexes eliminated duplicate bursts at 4.8k RPS',
      content:
        'Using `ZADD forum:ch:<id>:hot <score> <postId>` lets feed queries read ranked IDs in O(log N) while `partialFilterExpression: { clientMessageId: { $type: "string" } }` makes mobile retry bursts idempotent.',
      tags: ['redis', 'zset', 'architecture'],
      authorName: 'Sara (Staff Eng)',
      authorHandle: 'sara_eng',
      upvoteCount: 24,
      hasUpvoted: false,
      commentCount: 2,
      isPinned: true,
      createdAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
    },
    {
      _id: 'fp-2',
      channelId: 'ch-eng-redis',
      title: 'k6 WebSocket Coalescing Benchmark: 100ms batch windows vs individual frames',
      content:
        'During 25-msg bursts in a single live-stage room, RoomCoalescer collapsed 25 broadcasts into 1 `channel:message-batch` emit, cutting syscall pressure by 96% without delaying quiet rooms.',
      tags: ['k6', 'backpressure', 'websockets'],
      authorName: 'Omar (SRE)',
      authorHandle: 'omar_sre',
      upvoteCount: 15,
      hasUpvoted: true,
      commentCount: 1,
      isPinned: false,
      createdAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
    },
  ],
};

const SEED_COMMENTS = {
  'fp-1': [
    {
      _id: 'fc-1',
      postId: 'fp-1',
      authorName: 'Mohamed Farouk',
      authorHandle: 'mohamed',
      content:
        'Plus checking Redis idempotency look-aside before hitting MongoDB keeps retry bursts essentially zero-DB cost.',
      createdAt: new Date(Date.now() - 3600_000 * 4).toISOString(),
    },
    {
      _id: 'fc-2',
      postId: 'fp-1',
      authorName: 'Alex',
      authorHandle: 'alex_dev',
      content: 'Verified in verify-phase3.mjs — duplicate requests return deduplicated: true cleanly.',
      createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
    },
  ],
  'fp-2': [
    {
      _id: 'fc-3',
      postId: 'fp-2',
      authorName: 'Sara (Staff Eng)',
      authorHandle: 'sara_eng',
      content: 'And maxBatchSize=50 guarantees V8 JSON frames never grow unbounded.',
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
    },
  ],
};

/**
 * Pure local sandbox Forum repository (also tested directly inside Node ESM unit tests).
 */
export function createLocalForumAdapter() {
  /** @type {Record<string, Array<Record<string, any>>>} */
  const postsByChannel = Object.fromEntries(
    Object.entries(SEED_POSTS).map(([cid, list]) => [
      cid,
      list.map((p) => ({ ...p, tags: [...p.tags] })),
    ])
  );

  /** @type {Record<string, Array<Record<string, any>>>} */
  const commentsByPost = Object.fromEntries(
    Object.entries(SEED_COMMENTS).map(([pid, list]) => [
      pid,
      list.map((c) => ({ ...c })),
    ])
  );

  const findPost = (postId) => {
    for (const list of Object.values(postsByChannel)) {
      const hit = list.find((p) => p._id === postId);
      if (hit) return hit;
    }
    return null;
  };

  return {
    async listPosts({ channelId, sort = 'hot', tag = '' }) {
      const raw = postsByChannel[channelId] || [];
      const qTag = String(tag || '').trim().toLowerCase();
      const filtered = qTag
        ? raw.filter((p) => p.tags?.includes(qTag))
        : [...raw];

      filtered.sort((a, b) => {
        if (Boolean(b.isPinned) !== Boolean(a.isPinned)) {
          return Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
        }
        if (sort === 'latest') {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return computeHotScore(b) - computeHotScore(a);
      });

      return filtered.map((p) => ({ ...p }));
    },

    async createPost({ channelId, title, content, tags = [], authorName, authorHandle }) {
      const post = {
        _id: `fp-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        channelId,
        title: String(title || '').trim(),
        content: String(content || '').trim(),
        tags: tags
          .map((t) => String(t).trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 5),
        authorName: authorName || 'You',
        authorHandle: authorHandle || 'you',
        upvoteCount: 1,
        hasUpvoted: true,
        commentCount: 0,
        isPinned: false,
        createdAt: new Date().toISOString(),
      };
      if (!postsByChannel[channelId]) postsByChannel[channelId] = [];
      postsByChannel[channelId].unshift(post);
      commentsByPost[post._id] = [];
      return { ...post };
    },

    async getPostDetail(postId) {
      const post = findPost(postId);
      if (!post) return { post: null, comments: [] };
      return {
        post: { ...post },
        comments: (commentsByPost[postId] || []).map((c) => ({ ...c })),
      };
    },

    async toggleUpvote(postId) {
      const post = findPost(postId);
      if (!post) throw new Error('Forum post not found');
      post.hasUpvoted = !post.hasUpvoted;
      post.upvoteCount = Math.max(0, post.upvoteCount + (post.hasUpvoted ? 1 : -1));
      return {
        postId: post._id,
        upvoteCount: post.upvoteCount,
        hasUpvoted: post.hasUpvoted,
      };
    },

    async addComment({ postId, content, authorName, authorHandle }) {
      const post = findPost(postId);
      if (!post) throw new Error('Forum post not found');
      const comment = {
        _id: `fc-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        postId,
        authorName: authorName || 'You',
        authorHandle: authorHandle || 'you',
        content: String(content || '').trim(),
        createdAt: new Date().toISOString(),
      };
      if (!commentsByPost[postId]) commentsByPost[postId] = [];
      commentsByPost[postId].push(comment);
      post.commentCount += 1;
      return { ...comment };
    },
  };
}

async function getHttpClient() {
  const token = appStorage.get(STORAGE_KEYS.TOKEN);
  if (!token || typeof window === 'undefined') return null;
  const mod = await import('../../api/axios.js');
  return mod.default;
}

/**
 * Hybrid Forum Repository delegating MongoDB 24-hex channel IDs to `/api/forum`
 * while falling back cleanly to `createLocalForumAdapter()` for seeded showcase channels.
 */
export function createHybridForumAdapter() {
  const local = createLocalForumAdapter();

  return {
    async listPosts({ channelId, sort = 'hot', tag = '' }) {
      if (!OBJECT_ID_REGEX.test(String(channelId || ''))) {
        return local.listPosts({ channelId, sort, tag });
      }
      const api = await getHttpClient();
      if (!api) return local.listPosts({ channelId, sort, tag });
      const params = new URLSearchParams({ sort });
      if (tag) params.set('tag', tag);
      const { data } = await api.get(`/api/forum/channels/${channelId}/posts?${params.toString()}`);
      return data.posts || [];
    },

    async createPost({ channelId, title, content, tags = [], authorName, authorHandle }) {
      if (!OBJECT_ID_REGEX.test(String(channelId || ''))) {
        return local.createPost({ channelId, title, content, tags, authorName, authorHandle });
      }
      const api = await getHttpClient();
      if (!api) return local.createPost({ channelId, title, content, tags, authorName, authorHandle });
      const { data } = await api.post(`/api/forum/channels/${channelId}/posts`, {
        title,
        content,
        tags,
        clientPostId: `fp-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      });
      return data.post;
    },

    async getPostDetail(postId) {
      if (!OBJECT_ID_REGEX.test(String(postId || ''))) {
        return local.getPostDetail(postId);
      }
      const api = await getHttpClient();
      if (!api) return local.getPostDetail(postId);
      const { data } = await api.get(`/api/forum/posts/${postId}`);
      return { post: data.post, comments: data.comments || [] };
    },

    async toggleUpvote(postId) {
      if (!OBJECT_ID_REGEX.test(String(postId || ''))) {
        return local.toggleUpvote(postId);
      }
      const api = await getHttpClient();
      if (!api) return local.toggleUpvote(postId);
      const { data } = await api.post(`/api/forum/posts/${postId}/upvote`);
      return data;
    },

    async addComment({ postId, content, authorName, authorHandle }) {
      if (!OBJECT_ID_REGEX.test(String(postId || ''))) {
        return local.addComment({ postId, content, authorName, authorHandle });
      }
      const api = await getHttpClient();
      if (!api) return local.addComment({ postId, content, authorName, authorHandle });
      const { data } = await api.post(`/api/forum/posts/${postId}/comments`, {
        content,
      });
      return data.comment;
    },
  };
}

export const forumAdapter = createHybridForumAdapter();
