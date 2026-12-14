import { X, Radio, Mic, Video, MonitorUp, ShieldCheck } from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';

/**
 * Interactive Preview Modal for Phase 4 Live Media (Voice, Video, Screen Share & Go-Live Stage)
 * built on WebRTC + Self-Hosted LiveKit SFU.
 */
export const LiveStagePreviewModal = () => {
  const liveStageModalOpen = useUiStore((s) => s.liveStageModalOpen);
  const liveStageMode = useUiStore((s) => s.liveStageMode);
  const closeLiveStageModal = useUiStore((s) => s.closeLiveStageModal);

  if (!liveStageModalOpen) return null;

  const titles = {
    voice: 'Voice Channel (WebRTC SFU)',
    video: 'Video Call Stage (Simulcast SFU)',
    stage: 'Go-Live Screen Share & Stage Broadcast',
  };

  return (
    <div className="fixed inset-0 bg-black/65 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h3 className="font-bold text-sm text-[var(--text-primary)]">
              {titles[liveStageMode] || titles.stage}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeLiveStageModal}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center">
              {liveStageMode === 'voice' ? (
                <Mic size={26} />
              ) : liveStageMode === 'video' ? (
                <Video size={26} />
              ) : (
                <MonitorUp size={26} />
              )}
            </div>
            <h4 className="font-bold text-base text-[var(--text-primary)]">
              LiveKit WebRTC SFU Ready for Phase 4
            </h4>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This workspace action connects directly to our Phase 4 self-hosted{' '}
              <strong>LiveKit SFU</strong> engine (Simulcast UDP routing, 1080p60
              screen sharing, and RBAC-scoped room JWTs) backed by the same Redis
              instance already powering PulseMesh.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center text-[11px]">
            <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]">
              <Radio size={16} className="mx-auto mb-1 text-emerald-400" />
              <p className="font-semibold text-[var(--text-primary)]">SFU Topology</p>
              <p className="text-[var(--text-muted)]">1 upload -&gt; 100s</p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]">
              <MonitorUp size={16} className="mx-auto mb-1 text-[var(--primary)]" />
              <p className="font-semibold text-[var(--text-primary)]">Screen Share</p>
              <p className="text-[var(--text-muted)]">1080p60 + Audio</p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)]">
              <ShieldCheck size={16} className="mx-auto mb-1 text-amber-400" />
              <p className="font-semibold text-[var(--text-primary)]">RBAC JWT</p>
              <p className="text-[var(--text-muted)]">Speaker / Viewer</p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeLiveStageModal}
            className="btn-primary"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
