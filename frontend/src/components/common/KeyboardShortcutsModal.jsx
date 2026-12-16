import { X, Keyboard } from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], label: 'Open Quick Switcher & Command Palette' },
  { keys: ['Ctrl', 'Shift', 'D'], label: 'Open Live Diagnostics & Audit Drawer' },
  { keys: ['Ctrl', '/'], label: 'Open Keyboard Shortcuts Modal' },
  { keys: ['Enter'], label: 'Send message in active DM or Guild Channel' },
  { keys: ['Shift', 'Enter'], label: 'Insert newline in message composer' },
  { keys: ['Esc'], label: 'Cancel reply/edit context or close active overlay' },
];

/**
 * Global Keyboard Shortcuts Help Modal triggered via `Ctrl+/` or the WorkspaceRail icon.
 *
 * @returns {import('react').ReactElement | null}
 */
export const KeyboardShortcutsModal = () => {
  const open = useUiStore((s) => s.shortcutsModalOpen);
  const setOpen = useUiStore((s) => s.setShortcutsModalOpen);

  if (!open) return null;

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in"
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard size={18} className="text-[var(--primary)]" />
            <h3 className="font-bold text-sm text-[var(--text-primary)]">
              Keyboard Shortcuts
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-2.5">
          {SHORTCUTS.map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]"
            >
              <span className="text-xs text-[var(--text-secondary)]">
                {item.label}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border)] font-mono text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
