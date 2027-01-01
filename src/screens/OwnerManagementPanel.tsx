import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Flag,
  Image as ImageIcon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCircle2,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  isUserAdminEmail,
  OWNER_EMAILS,
  type FirestoreUserWallet,
} from '../lib/walletFirestore';
import {
  adminUpdateProfilePhoto,
  adminUpdateRoomCover,
  deleteReport,
  subscribePublicProfiles,
  subscribeReports,
  subscribeRooms,
  updateReportStatus,
  type PublicProfileDoc,
  type UserReportDoc,
  type VoiceRoomDoc,
} from '../lib/appFirestore';
import {
  fetchWessalRoomBackgrounds,
  type WessalStorageItem,
} from '../services/wessalStorage';
import { RoyalImage } from '../components/AvatarWithFrame';

interface OwnerManagementPanelProps {
  firebaseUser: User | null;
  firestoreWallet?: FirestoreUserWallet | null;
  onToast: (msg: string) => void;
  onBack: () => void;
}

type PanelTab = 'photos' | 'reports' | 'roomCovers';

/**
 * Standalone Owner Management Panel — completely separate from Recharge Agency Admin.
 * Strictly restricted to the two official owner accounts:
 *   - ahmeddjedili7@gmail.com
 *   - ahmeddjedili07@gmail.com
 */
