/**
 * LiveKit WebRTC SFU Adapter & Web Audio Active-Speaker Monitor (Adapter Pattern)
 *
 * Wraps `livekit-client` with Simulcast publishing, 1080p60 screen-share presets,
 * bounded connection timeouts so local dev environments without Docker LiveKit fall back
 * seamlessly to `local-webrtc-preview`, and a lightweight Web Audio RMS volume analyzer.
 */

export const SCREEN_SHARE_1080P60_CONSTRAINTS = {
  video: {
    width: { ideal: 1920, max: 1920 },
    height: { ideal: 1080, max: 1080 },
    frameRate: { ideal: 60, max: 60 },
  },
  audio: true,
};

/**
 * Attempts to connect to a self-hosted LiveKit SFU room using a backend-minted JWT.
 * Dynamically imports `livekit-client` so the ~150KB gzipped WebRTC SFU bundle is fetched
 * strictly on demand, and fails gracefully inside `timeoutMs` back to `local-webrtc-preview`
 * when LiveKit is not running locally.
 *
 * @param {object} params
 * @param {string} params.livekitUrl - LiveKit WebSocket signaling URL (e.g. `ws://127.0.0.1:7880`).
 * @param {string} params.token - HS256 LiveKit room JWT.
 * @param {(speakers: Array<{ identity: string, name?: string }>) => void} [params.onActiveSpeakers]
 * @param {() => void} [params.onDisconnected]
 * @param {number} [params.timeoutMs=2500]
 * @returns {Promise<{ connected: boolean, mode: 'livekit-sfu' | 'local-webrtc-preview', room: any | null, disconnect: () => Promise<void> }>}
 */
export async function connectToLiveKitRoom({
  livekitUrl,
  token,
  onActiveSpeakers,
  onDisconnected,
  timeoutMs = 2500,
}) {
  if (!livekitUrl || !token || typeof window === 'undefined') {
    return {
      connected: false,
      mode: 'local-webrtc-preview',
      room: null,
      disconnect: async () => {},
    };
  }

  const { Room, RoomEvent, VideoPresets } = await import('livekit-client');
  const room = new Room({
    adaptiveStream: true,
    dynacast: true,
    publishDefaults: {
      simulcast: true,
      videoEncoding: VideoPresets.h720.encoding,
      screenShareEncoding: VideoPresets.h1080.encoding,
    },
  });

  if (onActiveSpeakers) {
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      onActiveSpeakers(
        speakers.map((s) => ({ identity: s.identity, name: s.name }))
      );
    });
  }

  if (onDisconnected) {
    room.on(RoomEvent.Disconnected, onDisconnected);
  }

  try {
    await Promise.race([
      room.connect(livekitUrl, token),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('LiveKit SFU connect timeout')), timeoutMs)
      ),
    ]);

    return {
      connected: true,
      mode: 'livekit-sfu',
      room,
      disconnect: async () => {
        await room.disconnect().catch(() => {});
      },
    };
  } catch {
    await room.disconnect().catch(() => {});
    return {
      connected: false,
      mode: 'local-webrtc-preview',
      room: null,
      disconnect: async () => {},
    };
  }
}

/**
 * Monitors microphone RMS energy via Web Audio `AnalyserNode` to drive real-time
 * Active Speaker emerald rings without polling heavy media APIs.
 *
 * @param {MediaStream | null} mediaStream
 * @param {(isSpeaking: boolean) => void} onSpeakingChange
 * @returns {() => void} Cleanup callback stopping timers & closing AudioContext.
 */
export function createAudioLevelMonitor(mediaStream, onSpeakingChange) {
  if (
    typeof window === 'undefined' ||
    !mediaStream ||
    mediaStream.getAudioTracks().length === 0
  ) {
    return () => {};
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx;
  let timer;
  try {
    ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(mediaStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    let lastSpeaking = false;

    timer = setInterval(() => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        sum += data[i];
      }
      const avg = sum / data.length;
      const speaking = avg > 14;
      if (speaking !== lastSpeaking) {
        lastSpeaking = speaking;
        onSpeakingChange(speaking);
      }
    }, 140);
  } catch {
    return () => {};
  }

  return () => {
    if (timer) clearInterval(timer);
    ctx?.close().catch(() => {});
  };
}
