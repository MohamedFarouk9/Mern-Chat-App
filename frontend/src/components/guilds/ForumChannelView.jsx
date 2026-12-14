import { useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Flame,
  Clock,
  MessageSquareText,
  ArrowBigUp,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Send,
  X,
  Menu,
  Tag,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { formatDistanceToNow } from 'date-fns';
import { useGuildStore } from '../../stores/guildStore';
import { useUiStore } from '../../stores/uiStore';
import { useAuth } from '../../context/AuthContext';
import { forumAdapter } from '../../services/api/forumAdapter';
import { UserAvatar } from '../common/UserAvatar';
import { cn } from '../../core/utils/cn';

/**
 * Discord-style Social Forum & Thread Feed Canvas.
 * Supports Redis `ZSET` `Hot` vs `Latest` sorting, tag pills, search, thread creation,
 * live upvotes, and a split-pane Thread Reader + Replies Drawer.
 *
 * @returns {import('react').ReactElement | null}
 */
export const ForumChannelView = () => {
  const { user } = useAuth();
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);

  const { guilds, selectedGuildId, channelsByGuild, selectedChannelId } =
    useGuildStore(
      useShallow((s) => ({
        guilds: s.guilds,
        selectedGuildId: s.selectedGuildId,
        channelsByGuild: s.channelsByGuild,
        selectedChannelId: s.selectedChannelId,
      }))
    );

  const guild = guilds.find((g) => g._id === selectedGuildId);
  const channel = (channelsByGuild[selectedGuildId] || []).find(
    (c) => c._id === selectedChannelId
  );

  const [sort, setSort] = useState('hot'); // 'hot' | 'latest'
  const [selectedTag, setSelectedTag] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);

  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tagsInput, setTagsInput] = useState('');

  const [activePostId, setActivePostId] = useState(null);
  const [activeComments, setActiveComments] = useState([]);
  const [replyText, setReplyText] = useState('');

  const loadFeed = useCallback(async () => {
    if (!channel?._id) return;
    setLoading(true);
    try {
      const list = await forumAdapter.listPosts({
        channelId: channel._id,
        sort,
        tag: selectedTag,
      });
      setPosts(list);
    } catch {
      toast.error('Failed to load forum posts');
    } finally {
      setLoading(false);
    }
  }, [channel?._id, sort, selectedTag]);

  useEffect(() => {
    setActivePostId(null);
    loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!activePostId) {
      setActiveComments([]);
      return;
    }
    forumAdapter
      .getPostDetail(activePostId)
      .then((res) => setActiveComments(res.comments || []))
      .catch(() => {});
  }, [activePostId]);

  const allTags = useMemo(() => {
    const set = new Set();
    posts.forEach((p) => (p.tags || []).forEach((t) => set.add(t)));
    return Array.from(set);
  }, [posts]);

  const visiblePosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(q) ||
        (p.content || '').toLowerCase().includes(q)
    );
  }, [posts, searchQuery]);

  if (!channel) return null;

  const activePost = posts.find((p) => p._id === activePostId) || null;
  const selfName =
    `${user?.firstName || 'You'} ${user?.lastName || ''}`.trim() || 'You';
  const selfHandle = user?.username || 'you';

  const handleCreatePost = async (e) => {
    e.preventDefault();
    if (title.trim().length < 3 || !body.trim()) return;
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      await forumAdapter.createPost({
        channelId: channel._id,
        title: title.trim(),
        content: body.trim(),
        tags,
        authorName: selfName,
        authorHandle: selfHandle,
      });
      setTitle('');
      setBody('');
      setTagsInput('');
      setCreating(false);
      toast.success('Thread posted');
      await loadFeed();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to publish thread');
    }
  };

  const handleUpvote = async (e, postId) => {
    e.stopPropagation();
    try {
      await forumAdapter.toggleUpvote(postId);
      await loadFeed();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Upvote failed');
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || !activePost) return;
    setReplyText('');
    try {
      const comment = await forumAdapter.addComment({
        postId: activePost._id,
        content: trimmed,
        authorName: selfName,
        authorHandle: selfHandle,
      });
      setActiveComments((prev) => [...prev, comment]);
      await loadFeed();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to add reply');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[var(--bg-deep)]">
      {/* Header */}
      <header className="h-16 px-4 md:px-6 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] md:hidden cursor-pointer"
          >
            <Menu size={18} />
          </button>
          <MessageSquareText size={20} className="text-[var(--primary)] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-bold text-sm md:text-base text-[var(--text-primary)] truncate">
              {channel.name}
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] truncate hidden sm:block">
              {guild?.name} · Forum & ZSET Ranked Feed
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="px-3.5 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <Plus size={15} />
          New Post
        </button>
      </header>

      {/* Filter & ZSET Sort Toolbar */}
      <div className="px-4 md:px-6 py-3 border-b border-[var(--border)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSort('hot')}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer',
              sort === 'hot'
                ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border)]'
            )}
          >
            <Flame size={13} />
            Hot (ZSET)
          </button>
          <button
            type="button"
            onClick={() => setSort('latest')}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer',
              sort === 'latest'
                ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border)]'
            )}
          >
            <Clock size={13} />
            Latest
          </button>

          {allTags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedTag((prev) => (prev === t ? '' : t))}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 border cursor-pointer',
                selectedTag === t
                  ? 'bg-[var(--primary-light)] border-[var(--primary)] text-[var(--primary)]'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              <Tag size={11} />#{t}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-56">
          <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search forum posts..."
            className="w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-xl py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
          />
        </div>
      </div>

      {/* Main Content: Post Feed + Optional Thread Reader Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
          {creating && (
            <form
              onSubmit={handleCreatePost}
              className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--primary)]/50 space-y-3 shadow-lg"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                  Start a Discussion Thread
                </h3>
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Thread title (min 3 characters)..."
                required
                minLength={3}
                className="input-field py-2 text-sm"
              />
              <textarea
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Share benchmarks, architecture notes, or questions..."
                required
                className="input-field py-2 text-sm resize-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Tags (comma-separated: redis, k6, webrtc)"
                  className="flex-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold hover:bg-[var(--primary-hover)] cursor-pointer"
                >
                  Publish Thread
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-28 rounded-2xl skeleton" />
              ))}
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="text-center py-16 text-xs text-[var(--text-muted)]">
              No forum threads match your filter yet. Create the first post!
            </div>
          ) : (
            visiblePosts.map((post) => (
              <div
                key={post._id}
                onClick={() => setActivePostId(post._id)}
                className={cn(
                  'p-4 rounded-2xl bg-[var(--bg-card)] border transition-all cursor-pointer flex items-start gap-3.5',
                  activePostId === post._id
                    ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]/40'
                    : 'border-[var(--border)] hover:border-[var(--border-hover)]'
                )}
              >
                {/* Upvote Pill */}
                <button
                  type="button"
                  onClick={(e) => handleUpvote(e, post._id)}
                  className={cn(
                    'flex flex-col items-center justify-center min-w-[44px] py-2 rounded-xl border transition-colors cursor-pointer shrink-0',
                    post.hasUpvoted
                      ? 'bg-[var(--primary-light)] border-[var(--primary)] text-[var(--primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--primary)]'
                  )}
                >
                  <ArrowBigUp size={18} />
                  <span className="text-xs font-bold">{post.upvoteCount || 0}</span>
                </button>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {post.isPinned && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 text-[10px] font-bold flex items-center gap-1">
                        <Pin size={10} /> PINNED
                      </span>
                    )}
                    {(post.tags || []).map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[10px] font-medium text-[var(--text-muted)]"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>

                  <h3 className="font-bold text-sm md:text-base text-[var(--text-primary)] leading-snug">
                    {post.title}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                    {post.content}
                  </p>

                  <div className="flex items-center justify-between pt-1 text-[11px] text-[var(--text-muted)]">
                    <span className="flex items-center gap-1.5">
                      <UserAvatar
                        firstName={post.authorName}
                        username={post.authorHandle}
                        size="sm"
                      />
                      <span className="font-medium text-[var(--text-secondary)]">
                        {post.authorName}
                      </span>
                      {post.createdAt && (
                        <span>
                          ·{' '}
                          {formatDistanceToNow(new Date(post.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      )}
                    </span>

                    <span className="flex items-center gap-1 text-[var(--text-secondary)]">
                      <MessageSquare size={13} />
                      {post.commentCount || 0} replies
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Thread Reader & Comment Drawer */}
        {activePost && (
          <aside className="w-full md:w-96 shrink-0 border-l border-[var(--border)] bg-[var(--bg-surface)] flex flex-col">
            <div className="px-4 py-3 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                Thread Replies ({activeComments.length})
              </span>
              <button
                type="button"
                onClick={() => setActivePostId(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-2">
                <h4 className="font-bold text-sm text-[var(--text-primary)]">
                  {activePost.title}
                </h4>
                <p className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                  {activePost.content}
                </p>
              </div>

              <div className="space-y-3">
                {activeComments.map((c) => (
                  <div
                    key={c._id}
                    className="p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[var(--primary)]">
                        {c.authorName}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        @{c.authorHandle}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-primary)] break-words">
                      {c.content}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleReply}
              className="p-3 border-t border-[var(--border)] bg-[var(--bg-card)] flex gap-2"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply..."
                className="flex-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
              />
              <button
                type="submit"
                disabled={!replyText.trim()}
                className="p-2.5 rounded-xl bg-[var(--primary)] text-white disabled:opacity-50 cursor-pointer"
              >
                <Send size={14} />
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
};
