import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConnectionState,
  ParticipantEvent,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import { onAuthStateChanged } from 'firebase/auth';
import { apiUrl } from './apiConfig';
import { auth } from './firebase';

export type LiveKitVoiceStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

interface UseLiveKitVoiceRoomOptions {
  roomId: string;
  displayName: string;
  enabled: boolean;
  isOnMicSeat: boolean;
  isMuted: boolean;
  onNotify?: (message: string) => void;
}

interface LiveKitTokenResponse {
  ok?: boolean;
  token?: string;
  wsUrl?: string;
  url?: string;
  roomName?: string;
  code?: string;
  error?: string;
}

const DEFAULT_SECURE_LIVEKIT_WS_URL = 'wss://135-126-204-236.sslip.io';

function normalizeLiveKitWsUrl(rawUrl?: string): string {
  const candidate = (rawUrl || '').trim();
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  if (!candidate) {
    return isHttpsPage ? DEFAULT_SECURE_LIVEKIT_WS_URL : '';
  }
  if (isHttpsPage && candidate.startsWith('ws://')) {
    if (candidate.includes('135.126.204.236')) {
      return DEFAULT_SECURE_LIVEKIT_WS_URL;
    }
    return candidate.replace(/^ws:\/\//i, 'wss://');
  }
  return candidate;
}

let sharedAudioContext: AudioContext | null = null;

/**
 * Unlocks Web Audio & mobile Safari/Chrome HTMLAudioElement playback inside a user gesture.
 * Safe to call repeatedly — idempotent and silent.
 */
export async function unlockGlobalAudio(): Promise<boolean> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      if (!sharedAudioContext) {
        sharedAudioContext = new AudioCtx();
      }
      if (sharedAudioContext.state === 'suspended') {
        await sharedAudioContext.resume();
      }
      // Play a 1-sample silent buffer to firmly unlock iOS Safari audio output
      const buffer = sharedAudioContext.createBuffer(1, 1, 22050);
      const source = sharedAudioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(sharedAudioContext.destination);
      source.start(0);
    }
    return true;
  } catch {
    return false;
  }
}

