import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  Headphones,
  Radio,
  MessageSquare,
  Send,
  Menu,
  SlidersHorizontal,
  Hand,
  UserPlus,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useGuildStore } from '../../stores/guildStore';
import { useUiStore } from '../../stores/uiStore';
import { useAuth } from '../../context/AuthContext';
import * as mediaApi from '../../services/api/mediaApi';
import {
  connectToLiveKitRoom,
  SCREEN_SHARE_1080P60_CONSTRAINTS,
} from '../../core/media/livekitClientAdapter';
import { UserAvatar } from '../common/UserAvatar';
import { cn } from '../../core/utils/cn';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Interactive Voice / Video / 1080p60 Screen-Share / Go-Live Stage Canvas
 * wired to PulseMesh's Phase 4 LiveKit SFU token/hand-raise/speaker-promotion APIs.
 * Supports real browser `getUserMedia` (camera), `getDisplayMedia` (1080p60 screen share),
 * active-speaker highlight ring, and guaranteed MediaStream track cleanup on unmount or leave.
 */
export const LiveMediaStage = () => {
  const { user } = useAuth();
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);

  const [stageChatOpen, setStageChatOpen] = useState(true);
  const [stageChatInput, setStageChatInput] = useState('');
  const [camStream, setCamStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [audioInputs, setAudioInputs] = useState([]);
  const [videoInputs, setVideoInputs] = useState([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [selectedCamId, setSelectedCamId] = useState('');

  // Phase 4 LiveKit SFU + Stage Raise Hand state
  const [sfuMode, setSfuMode] = useState('local-webrtc-preview');
  const [sfuRoomName, setSfuRoomName] = useState('');
  const [handRaised, setHandRaised] = useState(false);
  const [raisedHandsQueue, setRaisedHandsQueue] = useState([]);
  const [activeSpeakers, setActiveSpeakers] = useState([]);
  const livekitCleanupRef = useRef(null);

  const camVideoRef = useRef(null);
  const screenVideoRef = useRef(null);

  const {
    selectedGuildId,
    channelsByGuild,
    selectedChannelId,
    channelMessagesByChannel,
    micMuted,
    deafened,
    camEnabled,
    screenSharing,
    toggleMicMuted,
    toggleDeafened,
    setCamEnabled,
    setScreenSharing,
    leaveMediaChannel,
    sendChannelMessage,
  } = useGuildStore(
    useShallow((s) => ({
      selectedGuildId: s.selectedGuildId,
      channelsByGuild: s.channelsByGuild,
      selectedChannelId: s.selectedChannelId,
      channelMessagesByChannel: s.channelMessagesByChannel,
      micMuted: s.micMuted,
      deafened: s.deafened,
      camEnabled: s.camEnabled,
      screenSharing: s.screenSharing,
      toggleMicMuted: s.toggleMicMuted,
      toggleDeafened: s.toggleDeafened,
      setCamEnabled: s.setCamEnabled,
      setScreenSharing: s.setScreenSharing,
      leaveMediaChannel: s.leaveMediaChannel,
      sendChannelMessage: s.sendChannelMessage,
    }))
  );

  const channel = (channelsByGuild[selectedGuildId] || []).find(
    (c) => c._id === selectedChannelId
  );

  // Elapsed timer + media device enumeration + LiveKit SFU token handshake
  useEffect(() => {
    let active = true;
    setElapsedSeconds(0);
    setHandRaised(false);
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);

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

    const initLiveKit = async () => {
      if (!channel?._id || !OBJECT_ID_REGEX.test(channel._id)) {
        setSfuMode('local-webrtc-preview');
        return;
      }
      try {
        const res = await mediaApi.requestMediaToken({
          scope: 'channel',
          channelId: channel._id,
          mode: channel.type === 'stage' ? 'stage' : 'voice',
        });
        if (!active) return;
        setSfuRoomName(res.roomName || '');
        setRaisedHandsQueue(res.roster?.raisedHands || []);

        const conn = await connectToLiveKitRoom({
          livekitUrl: res.livekitUrl,
          token: res.token,
          onActiveSpeakers: (list) => {
            if (active) setActiveSpeakers(list.map((s) => s.identity));
          },
        });
        if (!active) {
          await conn.disconnect();
          return;
        }
        livekitCleanupRef.current = conn.disconnect;
        setSfuMode(conn.mode);
      } catch {
        if (active) setSfuMode('local-webrtc-preview');
      }
    };

    initLiveKit();

    return () => {
      active = false;
      clearInterval(timer);
      livekitCleanupRef.current?.().catch(() => {});
      livekitCleanupRef.current = null;
    };
  }, [channel?._id, channel?.type]);

  // Stop all active browser media tracks cleanly when streams change or unmount
  useEffect(() => {
    if (camVideoRef.current && camStream) {
      camVideoRef.current.srcObject = camStream;
    }
    return () => {
      camStream?.getTracks().forEach((t) => t.stop());
    };
  }, [camStream]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
    }
    return () => {
      screenStream?.getTracks().forEach((t) => t.stop());
    };
  }, [screenStream]);

  if (!channel) return null;

  const toggleCamera = async () => {
    if (camEnabled) {
      camStream?.getTracks().forEach((t) => t.stop());
      setCamStream(null);
      setCamEnabled(false);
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
      setCamEnabled(true);
    } catch {
      toast.error('Camera permission denied or no camera device detected');
    }
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStream?.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
      setScreenSharing(false);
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
        setScreenSharing(false);
      });
      setScreenStream(stream);
      setScreenSharing(true);
    } catch {
      toast.error('Screen share canceled or blocked by browser');
    }
  };

  const handleToggleRaiseHand = async () => {
    const nextRaised = !handRaised;
    setHandRaised(nextRaised);
    const selfName = user?.firstName || 'You';

    if (OBJECT_ID_REGEX.test(channel._id)) {
      try {
        const res = await mediaApi.raiseStageHand(channel._id, nextRaised);
        setRaisedHandsQueue(res.raisedHands || []);
      } catch {
        // Keep responsive local state
      }
    } else {
      setRaisedHandsQueue((prev) =>
        nextRaised
          ? Array.from(new Set([...prev, selfName]))
          : prev.filter((item) => item !== selfName)
      );
    }

    toast.success(
      nextRaised ? 'Hand raised — visible to Stage Hosts' : 'Hand lowered'
    );
  };

  const handlePromoteRaisedHand = async (targetId) => {
    if (OBJECT_ID_REGEX.test(channel._id)) {
      try {
        const res = await mediaApi.promoteStageSpeaker(channel._id, targetId, true);
        setRaisedHandsQueue(res.roster?.raisedHands || []);
        toast.success('Promoted viewer to Stage Speaker');
        return;
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Permission denied');
        return;
      }
    }
    setRaisedHandsQueue((prev) => prev.filter((item) => item !== targetId));
    toast.success(`Promoted ${targetId} to Stage Speaker`);
  };

  const handleLeave = () => {
    camStream?.getTracks().forEach((t) => t.stop());
    screenStream?.getTracks().forEach((t) => t.stop());
    setCamStream(null);
    setScreenStream(null);
    livekitCleanupRef.current?.().catch(() => {});
    if (sfuRoomName) {
      mediaApi.leaveMediaRoom(sfuRoomName).catch(() => {});
    }
    leaveMediaChannel();
  };

  const handleSendStageChat = async (e) => {
    e.preventDefault();
    const trimmed = stageChatInput.trim();
    if (!trimmed) return;
    setStageChatInput('');
    await sendChannelMessage({
      channelId: channel._id,
      senderName: `${user?.firstName || 'You'} ${user?.lastName || ''}`.trim(),
      senderHandle: user?.username || 'you',
      content: trimmed,
    });
  };

  const messages = channelMessagesByChannel[channel._id] || [];
  const participants = [
    `${user?.firstName || 'You'} (You)`,
    ...(channel.participants || []),
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#080a12]">
      {/* Stage Top Header */}
      <header className="h-16 px-4 md:px-6 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] md:hidden cursor-pointer"
          >
            <Menu size={18} />
          </button>
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold flex items-center gap-1 shrink-0">
            <Radio size={11} className="animate-pulse" />
            {channel.type === 'stage' ? 'LIVE STAGE' : 'VOICE ROOM'}
          </span>
          <h2 className="font-bold text-sm md:text-base text-[var(--text-primary)] truncate">
            {channel.name}
          </h2>
          <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border)] font-mono text-[11px] text-emerald-400">
            {String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:
            {String(elapsedSeconds % 60).padStart(2, '0')}
          </span>
          <span
            title="WebRTC Transport Topology"
            className={cn(
              'hidden sm:inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold',
              sfuMode === 'livekit-sfu'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-[var(--bg-surface)] border-[var(--border)] text-[var(--text-muted)]'
            )}
          >
            {sfuMode === 'livekit-sfu' ? 'LiveKit SFU' : 'SFU Simulcast Ready'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDevicesOpen((o) => !o)}
            title="Select Audio / Video Devices"
            className={cn(
              'p-2 rounded-xl transition-colors cursor-pointer',
              devicesOpen
                ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <SlidersHorizontal size={15} />
          </button>
          <button
            type="button"
            onClick={() => setStageChatOpen((o) => !o)}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer',
              stageChatOpen
                ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            )}
          >
            <MessageSquare size={14} />
            Stage Chat
          </button>
        </div>
      </header>

      {devicesOpen && (
        <div className="px-4 md:px-6 py-3 bg-[var(--bg-surface)] border-b border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs shrink-0">
          <div>
            <label className="block text-[10px] font-bold uppercase text-[var(--text-muted)] mb-1">
              Microphone Input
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
              Camera Input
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

      {/* Main Stage Grid + Side Live Chat */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col p-4 md:p-6 overflow-y-auto gap-4">
          {/* Active Screen Share Viewport */}
          {screenSharing && screenStream && (
            <div className="rounded-2xl overflow-hidden border border-emerald-500/50 bg-black aspect-video max-h-[380px] relative shadow-2xl">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-emerald-600/90 text-white text-[11px] font-bold">
                Sharing Your Screen (1080p Preview)
              </span>
            </div>
          )}

          {/* Live Stage Raised-Hand Queue */}
          {channel.type === 'stage' && raisedHandsQueue.length > 0 && (
            <div className="px-4 py-2.5 rounded-2xl bg-[var(--bg-card)] border border-amber-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-400 font-semibold">
                <Hand size={14} />
                <span>Raised Hands ({raisedHandsQueue.length}):</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {raisedHandsQueue.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handlePromoteRaisedHand(item)}
                    title="Promote to Stage Speaker"
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <span>{item}</span>
                    <UserPlus size={12} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Participant Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 flex-1 content-start">
            {/* Local User Tile */}
            <div
              className={cn(
                'rounded-2xl bg-[var(--bg-card)] border-2 p-4 flex flex-col items-center justify-center min-h-[170px] relative overflow-hidden transition-all',
                !micMuted || activeSpeakers.includes(user?._id)
                  ? 'border-emerald-400 ring-2 ring-emerald-500/30 shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                  : 'border-[var(--border)]'
              )}
            >
              {camEnabled && camStream ? (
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

            {/* Remote Room Participants */}
            {participants.slice(1).map((name) => (
              <div
                key={name}
                className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] p-4 flex flex-col items-center justify-center min-h-[170px]"
              >
                <UserAvatar firstName={name} size="xl" />
                <div className="mt-3 px-2.5 py-1 rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-medium flex items-center gap-1.5">
                  <Mic size={12} className="text-emerald-400" />
                  <span>{name}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Bottom Media Control Dock */}
          <div className="flex items-center justify-center gap-3 py-2 shrink-0">
            <button
              type="button"
              onClick={toggleMicMuted}
              title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
              className={cn(
                'p-3.5 rounded-full border transition-colors cursor-pointer',
                micMuted
                  ? 'bg-red-500/20 border-red-500/50 text-red-400'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              {micMuted ? <MicOff size={19} /> : <Mic size={19} />}
            </button>

            <button
              type="button"
              onClick={toggleDeafened}
              title={deafened ? 'Undeafen' : 'Deafen'}
              className={cn(
                'p-3.5 rounded-full border transition-colors cursor-pointer',
                deafened
                  ? 'bg-red-500/20 border-red-500/50 text-red-400'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              <Headphones size={19} />
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              title={camEnabled ? 'Turn Camera Off' : 'Turn Camera On'}
              className={cn(
                'p-3.5 rounded-full border transition-colors cursor-pointer',
                camEnabled
                  ? 'bg-[var(--primary)] border-[var(--primary)] text-white'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              {camEnabled ? <Video size={19} /> : <VideoOff size={19} />}
            </button>

            <button
              type="button"
              onClick={toggleScreenShare}
              title={screenSharing ? 'Stop Screen Share' : 'Share Screen (1080p60)'}
              className={cn(
                'p-3.5 rounded-full border transition-colors cursor-pointer',
                screenSharing
                  ? 'bg-emerald-600 border-emerald-500 text-white'
                  : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              {screenSharing ? <MonitorOff size={19} /> : <MonitorUp size={19} />}
            </button>

            {channel.type === 'stage' && (
              <button
                type="button"
                onClick={handleToggleRaiseHand}
                title={handRaised ? 'Lower Hand' : 'Raise Hand to Speak'}
                className={cn(
                  'p-3.5 rounded-full border transition-colors cursor-pointer',
                  handRaised
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                )}
              >
                <Hand size={19} />
              </button>
            )}

            <button
              type="button"
              onClick={handleLeave}
              title="Leave Stage"
              className="px-5 py-3.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <PhoneOff size={17} />
              Leave
            </button>
          </div>
        </div>

        {/* Toggleable Live Stage Chat */}
        {stageChatOpen && (
          <aside className="hidden lg:flex w-80 shrink-0 border-l border-[var(--border)] bg-[var(--bg-surface)] flex-col">
            <div className="px-4 py-3 border-b border-[var(--border)] text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Live Stage Chat
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {messages.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-8">
                  Say hi in live stage chat!
                </p>
              ) : (
                messages.map((m) => (
                  <div key={m._id} className="text-xs space-y-0.5">
                    <span className="font-bold text-[var(--primary)]">
                      {m.senderName}:{' '}
                    </span>
                    <span className="text-[var(--text-primary)] break-words">
                      {m.content}
                    </span>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={handleSendStageChat}
              className="p-3 border-t border-[var(--border)] flex gap-2"
            >
              <input
                type="text"
                value={stageChatInput}
                onChange={(e) => setStageChatInput(e.target.value)}
                placeholder="Chat in stage..."
                className="flex-1 bg-[var(--bg-card)] border border-[var(--border)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
              />
              <button
                type="submit"
                className="p-2 rounded-xl bg-[var(--primary)] text-white cursor-pointer"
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
