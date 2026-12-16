import { useState } from 'react';
import { X, Plus, Ticket, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { useGuildStore } from '../../stores/guildStore';
import { useUiStore } from '../../stores/uiStore';
import { cn } from '../../core/utils/cn';

const ACCENT_OPTIONS = [
  { label: 'Indigo', value: 'from-indigo-500 to-violet-600' },
  { label: 'Emerald', value: 'from-emerald-500 to-teal-600' },
  { label: 'Rose', value: 'from-rose-500 to-pink-600' },
  { label: 'Amber', value: 'from-amber-500 to-orange-600' },
  { label: 'Cyan', value: 'from-sky-500 to-cyan-600' },
];

const DEMO_INVITES = ['PULSEMESH-ENG', 'CREATORS-LIVE'];

/**
 * Discord-style Guild Server Modal allowing users to Create a new server
 * (with theme accent & default channels) or Join an existing server via Invite Code.
 *
 * @returns {import('react').ReactElement | null}
 */
export const CreateGuildModal = () => {
  const [tab, setTab] = useState('create'); // 'create' | 'join'
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accent, setAccent] = useState(ACCENT_OPTIONS[0].value);
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const open = useUiStore((s) => s.createGuildModalOpen);
  const setOpen = useUiStore((s) => s.setCreateGuildModalOpen);
  const setActiveNav = useUiStore((s) => s.setActiveNav);
  const createGuild = useGuildStore((s) => s.createGuild);
  const joinGuildByInvite = useGuildStore((s) => s.joinGuildByInvite);

  if (!open) return null;

  const close = () => {
    setOpen(false);
    setName('');
    setDescription('');
    setInviteCode('');
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    try {
      setSubmitting(true);
      const guild = await createGuild({ name, description, accent });
      setActiveNav('guild');
      toast.success(`Server "${guild.name}" created (Invite: ${guild.inviteCode})`);
      close();
    } catch (error) {
      toast.error(error?.message || 'Could not create server');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!inviteCode.trim() || submitting) return;
    try {
      setSubmitting(true);
      const guild = await joinGuildByInvite(inviteCode);
      setActiveNav('guild');
      toast.success(`Joined "${guild.name}"`);
      close();
    } catch (error) {
      toast.error(error?.message || 'Invalid invite code');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={close}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles size={17} className="text-[var(--primary)]" />
            <h3 className="font-bold text-sm text-[var(--text-primary)]">
              Create or Join a Server
            </h3>
          </div>
          <button
            type="button"
            onClick={close}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('create')}
            className={cn(
              'flex-1 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer',
              tab === 'create'
                ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)]'
            )}
          >
            <Plus size={14} />
            Create Server
          </button>
          <button
            type="button"
            onClick={() => setTab('join')}
            className={cn(
              'flex-1 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer',
              tab === 'join'
                ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)]'
            )}
          >
            <Ticket size={14} />
            Join via Invite
          </button>
        </div>

        {tab === 'create' ? (
          <form onSubmit={handleCreate} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Server Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Distributed Systems Lab"
                autoFocus
                minLength={2}
                required
                className="input-field py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="High-throughput backend architecture & voice rooms"
                className="input-field py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                Server Badge Color
              </label>
              <div className="flex items-center gap-2.5">
                {ACCENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setAccent(opt.value)}
                    title={opt.label}
                    className={cn(
                      `w-9 h-9 rounded-xl bg-gradient-to-br ${opt.value} transition-transform cursor-pointer`,
                      accent === opt.value
                        ? 'ring-2 ring-white scale-105'
                        : 'opacity-70 hover:opacity-100'
                    )}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="btn-primary flex items-center justify-center gap-2"
            >
              <Plus size={15} />
              {submitting ? 'Creating...' : 'Create Server'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoin} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Invite Code
              </label>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="e.g. PULSEMESH-ENG"
                autoFocus
                minLength={4}
                required
                className="input-field py-2 text-sm uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] text-[var(--text-muted)]">
                Try a quick workspace invite:
              </p>
              <div className="flex flex-wrap gap-2">
                {DEMO_INVITES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setInviteCode(code)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border)] text-[11px] font-mono text-[var(--primary)] hover:border-[var(--primary)] cursor-pointer"
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={!inviteCode.trim() || submitting}
              className="btn-primary flex items-center justify-center gap-2"
            >
              <Ticket size={15} />
              {submitting ? 'Joining...' : 'Join Server'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
