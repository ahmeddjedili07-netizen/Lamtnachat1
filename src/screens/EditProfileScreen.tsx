import React, { useState, useRef } from 'react';
import { ChevronRight, ChevronLeft, Camera, Plus, X, Loader2, Image as ImageIcon, Sparkles, Clock } from 'lucide-react';
import { COUNTRY_META } from '../data/assets';
import { ARAB_AND_TURKEY_COUNTRIES } from '../data/countries';
import type { CountryCode, UserProfile } from '../types/app';
import {
  DEFAULT_ANIMATED_AVATAR_PRICING,
  type AppPricingConfig,
} from '../lib/pricingConfig';
import { uploadUserImageToStorage } from '../services/userMediaUpload';
import { AvatarCircle, RoyalImage } from '../components/AvatarWithFrame';
import { CountryFlag, VipMiniBadge } from '../components/LuxuryAssets';

interface EditProfileProps {
  profile: UserProfile;
  coins: number;
  isInfiniteCoins?: boolean;
  pricingConfig?: AppPricingConfig | null;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onActivateAnimatedAvatar: (params: {
    gifUrl: string;
    priceCoins: number;
    durationDays: number;
    isVipFree: boolean;
  }) => Promise<boolean>;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export const EditProfileScreen: React.FC<EditProfileProps> = ({
  profile,
  coins,
  isInfiniteCoins = false,
  pricingConfig = null,
  onUpdateProfile,
  onActivateAnimatedAvatar,
  onToast,
  onBack,
}) => {
  const [showAvatarSheet, setShowAvatarSheet] = useState(false);
  const [showGifPurchaseConfirm, setShowGifPurchaseConfirm] = useState(false);
  const [editingField, setEditingField] = useState<'name' | 'gender' | 'age' | 'country' | 'birthDate' | 'bio' | null>(null);
  const [draft, setDraft] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingAlbum, setUploadingAlbum] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const gifInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);

  const openEditor = (field: 'name' | 'gender' | 'age' | 'country' | 'birthDate' | 'bio') => {
    setEditingField(field);
    setDraft(
      field === 'name'
        ? profile.name
        : field === 'gender'
          ? profile.gender
          : field === 'age'
            ? String(profile.age || 22)
            : field === 'country'
              ? profile.country
              : field === 'birthDate'
                ? profile.birthDate
                : profile.bio
    );
  };

  const saveEditor = () => {
    if (!editingField) return;
    if (editingField === 'name' && draft.trim()) {
      onUpdateProfile({ name: draft.trim() });
      onToast('تم تحديث الكنية وحفظها في Firebase');
    } else if (editingField === 'gender' && (draft === 'male' || draft === 'female')) {
      onUpdateProfile({ gender: draft });
      onToast(`تم تحديث الجنس إلى ${draft === 'female' ? 'أنثى' : 'ذكر'}`);
    } else if (editingField === 'age') {
      const parsed = Number.parseInt(draft, 10);
      if (Number.isFinite(parsed) && parsed >= 13 && parsed <= 99) {
        onUpdateProfile({ age: parsed });
        onToast(`تم تحديث العمر إلى ${parsed} سنة وحفظه`);
      } else {
        onToast('يرجى إدخال عمر صحيح بين 13 و 99');
        return;
      }
    } else if (editingField === 'country') {
      const code = draft as CountryCode;
      const meta = ARAB_AND_TURKEY_COUNTRIES.find((c) => c.code === code);
      const fallbackMeta = COUNTRY_META[code];
      onUpdateProfile({
        country: code,
        countryName: meta?.nameAr || fallbackMeta?.nameAr || code,
      });
      onToast(`تم تغيير الدولة إلى ${meta?.nameAr || fallbackMeta?.nameAr || code} وربطها بغرفتك`);
    } else if (editingField === 'birthDate' && draft) {
      const birthYear = Number.parseInt(draft.slice(0, 4), 10);
      const currentYear = new Date().getFullYear();
      const computedAge =
        Number.isFinite(birthYear) && currentYear - birthYear >= 13 && currentYear - birthYear <= 99
          ? currentYear - birthYear
          : undefined;
      onUpdateProfile({
        birthDate: draft,
        ...(computedAge ? { age: computedAge } : {}),
      });
      onToast('تم تحديث تاريخ الميلاد والعمر');
    } else if (editingField === 'bio') {
      onUpdateProfile({ bio: draft.trim() });
      onToast('تم تحديث السيرة الذاتية وحفظها');
    }
    setEditingField(null);
  };

  const gifPricing = pricingConfig?.animatedAvatar ?? DEFAULT_ANIMATED_AVATAR_PRICING;
  const gifPriceCoins = gifPricing.priceCoins;
  const gifDurationDays = gifPricing.durationDays;
  const freeMinVipTier = gifPricing.freeMinVipTier;
  const hasVipFreeGif = (profile.vipTier || 0) >= freeMinVipTier;

  const isPaidGifActive = Boolean(
    profile.animatedAvatarIsGif &&
      !hasVipFreeGif &&
      typeof profile.animatedAvatarExpiresAt === 'number' &&
      profile.animatedAvatarExpiresAt > Date.now(),
  );
  const paidGifDaysLeft =
    isPaidGifActive && profile.animatedAvatarExpiresAt
      ? Math.max(1, Math.ceil((profile.animatedAvatarExpiresAt - Date.now()) / (24 * 60 * 60 * 1000)))
      : 0;

  const handleStaticAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')) {
      onToast('لرفع صورة متحركة GIF اختر خيار «صورة GIF» من القائمة');
      return;
    }
    setUploadingAvatar(true);
    try {
      const downloadUrl = await uploadUserImageToStorage('avatars', profile.id || 'user', file, 560);
      onUpdateProfile({
        avatar: downloadUrl,
        previousStaticAvatar: downloadUrl,
        animatedAvatarIsGif: false,
        animatedAvatarExpiresAt: 0,
      });
      onToast('جارٍ حفظ الصورة الشخصية بشكل دائم...');
    } catch (err) {
      console.error('Avatar upload failed:', err);
      const msg = err instanceof Error ? err.message : '';
      onToast(msg || 'تعذر حفظ الصورة الشخصية بشكل دائم — حاول مجدداً');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleGifAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isGifFile =
      file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
    if (!isGifFile) {
      onToast('يرجى اختيار صورة متحركة بصيغة GIF فقط');
      return;
    }
    if (!hasVipFreeGif && !isInfiniteCoins && coins < gifPriceCoins) {
      onToast(
        `رصيد الكوينز غير كافٍ — تحتاج ${gifPriceCoins.toLocaleString('en-US')} كوينز أو الترقية إلى VIP ${freeMinVipTier}+ مجاناً`,
      );
      return;
    }
    setUploadingAvatar(true);
    try {
      const downloadUrl = await uploadUserImageToStorage('avatars', profile.id || 'user', file, 560);
      const ok = await onActivateAnimatedAvatar({
        gifUrl: downloadUrl,
        priceCoins: hasVipFreeGif ? 0 : gifPriceCoins,
        durationDays: gifDurationDays,
        isVipFree: hasVipFreeGif,
      });
      if (ok) {
        onToast(
          hasVipFreeGif
            ? `تم تفعيل الصورة المتحركة (GIF) مجاناً بصلاحية VIP ${profile.vipTier}`
            : `تم شراء وتفعيل الصورة المتحركة (GIF) لمدة ${gifDurationDays} يوماً بنجاح`,
        );
      }
    } catch (err) {
      console.error('GIF avatar upload failed:', err);
      const msg = err instanceof Error ? err.message : '';
      onToast(
        msg.includes('6 ميجابايت') || msg.includes('دائم')
          ? msg
          : 'تعذر رفع صورة GIF — تأكد أن الحجم لا يتجاوز 6 ميجابايت',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleClickGifOption = () => {
    setShowAvatarSheet(false);
    if (hasVipFreeGif) {
      gifInputRef.current?.click();
      return;
    }
    setShowGifPurchaseConfirm(true);
  };

  const handleConfirmGifPurchase = () => {
    setShowGifPurchaseConfirm(false);
    if (!isInfiniteCoins && coins < gifPriceCoins) {
      onToast(
        `رصيدك غير كافٍ — تحتاج ${gifPriceCoins.toLocaleString('en-US')} كوينز لشراء الصورة المتحركة لمدة ${gifDurationDays} يوماً أو الترقية إلى VIP ${freeMinVipTier}+ مجاناً`,
      );
      return;
    }
    gifInputRef.current?.click();
  };

  const handleCoverFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    try {
      const downloadUrl = await uploadUserImageToStorage('covers', profile.id || 'user', file, 1280);
      onUpdateProfile({ cover: downloadUrl });
      onToast('جارٍ حفظ صورة الغلاف بشكل دائم...');
    } catch (err) {
      console.error('Cover upload failed:', err);
      const msg = err instanceof Error ? err.message : '';
      onToast(msg || 'تعذر حفظ صورة الغلاف بشكل دائم — حاول مجدداً');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAlbumFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (profile.album.length >= 8) {
      onToast('تم الوصول للحد الأقصى للألبوم (8 صور)');
      return;
    }
    setUploadingAlbum(true);
    try {
      const downloadUrl = await uploadUserImageToStorage('covers', profile.id || 'user', file, 900);
      onUpdateProfile({
        album: [
          ...profile.album,
          {
            id: `alb-${Date.now()}`,
            label: file.name || 'صورة من المعرض',
            src: downloadUrl,
            tint: 'from-slate-900 to-black',
          },
        ],
      });
      onToast('تم رفع الصورة وإضافتها إلى ألبومك بنجاح');
    } catch (err) {
      console.error('Album upload failed:', err);
      onToast('تعذر رفع الصورة المختارة إلى Firebase Storage');
    } finally {
      setUploadingAlbum(false);
    }
  };

  const handleAddAlbumPhoto = () => {
    if (profile.album.length >= 8) {
      onToast('تم الوصول للحد الأقصى للألبوم (8 صور)');
      return;
    }
    albumInputRef.current?.click();
  };

  const handleRemoveAlbumPhoto = (id: string) => {
    onUpdateProfile({ album: profile.album.filter((p) => p.id !== id) });
    onToast('تم حذف الصورة من الألبوم');
  };

  return (
    <div className="min-h-screen w-full bg-[#060916] pb-16">
      {/* Hidden Real Device Gallery Pickers */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleStaticAvatarSelected}
      />
      <input
        ref={gifInputRef}
        type="file"
        accept="image/gif"
        className="hidden"
        onChange={handleGifAvatarSelected}
      />
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCoverFileSelected}
      />
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAlbumFileSelected}
      />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
        {/* Top Bar */}
        <header className="relative flex items-center justify-center h-14 mb-6">
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
          <h1 className="text-xl font-bold text-white">تحرير</h1>
        </header>

        {/* Real Cover Image Banner Picker */}
        <section className="mb-8">
          <div className="relative h-36 sm:h-44 rounded-3xl overflow-hidden border border-white/15 bg-gradient-to-br from-[#3B0A4E] via-[#22073D] to-[#0E041C]">
            {profile.cover ? (
              <RoyalImage
                src={profile.cover}
                alt="صورة الغلاف"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-white/45">
                <ImageIcon className="w-7 h-7" />
                <span className="text-xs font-medium">لم يتم تعيين صورة غلاف بعد</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              disabled={uploadingCover}
              className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-black/70 hover:bg-black/85 border border-white/25 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
            >
              {uploadingCover ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>{uploadingCover ? 'جارٍ الرفع...' : 'تغيير صورة الغلاف'}</span>
            </button>
          </div>
        </section>

        {/* Centered Avatar with Camera Badge */}
        <div className="flex flex-col items-center mb-10 -mt-16 relative z-10 gap-2.5">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAvatarSheet(true)}
              disabled={uploadingAvatar}
              className="rounded-full cursor-pointer block disabled:opacity-60"
              aria-label="خيارات الصورة الشخصية"
            >
              <AvatarCircle
                src={profile.avatar}
                alt={profile.name}
                initials={profile.name[0]}
                frameUrl={profile.frameUrl}
                frameKind={profile.frameKind}
                animateFrame
                sizeClass="w-28 h-28"
                ringClass="border-2 border-white/70 shadow-xl"
              />
            </button>
            <button
              type="button"
              onClick={() => setShowAvatarSheet(true)}
              disabled={uploadingAvatar}
              aria-label="تغيير الصورة الشخصية"
              className="w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-900 flex items-center justify-center shadow-lg absolute bottom-0 left-0 z-20 cursor-pointer disabled:opacity-60"
            >
              {uploadingAvatar ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </button>
          </div>

          {profile.animatedAvatarIsGif && hasVipFreeGif ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-600/25 border border-purple-300/45 text-[11px] font-bold text-purple-100">
              <Sparkles className="w-3.5 h-3.5 text-[#FFE066]" />
              <span>صورة متحركة GIF مفعّلة مجاناً (صلاحية VIP {profile.vipTier})</span>
            </div>
          ) : isPaidGifActive ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-[#FFD700]/45 text-[11px] font-bold text-[#FFE89A] tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#FFD700]" />
              <span>صورة متحركة GIF نشطة · متبقي {paidGifDaysLeft} يوم ثم تعود صورتك السابقة</span>
            </div>
          ) : null}
        </div>

        {/* Album Section */}
        <section className="mb-9">
          <h2 className="text-base font-bold text-white mb-4 tabular-nums">
            ألبومي.. ({profile.album.length}/8)
          </h2>
          <div className="flex items-center gap-3 overflow-x-auto hide-scrollbar pb-2">
            {profile.album.map((photo) => (
              <div
                key={photo.id}
                className="relative w-24 h-24 rounded-2xl overflow-hidden shrink-0 border border-white/15 bg-black/40"
              >
                <RoyalImage src={photo.src} alt={photo.label} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => handleRemoveAlbumPhoto(photo.id)}
                  aria-label="حذف الصورة"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {profile.album.length < 8 && (
              <button
                type="button"
                onClick={handleAddAlbumPhoto}
                disabled={uploadingAlbum}
                aria-label="إضافة صورة جديدة"
                className="w-24 h-24 rounded-2xl bg-[#1F2130] hover:bg-[#2A2D40] border border-white/10 flex items-center justify-center text-white/50 hover:text-white shrink-0 transition-colors cursor-pointer disabled:opacity-60"
              >
                {uploadingAlbum ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <Plus className="w-8 h-8" />
                )}
              </button>
            )}
          </div>
          <p className="text-xs text-white/50 mt-2">تُحفظ جميع الصور المرفوعة في حسابك بشكل دائم</p>
        </section>

        {/* My Profile Fields */}
        <section className="mb-9">
          <h2 className="text-base font-bold text-white mb-3">ملف التعريف الخاص بي</h2>
          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            <button
              type="button"
              onClick={() => openEditor('name')}
              className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-semibold text-white">كنيتك</span>
              <div className="flex items-center gap-2 text-white/75 min-w-0">
                <span className="text-sm sm:text-base truncate">{profile.name}</span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openEditor('gender')}
              className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-semibold text-white">الجنس</span>
              <div className="flex items-center gap-2 text-white/75">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold text-white ${
                    profile.gender === 'female' ? 'bg-pink-500' : 'bg-[#2563EB]'
                  }`}
                >
                  <span>{profile.gender === 'female' ? '♀' : '♂'}</span>
                  <span>{profile.gender === 'female' ? 'أنثى' : 'ذكر'}</span>
                </span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openEditor('age')}
              className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-semibold text-white">العمر</span>
              <div className="flex items-center gap-2 text-white/75 tabular-nums">
                <span className="text-sm sm:text-base">{profile.age || '—'} سنة</span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openEditor('country')}
              className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-semibold text-white">الدولة/ البلد</span>
              <div className="flex items-center gap-2 text-white/75">
                <CountryFlag code={profile.country} className="w-5 h-3.5" />
                <span className="text-sm sm:text-base">
                  {ARAB_AND_TURKEY_COUNTRIES.find((c) => c.code === profile.country)?.nameAr ||
                    profile.countryName}
                </span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openEditor('birthDate')}
              className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-semibold text-white">تاريخ الميلاد</span>
              <div className="flex items-center gap-2 text-white/75 tabular-nums">
                <span className="text-sm sm:text-base">{profile.birthDate}</span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openEditor('bio')}
              className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-semibold text-white shrink-0">السيرة الذاتية</span>
              <div className="flex items-center gap-2 text-white/75 min-w-0">
                <span className="text-sm sm:text-base truncate max-w-[200px] sm:max-w-sm">
                  {profile.bio}
                </span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </div>
            </button>
          </div>
        </section>

        {/* Relationship Display Toggles */}
        <section>
          <h2 className="text-base font-bold text-white mb-4">عرض العلاقات</h2>
          <div className="space-y-4">
            {[
              {
                label: 'عرض صور رمزية للعلاقات المزدوجة',
                checked: profile.showDualRelationAvatars,
                toggle: () =>
                  onUpdateProfile({ showDualRelationAvatars: !profile.showDualRelationAvatars }),
              },
              {
                label: 'عرض رسوم متحركة للعلاقات',
                checked: profile.showRelationAnimations,
                toggle: () =>
                  onUpdateProfile({ showRelationAnimations: !profile.showRelationAnimations }),
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4 py-2">
                <span className="text-sm sm:text-base font-medium text-white">{row.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={row.checked}
                  onClick={row.toggle}
                  className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                    row.checked ? 'bg-[#9333EA]' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      row.checked ? 'left-1' : 'right-1'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Avatar Action Sheet (matches video reference) */}
      {showAvatarSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAvatarSheet(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white text-slate-900 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setShowAvatarSheet(false);
                avatarInputRef.current?.click();
              }}
              className="w-full py-4 text-base font-bold border-b border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              الصورة العادية
            </button>
            <button
              type="button"
              onClick={handleClickGifOption}
              className="w-full py-4 flex flex-col items-center gap-1 border-b-4 border-slate-100 hover:bg-slate-50 cursor-pointer"
            >
              <span className="text-base font-bold text-slate-900 inline-flex items-center gap-1.5">
                <span>صورة GIF</span>
                <Sparkles className="w-4 h-4 text-amber-500" />
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <VipMiniBadge tier={freeMinVipTier} />
                <span className="font-bold">
                  (استخدام مجاني لـ VIP {freeMinVipTier} إلى 10 · أو {gifPriceCoins.toLocaleString('en-US')} كوينز / {gifDurationDays} يوم)
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowAvatarSheet(false)}
              className="w-full py-4 text-base font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Animated GIF Purchase Confirmation Dialog (matches video تذكير modal) */}
      {showGifPurchaseConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-5"
          onClick={() => setShowGifPurchaseConfirm(false)}
        >
          <div
            dir="rtl"
            className="w-full max-w-sm rounded-3xl bg-white text-slate-900 p-6 shadow-2xl text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-extrabold text-slate-900">تذكير</h3>
            <p className="text-sm leading-relaxed text-slate-600 font-medium">
              تغيير الصورة الرمزية المتحركة (GIF) يكلف{' '}
              <span className="font-extrabold text-amber-600 tabular-nums">
                {gifPriceCoins.toLocaleString('en-US')}
              </span>{' '}
              كوينز، وهو صالح لمدة{' '}
              <span className="font-extrabold text-slate-900">{gifDurationDays} يوماً</span>.
              بعد انتهاء المدة تُحذف الصورة المتحركة وتعود صورتك السابقة تلقائياً، ويمكنك الشراء مجدداً في أي وقت. هل تريد المتابعة؟
            </p>
            <div className="rounded-2xl bg-purple-50 border border-purple-200 px-3 py-2 text-[11px] font-bold text-purple-800">
              مجاناً بالكامل وبلا حدود لأعضاء VIP {freeMinVipTier} و 8 و 9 و 10
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleConfirmGifPurchase}
                className="h-12 rounded-2xl bg-gradient-to-l from-[#7C3AED] to-[#6366F1] hover:brightness-110 text-sm font-extrabold text-white shadow-lg shadow-purple-500/25 cursor-pointer"
              >
                تحقق
              </button>
              <button
                type="button"
                onClick={() => setShowGifPurchaseConfirm(false)}
                className="h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 text-sm font-bold text-slate-600 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Field Editor Modal */}
      {editingField && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingField(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#15122A] border border-white/15 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-white mb-4">
              {editingField === 'name'
                ? 'تعديل الكنية'
                : editingField === 'gender'
                  ? 'اختر الجنس'
                  : editingField === 'age'
                    ? 'تعديل العمر'
                    : editingField === 'country'
                      ? 'اختر الدولة'
                      : editingField === 'birthDate'
                        ? 'تاريخ الميلاد'
                        : 'تعديل السيرة الذاتية'}
            </h3>

            {editingField === 'gender' ? (
              <div className="grid grid-cols-2 gap-3 mb-5">
                <button
                  type="button"
                  onClick={() => setDraft('male')}
                  className={`py-4 rounded-2xl border-2 flex flex-col items-center gap-2 cursor-pointer ${
                    draft === 'male'
                      ? 'bg-[#2563EB]/30 border-[#60A5FA] text-white'
                      : 'bg-white/5 border-white/10 text-white/75'
                  }`}
                >
                  <span className="w-11 h-11 rounded-full bg-[#2563EB] text-white text-xl font-black flex items-center justify-center">
                    ♂
                  </span>
                  <span className="text-sm font-bold">ذكر</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDraft('female')}
                  className={`py-4 rounded-2xl border-2 flex flex-col items-center gap-2 cursor-pointer ${
                    draft === 'female'
                      ? 'bg-pink-500/30 border-pink-400 text-white'
                      : 'bg-white/5 border-white/10 text-white/75'
                  }`}
                >
                  <span className="w-11 h-11 rounded-full bg-pink-500 text-white text-xl font-black flex items-center justify-center">
                    ♀
                  </span>
                  <span className="text-sm font-bold">أنثى</span>
                </button>
              </div>
            ) : editingField === 'age' ? (
              <input
                type="number"
                min={13}
                max={99}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="مثال: 25"
                className="w-full h-12 rounded-xl bg-black/40 border border-white/20 px-4 text-center text-xl font-extrabold text-white tabular-nums focus:outline-none focus:border-purple-400 mb-5"
              />
            ) : editingField === 'country' ? (
              <div className="grid grid-cols-2 gap-2 mb-5 max-h-64 overflow-y-auto">
                {ARAB_AND_TURKEY_COUNTRIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setDraft(c.code)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium cursor-pointer ${
                      draft === c.code
                        ? 'bg-purple-600/35 border-purple-400 text-white'
                        : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <CountryFlag code={c.code} className="w-5 h-3.5 shrink-0" />
                    <span className="truncate">{c.nameAr}</span>
                  </button>
                ))}
              </div>
            ) : editingField === 'bio' ? (
              <textarea
                rows={3}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="w-full rounded-xl bg-black/40 border border-white/20 p-3 text-sm text-white focus:outline-none focus:border-purple-400 mb-5"
              />
            ) : (
              <input
                type={editingField === 'birthDate' ? 'date' : 'text'}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="w-full h-12 rounded-xl bg-black/40 border border-white/20 px-4 text-sm text-white focus:outline-none focus:border-purple-400 mb-5"
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setEditingField(null)}
                className="h-11 rounded-full bg-white/10 hover:bg-white/15 text-sm font-bold text-white cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={saveEditor}
                className="h-11 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-sm font-bold text-white hover:brightness-110 cursor-pointer"
              >
                حفظ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
