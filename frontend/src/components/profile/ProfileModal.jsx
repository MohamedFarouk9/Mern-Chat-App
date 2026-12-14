import { useState, useEffect } from 'react';
import { X, Save, Sun, Moon, User, Palette, Keyboard } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useUiStore } from '../../stores/uiStore';
import * as authApi from '../../services/api/authApi';
import { UserAvatar } from '../common/UserAvatar';
import { cn } from '../../core/utils/cn';

/**
 * Tabbed Enterprise Settings Modal (`Profile` | `Appearance` | `Shortcuts`).
 * Supports `PUT /api/user/profile` updates with live avatar preview, Dark/Light theme,
 * Compact Message Density toggle (`compactMode`), and quick keyboard shortcuts access.
 *
 * @returns {import('react').ReactElement | null}
 */
export const ProfileModal = () => {
  const { user, updateUserProfile } = useAuth();
  const {
    profileModalOpen,
    setProfileModalOpen,
    theme,
    toggleTheme,
    compactMode,
    toggleCompactMode,
    setCommandPaletteOpen,
    setDiagnosticsOpen,
  } = useUiStore(
    useShallow((s) => ({
      profileModalOpen: s.profileModalOpen,
      setProfileModalOpen: s.setProfileModalOpen,
      theme: s.theme,
      toggleTheme: s.toggleTheme,
      compactMode: s.compactMode,
      toggleCompactMode: s.toggleCompactMode,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      setDiagnosticsOpen: s.setDiagnosticsOpen,
    }))
  );

  const [tab, setTab] = useState('profile'); // 'profile' | 'appearance' | 'shortcuts'
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    bio: '',
    profileImage: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user && profileModalOpen) {
      setForm({
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        bio: user.bio || '',
        profileImage: user.profileImage || '',
      });
    }
  }, [user, profileModalOpen]);

  if (!profileModalOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        bio: form.bio.trim(),
        ...(form.profileImage.trim()
          ? { profileImage: form.profileImage.trim() }
          : { profileImage: null }),
      };
      const res = await authApi.updateProfile(payload);
      updateUserProfile(res.profile);
      toast.success('Profile updated');
      setProfileModalOpen(false);
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
  ];

  return (
    <div
      onClick={() => setProfileModalOpen(false)}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in"
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="font-bold text-sm text-[var(--text-primary)]">
            Workspace Settings
          </h3>
          <button
            type="button"
            onClick={() => setProfileModalOpen(false)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 flex gap-2 border-b border-[var(--border)] pb-3">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                'flex-1 py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                tab === id
                  ? 'bg-[var(--primary)] text-white'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>

        {tab === 'profile' ? (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]">
              <UserAvatar
                src={form.profileImage || undefined}
                firstName={form.firstName}
                lastName={form.lastName}
                username={user?.username}
                size="lg"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {form.firstName} {form.lastName}
                </p>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  @{user?.username}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  First Name
                </label>
                <input
                  type="text"
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  className="input-field py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Last Name
                </label>
                <input
                  type="text"
                  value={form.lastName}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  className="input-field py-2 text-sm"
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Bio
                </label>
                <span className="text-[10px] text-[var(--text-muted)]">
                  {form.bio.length}/500
                </span>
              </div>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                className="input-field py-2 text-sm resize-none"
                placeholder="Tell others a bit about yourself..."
                maxLength={500}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Avatar Image URL (Optional)
              </label>
              <input
                type="url"
                value={form.profileImage}
                onChange={(e) =>
                  setForm({ ...form, profileImage: e.target.value })
                }
                className="input-field py-2 text-sm"
                placeholder="https://..."
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="btn-primary flex items-center justify-center gap-2"
            >
              <Save size={15} />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        ) : tab === 'appearance' ? (
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]">
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Color Theme
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Switch between Midnight Dark and Clean Light UI
                </p>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                {theme === 'dark' ? 'Dark' : 'Light'}
              </button>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]">
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Compact Message Density
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Tighter spacing to fit more messages on screen
                </p>
              </div>
              <button
                type="button"
                onClick={toggleCompactMode}
                className={cn(
                  'px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer',
                  compactMode
                    ? 'bg-[var(--primary)] border-[var(--primary)] text-white'
                    : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-secondary)]'
                )}
              >
                {compactMode ? 'Compact On' : 'Standard'}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-3 text-xs">
            {[
              { key: 'Ctrl + K', desc: 'Open Quick Switcher & Command Palette' },
              { key: 'Ctrl + Shift + D', desc: 'Toggle Diagnostics & Audit Drawer' },
              { key: 'Ctrl + /', desc: 'Open Full Keyboard Shortcuts Help' },
              { key: 'Shift + Enter', desc: 'Insert newline inside message composer' },
              { key: 'Esc', desc: 'Cancel active reply, edit, or modal' },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]"
              >
                <span className="text-[var(--text-secondary)]">{item.desc}</span>
                <kbd className="px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border)] font-mono text-[11px] text-[var(--text-primary)]">
                  {item.key}
                </kbd>
              </div>
            ))}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setProfileModalOpen(false);
                  setCommandPaletteOpen(true);
                }}
                className="btn-secondary text-xs py-2"
              >
                Open Quick Switcher
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileModalOpen(false);
                  setDiagnosticsOpen(true);
                }}
                className="btn-secondary text-xs py-2"
              >
                Open Diagnostics
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
