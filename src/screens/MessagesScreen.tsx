import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Volume2,
  ChevronRight,
  Send,
  Mic,
  Image as ImageIcon,
  Play,
  Pause,
  Trash2,
  Loader2,
  X,
  UserPlus,
} from 'lucide-react';
import { APP_IMAGES } from '../data/assets';
import type { ChatThread, ScreenRoute } from '../types/app';
import type { SystemNotificationDoc } from '../lib/appFirestore';
import { AvatarCircle, RoyalImage } from '../components/AvatarWithFrame';
import { useResolvedMediaUrl } from '../services/firestoreMediaStore';
import { VipMiniBadge } from '../components/LuxuryAssets';

interface MessagesListProps {
  threads: ChatThread[];
  unreadNotificationsCount?: number;
  onNavigate: (route: ScreenRoute) => void;
}

export const MessagesScreen: React.FC<MessagesListProps> = ({
  threads,
  unreadNotificationsCount = 0,
  onNavigate,
}) => {
  return (
    <div className="relative min-h-screen w-full pb-28">
      <div className="fixed inset-0 -z-10 pointer-events-none">
        <RoyalImage
          src={APP_IMAGES.royalStage}
          alt="خلفية الرسائل الملكية"
          className="w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#2B070C]/75 via-[#18050A]/88 to-[#0B0614]" />
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6">
        <h1 className="text-2xl font-extrabold text-white mb-5">الرسائل</h1>

        {/* System & Team Cards */}
        <div className="grid grid-cols-2 gap-3.5 mb-6">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'systemChat', kind: 'system' })}
            className="relative h-18 rounded-2xl bg-[#1A0D16]/85 hover:bg-[#271220] border border-[#FFD700]/25 px-4 flex items-center justify-between transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-[#FFF3B0]">
                <Bell className="w-5 h-5" />
              </div>
              <span className="text-sm sm:text-base font-bold text-white">رسالة النظام</span>
            </div>
            {unreadNotificationsCount > 0 && (
              <span className="min-w-[22px] h-5.5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-extrabold flex items-center justify-center tabular-nums shadow">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ name: 'systemChat', kind: 'team' })}
            className="h-18 rounded-2xl bg-[#1A0D16]/85 hover:bg-[#271220] border border-[#FFD700]/25 px-4 flex items-center justify-between transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-[#FFF3B0]">
                <Volume2 className="w-5 h-5" />
              </div>
              <span className="text-sm sm:text-base font-bold text-white">رسالة الفريق</span>
            </div>
          </button>
        </div>

        {/* Private Message Threads */}
        <div className="rounded-2xl bg-[#140A12]/70 backdrop-blur-md border border-white/[0.08] divide-y divide-white/[0.07] overflow-hidden">
          {threads.length === 0 ? (
            <div className="py-14 px-6 text-center text-sm text-white/55">
              لا توجد محادثات خاصة بعد
            </div>
          ) : (
            threads.map((thr) => (
              <button
                key={thr.id}
                type="button"
                onClick={() => onNavigate({ name: 'directChat', threadId: thr.id })}
                className="w-full px-4 py-4 flex items-center justify-between gap-3.5 hover:bg-white/[0.05] transition-colors text-right cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <AvatarCircle
                    src={thr.avatarSrc}
                    alt={thr.name}
                    initials={thr.initials}
                    hue={thr.hue}
                    frameUrl={thr.peerFrameUrl}
                    frameKind={thr.peerFrameKind}
                    sizeClass="w-13 h-13"
                    ringClass="border border-[#FFD700]/40"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-base font-bold text-white truncate">{thr.name}</span>
                      {(thr.vipTier ?? 0) > 0 && (
                        <VipMiniBadge tier={thr.vipTier!} className="scale-90 origin-right" />
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-white/65 truncate">{thr.preview}</p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="text-[11px] text-white/50 tabular-nums whitespace-nowrap">
                    {thr.time}
                  </span>
                  {thr.unread > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                      {thr.unread}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const SystemChatScreen: React.FC<{
  kind: 'system' | 'team';
  notifications?: SystemNotificationDoc[];
  onOpenUser?: (uid: string) => void;
  onMarkRead?: (notifId: string) => void;
  onBack: () => void;
}> = ({ kind, notifications = [], onOpenUser, onMarkRead, onBack }) => {
  const formatNotifTime = (n: SystemNotificationDoc) => {
    const dt = n.createdAt?.toDate?.();
    if (!dt) return 'الآن';
    return `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen w-full bg-[#070B18] pb-12">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
        <header className="relative flex items-center justify-center h-14 mb-6 border-b border-white/[0.08]">
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
          <h1 className="text-lg font-extrabold text-white">
            {kind === 'system' ? 'رسالة النظام' : 'رسالة الفريق'}
          </h1>
        </header>

        {kind === 'team' ? (
          <div className="rounded-3xl bg-[#1A152E] border border-[#FFD700]/35 overflow-hidden shadow-2xl">
            <div className="relative h-40 overflow-hidden bg-gradient-to-br from-[#4C1D95] via-[#2B0C4E] to-[#120722] flex items-end p-5">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,215,0,0.22),transparent_60%)]" />
              <h2 className="relative text-xl font-extrabold gold-gradient-text">
                رسائل فريق لمتنا الرسمي
              </h2>
            </div>
            <div className="p-6 text-sm sm:text-base leading-relaxed text-white/90 space-y-3">
              <p>أهلاً بكم في منصة لمتنا الصوتية،</p>
              <p>
                ستصلك هنا كافة الإعلانات والتحديثات الرسمية الصادرة من إدارة المنصة، وفعاليات نهاية الشهر ومكافآت الشحن والـ VIP.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {notifications.length === 0 ? (
              <div className="rounded-2xl bg-[#1A1C2E] border border-white/[0.08] py-14 px-6 text-center text-sm text-white/55">
                لا توجد إشعارات من النظام حاليًا
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.read) onMarkRead?.(n.id);
                    if (n.fromUid) onOpenUser?.(n.fromUid);
                  }}
                  className={`w-full text-right rounded-2xl border p-4 flex items-center gap-3.5 transition-colors cursor-pointer ${
                    n.read
                      ? 'bg-[#141728] border-white/[0.08] hover:bg-[#1B1F36]'
                      : 'bg-[#22173B] border-[#FFD700]/40 hover:bg-[#2C1E4A]'
                  }`}
                >
                  <AvatarCircle
                    src={n.fromAvatar}
                    alt={n.fromName}
                    initials={(n.fromName[0] || 'م').toUpperCase()}
                    sizeClass="w-12 h-12"
                    ringClass="border border-[#FFD700]/50"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <UserPlus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-sm font-extrabold text-white truncate">
                          {n.fromName}
                        </span>
                        {n.fromAccountId && (
                          <span
                            className="text-[11px] text-amber-200/75 tabular-nums shrink-0"
                            dir="ltr"
                          >
                            ID:{n.fromAccountId}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-white/45 tabular-nums shrink-0">
                        {formatNotifTime(n)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-white/85 leading-relaxed">{n.text}</p>
                    <p className="text-[11px] text-purple-300/80 mt-1">
                      اضغط لعرض الملف الشخصي والمتابعة المتبادلة
                    </p>
                  </div>
                  {!n.read && <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

const VoiceMessageBubble: React.FC<{
  audioUrl: string;
  durationSec?: number;
  fromMe: boolean;
}> = ({ audioUrl, durationSec = 0, fromMe }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDur, setTotalDur] = useState(durationSec);
  const [loadFailed, setLoadFailed] = useState(false);

  const resolvedAudioUrl = useResolvedMediaUrl(audioUrl);

  useEffect(() => {
    setLoadFailed(false);
    setPlaying(false);
    setProgress(0);
    setCurrentTime(0);
    setTotalDur(durationSec);
    if (!resolvedAudioUrl) return;

    const audio = new Audio();
    audio.preload = 'metadata';
    audio.src = resolvedAudioUrl;
    audioRef.current = audio;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalDur(audio.duration);
      }
    };
    const onTime = () => {
      setCurrentTime(audio.currentTime);
      const dur =
        Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationSec || 1;
      setProgress(Math.min(100, (audio.currentTime / dur) * 100));
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      setCurrentTime(0);
    };
    const onError = () => {
      setPlaying(false);
      setLoadFailed(true);
    };

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audioRef.current = null;
    };
  }, [resolvedAudioUrl, durationSec]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      setLoadFailed(false);
      audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => {
          setPlaying(false);
          setLoadFailed(true);
        });
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : totalDur;
    if (!dur || dur <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * dur;
    setCurrentTime(audio.currentTime);
    setProgress(ratio * 100);
  };

  return (
    <div className="flex items-center gap-3 min-w-[190px] sm:min-w-[230px] py-0.5">
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل الرسالة الصوتية'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
          fromMe
            ? 'bg-white/25 hover:bg-white/35 text-white'
            : 'bg-purple-500/30 hover:bg-purple-500/45 text-purple-100'
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1.5">
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="تقديم الرسالة الصوتية"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          dir="ltr"
          className="h-2 rounded-full bg-white/20 overflow-hidden cursor-pointer"
        >
          <div
            className="h-full rounded-full bg-[#FFE066] transition-[width] duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] opacity-85 tabular-nums">
          <span>{loadFailed ? 'تعذر تشغيل الصوت' : 'رسالة صوتية'}</span>
          <span>{formatDuration(playing ? currentTime : totalDur || durationSec)}</span>
        </div>
      </div>
    </div>
  );
};

export const DirectChatScreen: React.FC<{
  thread: ChatThread;
  messagesOverride?: ChatThread['messages'];
  onSend: (text: string) => void;
  onSendImage?: (file: File) => Promise<void> | void;
  onSendVoice?: (blob: Blob, mimeType: string, durationSec: number) => Promise<void> | void;
  onOpenProfile?: (peerUid: string) => void;
  onBack: () => void;
}> = ({
  thread,
  messagesOverride,
  onSend,
  onSendImage,
  onSendVoice,
  onOpenProfile,
  onBack,
}) => {
  const [draft, setDraft] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const cancelRecordingRef = useRef<boolean>(false);

  const messages = messagesOverride ?? thread.messages;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Cleanup recorder on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelRecordingRef.current = true;
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setDraft('');
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSendImage) return;
    setMicError(null);
    setUploadingImage(true);
    try {
      await onSendImage(file);
    } finally {
      setUploadingImage(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!onSendVoice || recording || uploadingVoice) return;
    setMicError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError('التسجيل الصوتي غير مدعوم في هذا المتصفح');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelRecordingRef.current = false;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime =
        typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || ''
          : '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);

        const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartMsRef.current) / 1000));
        setRecordSeconds(0);

        if (cancelRecordingRef.current || chunksRef.current.length === 0) {
          chunksRef.current = [];
          return;
        }

        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        if (blob.size < 100) return;

        setUploadingVoice(true);
        try {
          await onSendVoice(blob, mime, elapsedSec);
        } finally {
          setUploadingVoice(false);
        }
      };

      recordStartMsRef.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);
      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
        setRecordSeconds(secs);
        if (secs >= 120 && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          cancelRecordingRef.current = false;
          mediaRecorderRef.current.stop();
        }
      }, 250);
    } catch {
      setMicError('يرجى السماح بصلاحية الميكروفون لإرسال رسالة صوتية');
    }
  };

  const stopAndSendVoice = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const cancelVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      setRecording(false);
      setRecordSeconds(0);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#070B18] flex flex-col">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePickImage}
      />

      <header className="sticky top-0 z-10 bg-[#0D1022]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => thread.peerUid && onOpenProfile?.(thread.peerUid)}
              className="flex items-center gap-3 min-w-0 cursor-pointer text-right"
            >
              <AvatarCircle
                src={thread.avatarSrc}
                alt={thread.name}
                initials={thread.initials}
                hue={thread.hue}
                frameUrl={thread.peerFrameUrl}
                frameKind={thread.peerFrameKind}
                animateFrame
                sizeClass="w-10 h-10"
              />
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-white truncate">{thread.name}</span>
                {(thread.vipTier ?? 0) > 0 && (
                  <VipMiniBadge tier={thread.vipTier!} className="scale-90 shrink-0" />
                )}
              </div>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 space-y-3 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="py-16 text-center text-xs sm:text-sm text-white/45">
            ابدأ المحادثة مع {thread.name} عبر الرسائل النصية أو الصور أو التسجيلات الصوتية
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.fromMe ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm ${
                  msg.fromMe
                    ? 'bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white'
                    : 'bg-[#1C1F33] text-white/95 border border-white/10'
                }`}
              >
                {msg.type === 'image' && msg.imageUrl ? (
                  <button
                    type="button"
                    onClick={() => setPreviewImageUrl(msg.imageUrl!)}
                    className="block rounded-xl overflow-hidden cursor-pointer"
                  >
                    <RoyalImage
                      src={msg.imageUrl}
                      alt="صورة مرسلة"
                      className="max-h-64 max-w-full rounded-xl object-cover"
                    />
                  </button>
                ) : msg.type === 'voice' && msg.audioUrl ? (
                  <VoiceMessageBubble
                    audioUrl={msg.audioUrl}
                    durationSec={msg.audioDurationSec}
                    fromMe={msg.fromMe}
                  />
                ) : (
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                )}
                <p className="text-[10px] opacity-65 mt-1 tabular-nums">{msg.time}</p>
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Bottom Input Bar (RTL: Far Right = Mic, Middle = Input + Send, Left of Send = Image Gallery) */}
      <div className="sticky bottom-0 bg-[#0D1022]/95 backdrop-blur-md border-t border-white/10 p-3">
        {micError && (
          <p className="max-w-2xl mx-auto text-[11px] text-rose-300 text-center mb-2">{micError}</p>
        )}

        {(uploadingImage || uploadingVoice) && !recording && (
          <div className="max-w-2xl mx-auto flex items-center justify-center gap-2 text-[11px] text-purple-200/85 mb-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{uploadingVoice ? 'جارٍ إرسال التسجيل الصوتي...' : 'جارٍ إرسال الصورة...'}</span>
          </div>
        )}

        {recording ? (
          <div className="max-w-2xl mx-auto flex items-center gap-2.5">
            <button
              type="button"
              onClick={cancelVoiceRecording}
              aria-label="إلغاء التسجيل"
              className="w-11 h-11 rounded-full bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/40 flex items-center justify-center text-rose-300 cursor-pointer shrink-0"
            >
              <Trash2 className="w-5 h-5" />
            </button>

            <div className="flex-1 h-11 rounded-full bg-rose-950/55 border border-rose-400/40 px-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-rose-100 truncate">جارٍ التسجيل الصوتي...</span>
                <div className="hidden sm:flex items-center gap-0.5 h-4">
                  <span className="w-0.5 h-2 bg-rose-300 rounded-full animate-pulse" />
                  <span className="w-0.5 h-4 bg-rose-400 rounded-full animate-pulse" />
                  <span className="w-0.5 h-3 bg-rose-300 rounded-full animate-pulse" />
                  <span className="w-0.5 h-4 bg-rose-400 rounded-full animate-pulse" />
                  <span className="w-0.5 h-2 bg-rose-300 rounded-full animate-pulse" />
                </div>
              </div>
              <span className="text-sm font-extrabold text-white tabular-nums shrink-0">
                {formatDuration(recordSeconds)}
              </span>
            </div>

            <button
              type="button"
              onClick={stopAndSendVoice}
              aria-label="إرسال التسجيل الصوتي"
              className="w-11 h-11 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center text-white cursor-pointer shrink-0 shadow-lg"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto flex items-center gap-2">
            {/* 1. Far Right in RTL: Voice Recorder Mic Button */}
            <button
              type="button"
              onClick={startVoiceRecording}
              disabled={!onSendVoice || uploadingVoice}
              aria-label="تسجيل رسالة صوتية"
              className="w-11 h-11 rounded-full bg-white/10 hover:bg-rose-500/25 border border-white/15 flex items-center justify-center text-white hover:text-rose-200 cursor-pointer shrink-0 disabled:opacity-50"
            >
              {uploadingVoice ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            {/* 2. Middle: Text Input */}
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
              placeholder="اكتب رسالتك..."
              className="flex-1 h-11 rounded-full bg-white/10 px-4 text-sm text-white placeholder:text-white/45 focus:outline-none focus:ring-1 focus:ring-purple-400"
            />

            {/* 3. Send Text Button */}
            <button
              type="button"
              onClick={handleSubmit}
              aria-label="إرسال"
              className="w-11 h-11 rounded-full bg-purple-600 hover:bg-purple-500 flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>

            {/* 4. Left of Send Button in RTL: Image Gallery Picker */}
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={!onSendImage || uploadingImage}
              aria-label="إرسال صورة من المعرض"
              className="w-11 h-11 rounded-full bg-white/10 hover:bg-sky-500/25 border border-white/15 flex items-center justify-center text-white hover:text-sky-200 cursor-pointer shrink-0 disabled:opacity-50"
            >
              {uploadingImage ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ImageIcon className="w-5 h-5" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Fullscreen Image Lightbox */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
          onClick={() => setPreviewImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImageUrl(null)}
            aria-label="إغلاق"
            className="absolute top-5 left-5 w-11 h-11 rounded-full bg-white/15 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <RoyalImage
            src={previewImageUrl}
            alt="معاينة الصورة"
            className="max-w-full max-h-[88vh] rounded-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
