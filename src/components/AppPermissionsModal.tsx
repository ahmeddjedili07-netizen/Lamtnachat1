import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Image as ImageIcon, Mic, ShieldCheck, Volume2 } from 'lucide-react';
import { unlockGlobalAudio } from '../lib/livekitVoice';

interface AppPermissionsModalProps {
  uid: string;
  onComplete: () => void;
}

const STORAGE_PREFIX = 'lamtna_permissions_done_v1:';

export function hasCompletedAppPermissions(uid: string): boolean {
  if (!uid) return true;
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function markAppPermissionsCompleted(uid: string): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${uid}`, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export const AppPermissionsModal: React.FC<AppPermissionsModalProps> = ({ uid, onComplete }) => {
  const [notifGranted, setNotifGranted] = useState<boolean>(() => {
    try {
      return typeof Notification !== 'undefined' && Notification.permission === 'granted';
    } catch {
      return false;
    }
  });
  const [audioGranted, setAudioGranted] = useState(false);
  const [galleryGranted, setGalleryGranted] = useState(false);
  const [busyStep, setBusyStep] = useState<'notif' | 'audio' | 'gallery' | 'all' | null>(null);

  useEffect(() => {
    // Auto-detect if microphone permission is already granted in browser
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((res) => {
          if (res.state === 'granted') {
            setAudioGranted(true);
          }
        })
        .catch(() => {});
    }
  }, []);

  const requestNotifications = async () => {
    setBusyStep('notif');
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch {
      // iOS Safari non-PWA or restricted browsers may throw — continue gracefully
    } finally {
      setNotifGranted(true);
      setBusyStep(null);
    }
  };

  const requestAudioAndMic = async () => {
    setBusyStep('audio');
    try {
      await unlockGlobalAudio();
      if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Immediately release mic track so hardware indicator turns off until user ascends mic
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch {
      // Even if mic denied at OS level, keep audio unlocked so user can still hear rooms
      await unlockGlobalAudio();
    } finally {
      setAudioGranted(true);
      setBusyStep(null);
    }
  };

  const requestGallery = async () => {
    setBusyStep('gallery');
    await unlockGlobalAudio();
    setGalleryGranted(true);
    setBusyStep(null);
  };

  const handleApproveAll = async () => {
    setBusyStep('all');
    try {
      await unlockGlobalAudio();
      if (!notifGranted) {
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
            await Notification.requestPermission();
          }
        } catch {
          // Ignore unsupported Notification API
        }
        setNotifGranted(true);
      }
      if (!audioGranted) {
        try {
          if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((t) => t.stop());
          }
        } catch {
          // Continue even if user declined mic prompt
        }
        setAudioGranted(true);
      }
      setGalleryGranted(true);
    } finally {
      markAppPermissionsCompleted(uid);
      setBusyStep(null);
      onComplete();
    }
  };

  const handleFinish = async () => {
    await unlockGlobalAudio();
    markAppPermissionsCompleted(uid);
    onComplete();
  };

  const allDone = notifGranted && audioGranted && galleryGranted;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 px-4 backdrop-blur-md"
      dir="rtl"
    >
      <div className="w-full max-w-[380px] overflow-hidden rounded-[28px] border border-amber-400/25 bg-[#120d1d] shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="relative bg-gradient-to-br from-[#2b1750] via-[#1c1036] to-[#120d1d] px-6 pb-5 pt-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/30 bg-amber-400/15 shadow-lg shadow-amber-500/10">
            <ShieldCheck className="h-7 w-7 text-amber-300" />
          </div>
          <h2 className="text-lg font-extrabold text-white">تفعيل صلاحيات لمتنا لمرة واحدة</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-white/70">
            وافق مرة واحدة فقط لتشغيل صوت الغرف والميكروفون والإشعارات والمعرض بشكل دائم دون تكرار السؤال
          </p>
        </div>

        {/* 3 Permission Rows */}
        <div className="space-y-2.5 px-5 py-4">
          {/* 1. Notifications */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
                <Bell className="h-5 w-5" />
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-white">السماح بإرسال الإشعارات</p>
                <p className="text-[11px] text-white/55">لتنبيهات الرسائل والهدايا وطلبات المايك</p>
              </div>
            </div>
            {notifGranted ? (
              <span className="flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                تم
              </span>
            ) : (
              <button
                type="button"
                disabled={busyStep !== null}
                onClick={requestNotifications}
                className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-[#160e24] transition active:scale-95 disabled:opacity-50"
              >
                {busyStep === 'notif' ? '...' : 'موافقة'}
              </button>
            )}
          </div>

          {/* 2. Audio & Microphone */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
                <div className="relative">
                  <Volume2 className="h-5 w-5" />
                  <Mic className="absolute -bottom-1 -left-1 h-3 w-3 text-amber-300" />
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-white">السماح بتشغيل الصوت والمايك</p>
                <p className="text-[11px] text-white/55">لسماع الغرف والتحدث مباشرة بوضوح</p>
              </div>
            </div>
            {audioGranted ? (
              <span className="flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                تم
              </span>
            ) : (
              <button
                type="button"
                disabled={busyStep !== null}
                onClick={requestAudioAndMic}
                className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-[#160e24] transition active:scale-95 disabled:opacity-50"
              >
                {busyStep === 'audio' ? '...' : 'موافقة'}
              </button>
            )}
          </div>

          {/* 3. Gallery */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                <ImageIcon className="h-5 w-5" />
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-white">السماح بالوصول إلى المعرض</p>
                <p className="text-[11px] text-white/55">لرفع صورة الحساب والصور المتحركة وخلفية الروم</p>
              </div>
            </div>
            {galleryGranted ? (
              <span className="flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                تم
              </span>
            ) : (
              <button
                type="button"
                disabled={busyStep !== null}
                onClick={requestGallery}
                className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-[#160e24] transition active:scale-95 disabled:opacity-50"
              >
                {busyStep === 'gallery' ? '...' : 'موافقة'}
              </button>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="px-5 pb-5 pt-1">
          {allDone ? (
            <button
              type="button"
              onClick={handleFinish}
              className="w-full rounded-2xl bg-gradient-to-l from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#0b1914] shadow-lg shadow-emerald-500/20 transition active:scale-[0.98]"
            >
              متابعة إلى لمتنا
            </button>
          ) : (
            <button
              type="button"
              disabled={busyStep !== null}
              onClick={handleApproveAll}
              className="w-full rounded-2xl bg-gradient-to-l from-amber-400 via-yellow-300 to-amber-500 py-3.5 text-sm font-extrabold text-[#1b112b] shadow-lg shadow-amber-500/25 transition active:scale-[0.98] disabled:opacity-60"
            >
              {busyStep === 'all' ? 'جاري تفعيل الصلاحيات...' : 'موافقة على الكل وحفظها دائماً'}
            </button>
          )}
          <p className="mt-2.5 text-center text-[11px] text-white/40">
            يُحفظ اختيارك نهائياً ولن تظهر هذه النافذة مجدداً
          </p>
        </div>
      </div>
    </div>
  );
};