export const OwnerManagementPanel: React.FC<OwnerManagementPanelProps> = ({
  firebaseUser,
  firestoreWallet = null,
  onToast,
  onBack,
}) => {
  const isAuthorizedOwner = isUserAdminEmail(firebaseUser, firestoreWallet);
  const [tab, setTab] = useState<PanelTab>('photos');

  const [profiles, setProfiles] = useState<PublicProfileDoc[]>([]);
  const [reports, setReports] = useState<UserReportDoc[]>([]);
  const [rooms, setRooms] = useState<VoiceRoomDoc[]>([]);
  const [storageBgs, setStorageBgs] = useState<WessalStorageItem[]>([]);
  const [loadingBgs, setLoadingBgs] = useState(false);
  const [reportFilter, setReportFilter] = useState<'all' | 'pending' | 'resolved' | 'dismissed'>('all');

  useEffect(() => {
    if (!isAuthorizedOwner) return;
    const unsubProfiles = subscribePublicProfiles(setProfiles);
    const unsubReports = subscribeReports(setReports);
    const unsubRooms = subscribeRooms(setRooms);
    return () => {
      unsubProfiles();
      unsubReports();
      unsubRooms();
    };
  }, [isAuthorizedOwner]);

  const loadStorageBackgrounds = async () => {
    setLoadingBgs(true);
    const res = await fetchWessalRoomBackgrounds();
    setStorageBgs(res.items.filter((i) => i.kind === 'image'));
    setLoadingBgs(false);
  };

  useEffect(() => {
    if (isAuthorizedOwner && tab === 'roomCovers' && storageBgs.length === 0) {
      void loadStorageBackgrounds();
    }
  }, [isAuthorizedOwner, tab, storageBgs.length]);

  if (!isAuthorizedOwner) {
    return (
      <div className="min-h-screen w-full bg-[#090412] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-[#190A24] border border-rose-400/40 p-7 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-rose-500/20 border border-rose-400/40 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7 text-rose-300" />
          </div>
          <h1 className="text-xl font-extrabold text-white">وصول مقيّد للمالك فقط</h1>
          <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
            لوحة إدارة المالك المستقلة متاحة حصريًا لحسابي المالك الرسمي:
            <span className="block font-bold text-[#FFE066] mt-1" dir="ltr">
              {OWNER_EMAILS.join(' · ')}
            </span>
          </p>
          <button
            type="button"
            onClick={onBack}
            className="w-full h-11 rounded-full bg-white/10 hover:bg-white/20 text-sm font-bold text-white cursor-pointer"
          >
            رجوع
          </button>
        </div>
      </div>
    );
  }

  const profilesWithPhotos = profiles.filter((p) => Boolean(p.photoURL));
  const pendingReports = reports.filter((r) => r.status === 'pending').length;
  const visibleReports = reports.filter((r) =>
    reportFilter === 'all' ? true : r.status === reportFilter,
  );

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#0A0516] via-[#100822] to-[#06030E] text-white pb-20">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5">
        <header className="flex items-center justify-between gap-3 mb-6 pb-4 border-b border-[#FFD700]/25">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#FFD700] shrink-0" />
                <h1 className="text-lg sm:text-xl font-extrabold gold-gradient-text truncate">
                  لوحة إدارة المالك المستقلة
                </h1>
              </div>
              <p className="text-[11px] text-amber-200/75 truncate" dir="ltr">
                {firebaseUser?.email} · منفصلة عن إدارة وكالات الشحن
              </p>
            </div>
          </div>
        </header>

        {/* KPI Strip */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="rounded-2xl bg-[#180A2B] border border-[#FFD700]/25 p-3.5 text-center">
            <p className="text-2xl font-extrabold text-[#FFE066] tabular-nums">{profilesWithPhotos.length}</p>
            <p className="text-[11px] text-white/65">صور بروفايل نشطة</p>
          </div>
          <div className="rounded-2xl bg-[#180A2B] border border-rose-400/30 p-3.5 text-center">
            <p className="text-2xl font-extrabold text-rose-300 tabular-nums">{pendingReports}</p>
            <p className="text-[11px] text-white/65">بلاغات قيد المراجعة</p>
          </div>
          <div className="rounded-2xl bg-[#180A2B] border border-emerald-400/30 p-3.5 text-center">
            <p className="text-2xl font-extrabold text-emerald-300 tabular-nums">{rooms.length}</p>
            <p className="text-[11px] text-white/65">صور وخلفيات الرومات</p>
          </div>
        </div>

        {/* 3 Dedicated Management Tabs */}
        <div className="grid grid-cols-3 gap-2 mb-6">
          {[
            { id: 'photos' as const, label: 'صور البروفايل', icon: UserCircle2 },
            { id: 'reports' as const, label: `البلاغات (${pendingReports})`, icon: Flag },
            { id: 'roomCovers' as const, label: 'خلفيات الرومات', icon: ImageIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-11 rounded-2xl border text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  active
                    ? 'bg-gradient-to-l from-[#FFD700] to-[#D97706] border-[#FEF08A] text-[#1A0826]'
                    : 'bg-white/5 border-white/10 text-white/75 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Profile Photos Management */}
        {tab === 'photos' && (
          <div className="space-y-3">
            {profilesWithPhotos.length === 0 ? (
              <div className="rounded-3xl bg-[#160820] border border-white/10 py-14 text-center text-sm text-white/55">
                لا توجد صور بروفايل مرفوعة للمراجعة حالياً
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {profilesWithPhotos.map((p) => (
                  <div
                    key={p.uid}
                    className="rounded-2xl bg-[#160928] border border-white/10 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-square bg-black/45 overflow-hidden">
                      <RoyalImage
                        src={p.photoURL}
                        alt={p.displayName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3 space-y-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-white truncate">{p.displayName}</p>
                        <p className="text-[10px] text-amber-200/75 tabular-nums">ID: {p.accountId || '—'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await adminUpdateProfilePhoto(p.uid, '');
                            onToast(`تمت إزالة صورة البروفايل للمستخدم ${p.displayName}`);
                          } catch {
                            onToast('تعذر إزالة صورة البروفايل');
                          }
                        }}
                        className="w-full h-8 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-[11px] font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف الصورة المخالفة</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Reports Management */}
        {tab === 'reports' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar">
              {[
                { id: 'all' as const, label: 'الكل' },
                { id: 'pending' as const, label: 'قيد المراجعة' },
                { id: 'resolved' as const, label: 'تم الحل' },
                { id: 'dismissed' as const, label: 'مرفوض' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setReportFilter(f.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer shrink-0 ${
                    reportFilter === f.id
                      ? 'bg-purple-600 border-purple-300 text-white'
                      : 'bg-white/5 border-white/10 text-white/70'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {visibleReports.length === 0 ? (
              <div className="rounded-3xl bg-[#160820] border border-white/10 py-14 text-center text-sm text-white/55">
                لا توجد بلاغات في هذا التصنيف حالياً
              </div>
            ) : (
              <div className="space-y-3">
                {visibleReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-2xl bg-[#160928] border border-white/12 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/35 text-[10px] font-bold text-rose-200">
                          {rep.targetType === 'room' ? 'غرفة' : rep.targetType === 'photo' ? 'صورة' : 'مستخدم'}
                        </span>
                        <span className="text-sm font-extrabold text-white">{rep.reason}</span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          rep.status === 'resolved'
                            ? 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200'
                            : rep.status === 'dismissed'
                              ? 'bg-white/10 border-white/20 text-white/70'
                              : 'bg-amber-500/20 border-amber-400/35 text-amber-200'
                        }`}
                      >
                        {rep.status === 'resolved' ? 'تم الحل' : rep.status === 'dismissed' ? 'مرفوض' : 'معلّق'}
                      </span>
                    </div>

                    <div className="text-xs text-white/75 space-y-0.5">
                      <p>الهدف: <strong className="text-amber-200">{rep.targetName || rep.targetId}</strong></p>
                      <p>المبلّغ: {rep.reporterName || rep.reporterUid}</p>
                      {rep.details && <p className="text-white/60 pt-1">{rep.details}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateReportStatus(rep.id, 'resolved', 'تمت المراجعة والمعالجة من المالك');
                          onToast('تم تعليم البلاغ كـ «تم الحل»');
                        }}
                        className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>حل البلاغ</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateReportStatus(rep.id, 'dismissed', 'لا توجد مخالفة');
                          onToast('تم رفض البلاغ');
                        }}
                        className="h-8 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>رفض</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteReport(rep.id);
                          onToast('تم حذف البلاغ');
                        }}
                        className="h-8 px-3 rounded-xl bg-rose-600/30 hover:bg-rose-600/50 text-xs font-bold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Room Covers & Backgrounds Management */}
        {tab === 'roomCovers' && (
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="text-sm font-extrabold text-[#FFE066]">أغلفة الغرف النشطة ({rooms.length})</h2>
              {rooms.length === 0 ? (
                <div className="rounded-2xl bg-[#160820] border border-white/10 py-10 text-center text-xs text-white/55">
                  لا توجد غرف مسجلة حالياً
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {rooms.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-2xl bg-[#160928] border border-white/10 p-3 flex items-center gap-3"
                    >
                      <div className="w-20 h-14 rounded-xl bg-black/50 overflow-hidden shrink-0 border border-white/10 flex items-center justify-center">
                        {r.coverUrl ? (
                          <RoyalImage src={r.coverUrl} alt={r.title} className="w-full h-full object-cover" />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-white/30" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-extrabold text-white truncate">{r.title}</p>
                        <p className="text-[10px] text-white/60 truncate">المضيف: {r.hostName}</p>
                      </div>
                      {r.coverUrl && (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminUpdateRoomCover(r.id, '');
                            onToast(`تمت إعادة ضبط غلاف غرفة ${r.title}`);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600/75 hover:bg-rose-500 text-[10px] font-bold text-white cursor-pointer shrink-0"
                        >
                          إزالة الغلاف
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-emerald-300">مكتبة خلفيات الرومات (Storage)</h2>
                <button
                  type="button"
                  onClick={() => void loadStorageBackgrounds()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingBgs ? 'animate-spin' : ''}`} />
                  تحديث
                </button>
              </div>
              {storageBgs.length === 0 ? (
                <p className="text-xs text-white/55">
                  لا توجد خلفيات إضافية ظاهرة في مجلد assets/room_backgrounds حالياً.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {storageBgs.map((bg) => (
                    <div key={bg.fullPath} className="rounded-xl bg-black/40 border border-white/10 overflow-hidden">
                      <div className="aspect-video bg-black/50">
                        <img src={bg.url} alt={bg.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      </div>
                      <p className="p-2 text-[10px] font-bold text-white truncate">{bg.name}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