export function useLiveKitVoiceRoom({
  roomId,
  displayName,
  enabled,
  isOnMicSeat,
  isMuted,
  onNotify,
}: UseLiveKitVoiceRoomOptions) {
  const roomRef = useRef<Room | null>(null);
  const audioSinkRef = useRef<HTMLDivElement | null>(null);
  const notifyRef = useRef(onNotify);
  const displayNameRef = useRef(displayName);
  const configWarningShownRef = useRef(false);
  const micPublishingRef = useRef<boolean | null>(null);

  const [voiceStatus, setVoiceStatus] = useState<LiveKitVoiceStatus>('idle');
  const [micError, setMicError] = useState<'denied' | 'not_found' | 'other' | null>(null);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<Set<string>>(() => new Set());
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [authUid, setAuthUid] = useState<string>(() => auth.currentUser?.uid ?? '');
  const [retryNonce, setRetryNonce] = useState(0);
  const [micRetryNonce, setMicRetryNonce] = useState(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUid(user?.uid ?? '');
    });
    return unsub;
  }, []);

  useEffect(() => {
    notifyRef.current = onNotify;
  }, [onNotify]);

  useEffect(() => {
    displayNameRef.current = displayName;
  }, [displayName]);

  const resumeAllAttachedAudio = useCallback(async () => {
    const sink = audioSinkRef.current;
    if (!sink) return;
    const mediaElements = sink.querySelectorAll('audio, video');
    await Promise.all(
      Array.from(mediaElements).map(async (node) => {
        if (node instanceof HTMLMediaElement) {
          node.muted = false;
          node.volume = 1;
          try {
            if (node.paused) {
              await node.play();
            }
          } catch {
            // Autoplay blocked until next user tap
          }
        }
      }),
    );
  }, []);

  const attachRemoteAudioTrack = useCallback((track: RemoteTrack) => {
    if (track.kind !== Track.Kind.Audio) return;
    if (!audioSinkRef.current) {
      const container = document.createElement('div');
      container.setAttribute('data-livekit-audio-sink', 'true');
      // Keep 1px visible box (NOT 0x0 hidden) so iOS Safari does not suspend audio playback
      container.style.position = 'fixed';
      container.style.bottom = '0';
      container.style.left = '0';
      container.style.width = '1px';
      container.style.height = '1px';
      container.style.opacity = '0.001';
      container.style.pointerEvents = 'none';
      container.style.zIndex = '-1';
      document.body.appendChild(container);
      audioSinkRef.current = container;
    }

    // Avoid duplicate attachment of the same track SID
    if (track.sid) {
      const existing = audioSinkRef.current.querySelector(
        `[data-lk-track-sid="${CSS.escape(track.sid)}"]`,
      );
      if (existing) {
        if (existing instanceof HTMLMediaElement) {
          existing.muted = false;
          existing.volume = 1;
          void existing.play().catch(() => {});
        }
        return;
      }
    }

    const mediaEl = track.attach();
    if (track.sid) {
      mediaEl.setAttribute('data-lk-track-sid', track.sid);
    }
    mediaEl.autoplay = true;
    mediaEl.muted = false;
    mediaEl.setAttribute('playsinline', 'true');
    mediaEl.setAttribute('webkit-playsinline', 'true');
    if (mediaEl instanceof HTMLAudioElement || mediaEl instanceof HTMLVideoElement) {
      mediaEl.volume = 1;
    }
    audioSinkRef.current.appendChild(mediaEl);

    void mediaEl.play().catch(() => {
      setAudioPlaybackBlocked(true);
    });
  }, []);

  const detachRemoteAudioTrack = useCallback((track: RemoteTrack) => {
    if (track.kind !== Track.Kind.Audio) return;
    track.detach().forEach((el) => el.remove());
  }, []);

  const retryVoice = useCallback(() => {
    configWarningShownRef.current = false;
    setRetryNonce((n) => n + 1);
  }, []);

  const unlockAudio = useCallback(async () => {
    await unlockGlobalAudio();
    const room = roomRef.current;
    if (!room) {
      await resumeAllAttachedAudio();
      return;
    }
    try {
      await room.startAudio();
      await resumeAllAttachedAudio();
      setAudioPlaybackBlocked(!room.canPlaybackAudio);
    } catch {
      await resumeAllAttachedAudio();
      setAudioPlaybackBlocked(!room.canPlaybackAudio);
    }
  }, [resumeAllAttachedAudio]);

  const disconnectVoice = useCallback(async () => {
    const room = roomRef.current;
    roomRef.current = null;
    micPublishingRef.current = null;
    if (room) {
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
      } catch {
        // Ignore cleanup errors
      }
      try {
        await room.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    if (audioSinkRef.current) {
      audioSinkRef.current.innerHTML = '';
      audioSinkRef.current.remove();
      audioSinkRef.current = null;
    }
    setActiveSpeakerIds(new Set());
    setAudioPlaybackBlocked(false);
    setMicError(null);
    setVoiceStatus('idle');
  }, []);

  // Connect to LiveKit whenever entering an active voice room
  useEffect(() => {
    configWarningShownRef.current = false;
    if (!enabled || !roomId || roomId === '__default__') {
      void disconnectVoice();
      return;
    }

    let cancelled = false;
    let activeRoom: Room | null = null;

    const connectToVoiceRoom = async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setVoiceStatus('idle');
        return;
      }

      setVoiceStatus('connecting');
      void unlockGlobalAudio();

      let idToken = '';
      try {
        idToken = await currentUser.getIdToken();
      } catch {
        if (!cancelled) setVoiceStatus('error');
        return;
      }

      let payload: LiveKitTokenResponse = {};
      let resolvedWsUrl = '';
      const primaryEndpoint = apiUrl('/api/livekit/token');
      const fallbackEndpoint = 'https://135-126-204-236.sslip.io/api/livekit/token';
      const endpointsToTry =
        primaryEndpoint === fallbackEndpoint
          ? [primaryEndpoint]
          : [primaryEndpoint, fallbackEndpoint];

      let lastErrMsg = '';
      let fetchedOk = false;

      for (let i = 0; i < endpointsToTry.length; i++) {
        const endpoint = endpointsToTry[i];
        const isCrossOrigin = /^https?:\/\//i.test(endpoint);
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            credentials: isCrossOrigin ? 'omit' : 'same-origin',
            redirect: 'manual',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              roomId,
              participantName: displayNameRef.current,
            }),
            signal: controller.signal,
          });
          if (resp.type === 'opaqueredirect' || (resp.status >= 300 && resp.status < 400)) {
            lastErrMsg = 'إطار المعاينة يمنع طلب الصوت المباشر — جرّب فتح التطبيق المثبّت (APK) أو رابط الموقع مباشرة';
            continue;
          }
          const text = await resp.text();
          try {
            payload = (text ? JSON.parse(text) : {}) as LiveKitTokenResponse;
          } catch {
            payload = { ok: false, error: `استجابة غير صالحة من خادم الصوت (${resp.status})` };
          }
          resolvedWsUrl = normalizeLiveKitWsUrl(payload.wsUrl || payload.url);
          if (resp.ok && payload.ok !== false && payload.token && resolvedWsUrl) {
            fetchedOk = true;
            break;
          }
          lastErrMsg =
            payload.error ||
            `تعذر الاتصال بخادم التوكين الصوتي (${resp.status})`;
          // Do not mask explicit 401/400/503 JSON errors by silently ignoring them on primary
          if (resp.status === 401 || resp.status === 400) {
            break;
          }
        } catch (fetchErr) {
          const aborted = fetchErr instanceof Error && fetchErr.name === 'AbortError';
          lastErrMsg = aborted
            ? 'انتهت مهلة الاتصال بخادم الصوت المباشر'
            : isCrossOrigin
              ? 'تعذر الوصول إلى خادم الصوت (تحقق من CORS أو اتصال الإنترنت)'
              : 'تعذر الوصول إلى خادم الصوت داخل المعاينة';
        } finally {
          window.clearTimeout(timeoutId);
        }
      }

      if (!fetchedOk) {
        if (!cancelled) {
          setVoiceStatus('error');
          if (!configWarningShownRef.current) {
            configWarningShownRef.current = true;
            notifyRef.current?.(lastErrMsg || 'تعذر الاتصال بخادم الصوت المباشر');
          }
        }
        return;
      }

      if (cancelled) return;

      const room = new Room({
        adaptiveStream: false,
        dynacast: false,
        stopLocalTrackOnUnpublish: true,
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      activeRoom = room;
      roomRef.current = room;
      micPublishingRef.current = null;

      room.on(RoomEvent.TrackPublished, (publication: RemoteTrackPublication) => {
        if (cancelled) return;
        if (publication.kind === Track.Kind.Audio && !publication.isSubscribed) {
          try {
            publication.setSubscribed(true);
          } catch {
            // LiveKit autoSubscribe handles this if already subscribed
          }
        }
      });

      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (cancelled) return;
        attachRemoteAudioTrack(track);
        void room
          .startAudio()
          .then(async () => {
            await resumeAllAttachedAudio();
            if (!cancelled) setAudioPlaybackBlocked(!room.canPlaybackAudio);
          })
          .catch(() => {
            if (!cancelled) setAudioPlaybackBlocked(true);
          });
      });

      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        detachRemoteAudioTrack(track);
      });

      const syncSpeakers = () => {
        if (cancelled) return;
        const ids = new Set<string>();
        if (room.localParticipant.isSpeaking) {
          ids.add(room.localParticipant.identity);
        }
        room.remoteParticipants.forEach((p) => {
          if (p.isSpeaking) ids.add(p.identity);
        });
        room.activeSpeakers.forEach((s) => ids.add(s.identity));
        setActiveSpeakerIds(ids);
      };

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        if (cancelled) return;
        const ids = new Set<string>(speakers.map((s) => s.identity));
        if (room.localParticipant.isSpeaking) ids.add(room.localParticipant.identity);
        setActiveSpeakerIds(ids);
      });

      room.on(RoomEvent.ParticipantConnected, (participant) => {
        participant.on(ParticipantEvent.IsSpeakingChanged, syncSpeakers);
      });
      room.localParticipant.on(ParticipantEvent.IsSpeakingChanged, syncSpeakers);

      room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        if (cancelled) return;
        setAudioPlaybackBlocked(!room.canPlaybackAudio);
        if (room.canPlaybackAudio) {
          void resumeAllAttachedAudio();
        }
      });

      room.on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
        if (cancelled) return;
        if (state === ConnectionState.Connected) {
          setVoiceStatus('connected');
        } else if (state === ConnectionState.Reconnecting) {
          setVoiceStatus('reconnecting');
        } else if (state === ConnectionState.Connecting) {
          setVoiceStatus('connecting');
        } else {
          setVoiceStatus('idle');
          setActiveSpeakerIds(new Set());
        }
      });

      try {
        await room.connect(resolvedWsUrl, payload.token ?? '', {
          autoSubscribe: true,
        });
        if (cancelled) {
          await room.disconnect();
          return;
        }
        setVoiceStatus('connected');
        room.remoteParticipants.forEach((p) => {
          p.on(ParticipantEvent.IsSpeakingChanged, syncSpeakers);
        });

        // Attach any audio tracks that were already subscribed during connect
        room.remoteParticipants.forEach((participant) => {
          participant.audioTrackPublications.forEach((pub) => {
            if (!pub.isSubscribed) {
              try {
                pub.setSubscribed(true);
              } catch {
                // Ignore
              }
            }
            if (pub.track && pub.track.kind === Track.Kind.Audio) {
              attachRemoteAudioTrack(pub.track as RemoteTrack);
            }
          });
        });

        try {
          await room.startAudio();
          await resumeAllAttachedAudio();
          if (!cancelled) setAudioPlaybackBlocked(!room.canPlaybackAudio);
        } catch {
          if (!cancelled) setAudioPlaybackBlocked(true);
        }
      } catch (err) {
        console.error('LiveKit voice connection failed:', err);
        if (!cancelled) {
          setVoiceStatus('error');
          notifyRef.current?.('تعذر الاتصال بسيرفر الصوت المباشر — تحقق من حالة السيرفر');
        }
      }
    };

    void connectToVoiceRoom();

    return () => {
      cancelled = true;
      if (activeRoom) {
        if (roomRef.current === activeRoom) {
          roomRef.current = null;
        }
        micPublishingRef.current = null;
        void activeRoom.disconnect();
      }
      if (audioSinkRef.current) {
        audioSinkRef.current.innerHTML = '';
        audioSinkRef.current.remove();
        audioSinkRef.current = null;
      }
      setActiveSpeakerIds(new Set());
      setAudioPlaybackBlocked(false);
    };
  }, [enabled, roomId, authUid, retryNonce, attachRemoteAudioTrack, detachRemoteAudioTrack, disconnectVoice, resumeAllAttachedAudio]);

  // Silently unlock audio playback on any touch/tap/click while in a voice room (no nagging prompt)
  useEffect(() => {
    if (!enabled || !roomId || roomId === '__default__') return;
    const handleGesture = () => {
      void unlockAudio();
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('touchstart', handleGesture, { passive: true });
    window.addEventListener('click', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
      window.removeEventListener('click', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [enabled, roomId, unlockAudio]);

  // Gesture-safe direct microphone activation (essential for iOS Safari / preview iframes)
  const enableMic = useCallback(async (): Promise<boolean> => {
    await unlockGlobalAudio();
    const room = roomRef.current;
    if (!room || voiceStatus !== 'connected') {
      if (voiceStatus === 'error' || voiceStatus === 'idle') {
        retryVoice();
      }
      return false;
    }

    micPublishingRef.current = true;
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
      setMicError(null);
      try {
        await room.startAudio();
        await resumeAllAttachedAudio();
        setAudioPlaybackBlocked(!room.canPlaybackAudio);
      } catch {
        // Ignore playback unlock failure here; audio sink handles fallback
      }
      return true;
    } catch (err) {
      micPublishingRef.current = false;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicError('denied');
        notifyRef.current?.(
          'تم منع الميكروفون — اسمح بالصلاحية من إعدادات المتصفح أو افتح التطبيق المثبّت (APK) / رابط الموقع مباشرة',
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMicError('not_found');
        notifyRef.current?.('لم يتم العثور على ميكروفون متصل بجهازك');
      } else {
        setMicError('other');
        notifyRef.current?.('تعذر تشغيل الميكروفون — تأكد من إعدادات الصوت في جهازك');
      }
      return false;
    }
  }, [voiceStatus, retryVoice, resumeAllAttachedAudio]);

  // Auto-retry microphone publication once browser permission becomes granted or page regains focus
  useEffect(() => {
    if (!enabled || !isOnMicSeat || isMuted || voiceStatus !== 'connected') return;

    let permStatus: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (permStatus?.state === 'granted') {
        micPublishingRef.current = null;
        setMicError(null);
        setMicRetryNonce((n) => n + 1);
      }
    };

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          permStatus = status;
          status.addEventListener('change', handlePermChange);
        })
        .catch(() => {
          // Safari older versions throw on 'microphone' query
        });
    }

    const handleResume = () => {
      if (document.visibilityState === 'visible' && micError === 'denied') {
        micPublishingRef.current = null;
        setMicRetryNonce((n) => n + 1);
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      permStatus?.removeEventListener('change', handlePermChange);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [enabled, isOnMicSeat, isMuted, voiceStatus, micError]);

  // Sync live microphone publishing strictly with mic seat occupancy & mute state
  useEffect(() => {
    const room = roomRef.current;
    if (!room || voiceStatus !== 'connected') return;

    const shouldPublishMic = isOnMicSeat && !isMuted;
    if (!shouldPublishMic) {
      setMicError(null);
    }
    if (micPublishingRef.current === shouldPublishMic) return;
    micPublishingRef.current = shouldPublishMic;

    let aborted = false;

    const applyMicState = async () => {
      try {
        if (shouldPublishMic) {
          await unlockGlobalAudio();
        }
        await room.localParticipant.setMicrophoneEnabled(shouldPublishMic);
        if (!aborted && shouldPublishMic) {
          setMicError(null);
          void room
            .startAudio()
            .then(async () => {
              await resumeAllAttachedAudio();
              if (!aborted) setAudioPlaybackBlocked(!room.canPlaybackAudio);
            })
            .catch(() => {});
        }
      } catch (err) {
        micPublishingRef.current = false;
        if (aborted || !shouldPublishMic) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setMicError('denied');
          notifyRef.current?.(
            'يرجى السماح بصلاحية الميكروفون ثم الضغط على «اضغط لتفعيل المايك»',
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setMicError('not_found');
          notifyRef.current?.('لم يتم العثور على ميكروفون متصل بجهازك');
        } else {
          setMicError('other');
          notifyRef.current?.('تعذر تشغيل الميكروفون — تأكد من إعدادات الصوت في جهازك');
        }
      }
    };

    void applyMicState();

    return () => {
      aborted = true;
    };
  }, [voiceStatus, isOnMicSeat, isMuted, micRetryNonce, resumeAllAttachedAudio]);

  // Instant local voice activity meter using the live published mic track.
  // Reuses sharedAudioContext so we NEVER create a second AudioContext that disrupts iOS Safari WebRTC audio routing.
  useEffect(() => {
    if (!enabled || !isOnMicSeat || isMuted || !authUid) {
      setLocalSpeaking(false);
      return;
    }
    let stopped = false;
    let rafId = 0;
    let source: MediaStreamAudioSourceNode | null = null;
    let attachedTrackId = '';

    const tick = () => {
      if (stopped) return;
      const room = roomRef.current;
      const pub = room?.localParticipant.getTrackPublication(Track.Source.Microphone);
      const mediaTrack = pub?.track?.mediaStreamTrack;
      if (
        mediaTrack &&
        mediaTrack.readyState === 'live' &&
        mediaTrack.id !== attachedTrackId &&
        sharedAudioContext &&
        sharedAudioContext.state === 'running'
      ) {
        attachedTrackId = mediaTrack.id;
        try {
          source?.disconnect();
          const analyser = sharedAudioContext.createAnalyser();
          analyser.fftSize = 256;
          const stream = new MediaStream([mediaTrack]);
          source = sharedAudioContext.createMediaStreamSource(stream);
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const checkLevel = () => {
            if (stopped || !sharedAudioContext || sharedAudioContext.state !== 'running' || mediaTrack.readyState !== 'live') {
              setLocalSpeaking(false);
              return;
            }
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const avg = sum / data.length;
            setLocalSpeaking(avg > 8);
            rafId = window.requestAnimationFrame(checkLevel);
          };
          rafId = window.requestAnimationFrame(checkLevel);
          return;
        } catch {
          // LiveKit's IsSpeakingChanged / ActiveSpeakersChanged events remain active as fallback
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startTimer = window.setTimeout(tick, 450);
    return () => {
      stopped = true;
      window.clearTimeout(startTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
      source?.disconnect();
      setLocalSpeaking(false);
    };
  }, [enabled, isOnMicSeat, isMuted, voiceStatus, authUid]);

  const mergedSpeakerIds = (() => {
    if (!localSpeaking || !authUid) return activeSpeakerIds;
    if (activeSpeakerIds.has(authUid)) return activeSpeakerIds;
    const next = new Set(activeSpeakerIds);
    next.add(authUid);
    return next;
  })();

  return {
    voiceStatus,
    micError,
    activeSpeakerIds: mergedSpeakerIds,
    audioPlaybackBlocked,
    unlockAudio,
    enableMic,
    retryVoice,
    disconnectVoice,
  };
}
