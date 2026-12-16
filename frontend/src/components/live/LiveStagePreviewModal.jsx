import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  X,
  Radio,
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  Headphones,
  PhoneOff,
  SlidersHorizontal,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useUiStore } from '../../stores/uiStore';
import { useChatStore } from '../../stores/chatStore';
import { useGuildStore } from '../../stores/guildStore';
import { useAuth } from '../../context/AuthContext';
import * as mediaApi from '../../services/api/mediaApi';
import {
  connectToLiveKitRoom,
  SCREEN_SHARE_1080P60_CONSTRAINTS,
} from '../../core/media/livekitClientAdapter';
import { UserAvatar } from '../common/UserAvatar';
import { cn } from '../../core/utils/cn';

/**
 * Formats elapsed call seconds as `MM:SS`.
 * @param {number} seconds
 * @returns {string}
 */
function formatElapsed(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Interactive Direct-Message Call & Live Screen-Share Overlay.
 * Supports real browser `getUserMedia` camera preview, `getDisplayMedia` screen sharing,
 * device enumeration (`enumerateDevices`), elapsed call timer, synchronized global Mute/Deafen,
 * and guaranteed MediaStream track cleanup when ending or closing the call.
 *
 * @returns {import('react').ReactElement | null}
 */
export const LiveStagePreviewModal = () => {
  const { user } = useAuth();
  const liveStageModalOpen = useUiStore((s) => s.liveStageModalOpen);
  const liveStageMode = useUiStore((s) => s.liveStageMode);
  const closeLiveStageModal = useUiStore((s) => s.closeLiveStageModal);
  const setActiveNav = useUiStore((s) => s.setActiveNav);

  const selectedConv = useChatStore((s) => s.selectedConv);
  const draftRecipient = useChatStore((s) => s.draftRecipient);

  const {
    micMuted,
    deafened,
    toggleMicMuted,
    toggleDeafened,
    guilds,
    selectGuild,
  } = useGuildStore(
    useShallow((s) => ({
      micMuted: s.micMuted,
      deafened: s.deafened,
      toggleMicMuted: s.toggleMicMuted,
      toggleDeafened: s.toggleDeafened,
      guilds: s.guilds,
      selectGuild: s.selectGuild,
    }))
  );

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [camActive, setCamActive] = useState(false);
  const [camStream, setCamStream] = useState(null);
  const [screenActive, setScreenActive] = useState(false);
  const [screenStream, setScreenStream] = useState(null);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [audioInputs, setAudioInputs] = useState([]);
  const [videoInputs, setVideoInputs] = useState([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [selectedCamId, setSelectedCamId] = useState('');
  const [sfuMode, setSfuMode] = useState('local-webrtc-preview');

  const camVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const livekitCleanupRef = useRef(null);
  const sfuRoomRef = useRef('');

  const other =
    draftRecipient ||
    selectedConv?.participants?.find((p) => (p._id || p) !== user?._id);

  // Elapsed timer + device enumeration + Phase 4 DM LiveKit token handshake
  useEffect(() => {
    if (!liveStageModalOpen) {
      setElapsedSeconds(0);
      setSfuMode('local-webrtc-preview');
      return undefined;
    }

    let active = true;
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);

    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => {
          if (!active) return;
          setAudioInputs(list.filter((d) => d.kind === 'audioinput'));
          setVideoInputs(list.filter((d) => d.kind === 'videoinput'));
        })
        .catch(() => {});
    }

    if (selectedConv?._id && /^[0-9a-fA-F]{24}$/.test(selectedConv._id)) {
      mediaApi
        .requestMediaToken({
          scope: 'dm',
          conversationId: selectedConv._id,
          mode: liveStageMode,
        })
        .then(async (res) => {
          if (!active) return;
          sfuRoomRef.current = res.roomName || '';
          const conn = await connectToLiveKitRoom({
            livekitUrl: res.livekitUrl,
            token: res.token,
          });
          if (!active) {
            await conn.disconnect();
            return;
          }
          livekitCleanupRef.current = conn.disconnect;
          setSfuMode(conn.mode);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      clearInterval(timer);
      livekitCleanupRef.current?.().catch(() => {});
      livekitCleanupRef.current = null;
    };
  }, [liveStageModalOpen, selectedConv?._id, liveStageMode]);

  // Attach & clean up camera MediaStream
  useEffect(() => {
    if (camVideoRef.current && camStream) {
      camVideoRef.current.srcObject = camStream;
    }
    return () => {
      camStream?.getTracks().forEach((t) => t.stop());
    };
  }, [camStream]);

  // Attach & clean up screen-share MediaStream
  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
    }
    return () => {
      screenStream?.getTracks().forEach((t) => t.stop());
    };
  }, [screenStream]);

  // Ensure streams are stopped whenever modal closes
  useEffect(() => {
    if (!liveStageModalOpen) {
      camStream?.getTracks().forEach((t) => t.stop());
      screenStream?.getTracks().forEach((t) => t.stop());
      setCamStream(null);
      setScreenStream(null);
      setCamActive(false);
      setScreenActive(false);
      setDevicesOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveStageModalOpen]);

  if (!liveStageModalOpen) return null;

  const stopAllAndClose = () => {
    camStream?.getTracks().forEach((t) => t.stop());
    screenStream?.getTracks().forEach((t) => t.stop());
    setCamStream(null);
    setScreenStream(null);
    setCamActive(false);
    setScreenActive(false);
    livekitCleanupRef.current?.().catch(() => {});
    livekitCleanupRef.current = null;
    if (sfuRoomRef.current) {
      mediaApi.leaveMediaRoom(sfuRoomRef.current).catch(() => {});
      sfuRoomRef.current = '';
    }
    closeLiveStageModal();
  };

  const toggleCamera = async () => {
    if (camActive) {
      camStream?.getTracks().forEach((t) => t.stop());
      setCamStream(null);
      setCamActive(false);
      return;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        toast.error('Camera API unavailable in this browser context');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: selectedCamId ? { deviceId: { exact: selectedCamId } } : true,
        audio: false,
      });
      setCamStream(stream);
      setCamActive(true);
    } catch {
      toast.error('Camera permission denied or no camera device detected');
    }
  };

  const toggleScreenShare = async () => {
    if (screenActive) {
      screenStream?.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
      setScreenActive(false);
      return;
    }

    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        toast.error('Screen sharing unavailable in this browser context');
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia(
        SCREEN_SHARE_1080P60_CONSTRAINTS
      );
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setScreenStream(null);
        setScreenActive(false);
      });
      setScreenStream(stream);
      setScreenActive(true);
    } catch {
      toast.error('Screen share canceled or blocked by browser');
    }
  };

  const handleOpenGuildStage = async () => {
    stopAllAndClose();
    if (guilds.length > 0) {
      setActiveNav('guild');
      await selectGuild(guilds[0]._id);
    }
  };

  const modeLabels = {
    voice: 'Direct Voice Call',
    video: 'Direct Video Call',
    stage: 'Screen Share & Live Stage',
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in">
        {/* Top Call Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <h3 className="font-bold text-sm text-[var(--text-primary)] truncate">
              {modeLabels[liveStageMode] || modeLabels.voice}
              {other ? ` · ${other.firstName} ${other.lastName}` : ''}
            </h3>
            <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border)] font-mono text-[11px] text-emerald-400">
              {formatElapsed(elapsedSeconds)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDevicesOpen((o) => !o)}
              title="Audio & Video Devices"
              className={cn(
                'p-1.5 rounded-lg transition-colors cursor-pointer',
                devicesOpen
                  ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              <SlidersHorizontal size={16} />
            </button>
            <button
              type="button"
              onClick={stopAllAndClose}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Collapsible Device Selector */}
        {devicesOpen && (
          <div className="px-5 py-3 bg-[var(--bg-surface)] border-b border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[10px] font-bold uppercase text-[var(--text-muted)] mb-1">
                Microphone
              </label>
              <select
                value={selectedMicId}
                onChange={(e) => setSelectedMicId(e.target.value)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">Default System Microphone</option>
                {audioInputs.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Microphone ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[var(--text-muted)] mb-1">
                Camera
              </label>
              <select
                value={selectedCamId}
                onChange={(e) => setSelectedCamId(e.target.value)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">Default Camera</option>
                {videoInputs.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Active Call Viewport */}
        <div className="p-5 space-y-5 bg-[#080a12]">
          {screenActive && screenStream && (
            <div className="rounded-2xl overflow-hidden border border-emerald-500/50 bg-black aspect-video max-h-[260px] relative">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold">
                Screen Share Live Preview
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Local User Tile */}
            <div
              className={cn(
                'rounded-2xl bg-[var(--bg-card)] border-2 p-4 flex flex-col items-center justify-center min-h-[160px] relative overflow-hidden',
                !micMuted ? 'border-emerald-500/60' : 'border-[var(--border)]'
              )}
            >
              {camActive && camStream ? (
                <video
                  ref={camVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <UserAvatar
                  src={user?.profileImage}
                  firstName={user?.firstName}
                  lastName={user?.lastName}
                  username={user?.username}
                  size="xl"
                />
              )}
              <div className="relative z-10 mt-3 px-2.5 py-1 rounded-full bg-black/60 text-white text-xs font-medium flex items-center gap-1.5">
                {micMuted ? (
                  <MicOff size={12} className="text-red-400" />
                ) : (
                  <Mic size={12} className="text-emerald-400" />
                )}
                <span>{user?.firstName || 'You'} (You)</span>
              </div>
            </div>

            {/* Remote DM Peer Tile */}
            <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] p-4 flex flex-col items-center justify-center min-h-[160px]">
              <UserAvatar
                src={other?.profileImage}
                firstName={other?.firstName || 'Peer'}
                lastName={other?.lastName}
                username={other?.username}
                size="xl"
              />
              <p className="mt-3 text-xs font-semibold text-[var(--text-primary)]">
                {other
                  ? `${other.firstName} ${other.lastName}`
                  : 'Waiting for Peer'}
              </p>
              <span className="mt-1 text-[10px] text-emerald-400 font-medium">
                {sfuMode === 'livekit-sfu'
                  ? 'Connected via LiveKit SFU'
                  : 'LiveKit SFU WebRTC Ready'}
              </span>
            </div>
          </div>

          {/* Control Dock */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={toggleMicMuted}
              title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
              className={cn(
                'p-3 rounded-full border transition-colors cursor-pointer',
                micMuted
                  ? 'bg-red-500/20 border-red-500/50 text-red-400'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              {micMuted ? <MicOff size={18} /> : <Mic size={18} />}
            </button>

            <button
              type="button"
              onClick={toggleDeafened}
              title={deafened ? 'Undeafen' : 'Deafen'}
              className={cn(
                'p-3 rounded-full border transition-colors cursor-pointer',
                deafened
                  ? 'bg-red-500/20 border-red-500/50 text-red-400'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              <Headphones size={18} />
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              title={camActive ? 'Turn Camera Off' : 'Turn Camera On'}
              className={cn(
                'p-3 rounded-full border transition-colors cursor-pointer',
                camActive
                  ? 'bg-[var(--primary)] border-[var(--primary)] text-white'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              {camActive ? <Video size={18} /> : <VideoOff size={18} />}
            </button>

            <button
              type="button"
              onClick={toggleScreenShare}
              title={screenActive ? 'Stop Screen Share' : 'Share Screen'}
              className={cn(
                'p-3 rounded-full border transition-colors cursor-pointer',
                screenActive
                  ? 'bg-emerald-600 border-emerald-500 text-white'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              {screenActive ? <MonitorOff size={18} /> : <MonitorUp size={18} />}
            </button>

            {guilds.length > 0 && (
              <button
                type="button"
                onClick={handleOpenGuildStage}
                className="px-3.5 py-2.5 rounded-full bg-[var(--bg-card)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Radio size={14} className="text-emerald-400" />
                Open Guild Stage
              </button>
            )}

            <button
              type="button"
              onClick={stopAllAndClose}
              className="px-5 py-2.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <PhoneOff size={16} />
              End Call
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
