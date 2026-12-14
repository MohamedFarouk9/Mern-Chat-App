import { useState, useEffect } from 'react';
import { X, Save, Sun, Moon } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useUiStore } from '../../stores/uiStore';
import * as authApi from '../../services/api/authApi';

/**
 * Profile Settings & Appearance Modal (`PUT /api/user/profile` + Dark/Light toggle).
 */
export const ProfileModal = () => {
  const { user, updateUserProfile } = useAuth();
  const profileModalOpen = useUiStore((s) => s.profileModalOpen);
  const setProfileModalOpen = useUiStore((s) => s.setProfileModalOpen);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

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

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="font-bold text-sm text-[var(--text-primary)]">
            Profile & Preferences
          </h3>
          <button
            type="button"
            onClick={() => setProfileModalOpen(false)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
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
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Bio
            </label>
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

          <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]">
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Appearance Theme
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
            </button>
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
      </div>
    </div>
  );
};
