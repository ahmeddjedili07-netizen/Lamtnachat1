import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Globe2, Search, User } from 'lucide-react';
import { ARAB_AND_TURKEY_COUNTRIES } from '../data/countries';
import type { CountryCode } from '../types/app';
import { CountryFlag } from '../components/LuxuryAssets';

export interface OnboardingPayload {
  displayName: string;
  country: CountryCode;
  gender: 'male' | 'female';
  age: number;
}

interface OnboardingScreenProps {
  initialName?: string;
  initialCountry?: CountryCode;
  initialGender?: 'male' | 'female';
  initialAge?: number;
  avatarUrl?: string;
  accountId?: string;
  onComplete: (payload: OnboardingPayload) => Promise<void>;
}

const QUICK_AGES = [18, 20, 22, 24, 25, 27, 30, 35];

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  initialName = '',
  initialCountry = 'DZ',
  initialGender,
  initialAge = 22,
  avatarUrl,
  accountId,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [displayName, setDisplayName] = useState(
    initialName && !initialName.startsWith('مستخدم ') ? initialName : ''
  );
  const [country, setCountry] = useState<CountryCode>(initialCountry);
  const [countryQuery, setCountryQuery] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | null>(initialGender ?? null);
  const [age, setAge] = useState<number>(
    initialAge >= 13 && initialAge <= 99 ? Math.floor(initialAge) : 22
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedCountryInfo = useMemo(
    () => ARAB_AND_TURKEY_COUNTRIES.find((c) => c.code === country) ?? ARAB_AND_TURKEY_COUNTRIES[0],
    [country]
  );

  const filteredCountries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return ARAB_AND_TURKEY_COUNTRIES;
    return ARAB_AND_TURKEY_COUNTRIES.filter(
      (c) =>
        c.nameAr.includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [countryQuery]);

  const previewName = displayName.trim() || 'اسمك هنا';
  const previewGender: 'male' | 'female' = gender ?? 'male';

  const handleNext = () => {
    setErrorMsg(null);
    if (step === 1) {
      const clean = displayName.trim();
      if (clean.length < 2) {
        setErrorMsg('يرجى إدخال اسم حساب من حرفين على الأقل.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      setStep(3);
      return;
    }
    if (step === 3) {
      if (!gender) {
        setErrorMsg('يرجى اختيار الجنس (ذكر أو أنثى) للمتابعة.');
        return;
      }
      setStep(4);
    }
  };

  const handleFinish = async () => {
    setErrorMsg(null);
    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setStep(1);
      setErrorMsg('يرجى إدخال اسم حساب صحيح.');
      return;
    }
    if (!gender) {
      setStep(3);
      setErrorMsg('يرجى اختيار الجنس (ذكر أو أنثى).');
      return;
    }
    if (!Number.isFinite(age) || age < 13 || age > 99) {
      setErrorMsg('يرجى إدخال عمر صحيح بين 13 و 99 سنة.');
      return;
    }

    setSaving(true);
    try {
      await onComplete({
        displayName: cleanName.slice(0, 40),
        country,
        gender,
        age: Math.floor(age),
      });
    } catch {
      setErrorMsg('تعذر حفظ البيانات حاليًا. تحقق من الاتصال وحاول مجددًا.');
      setSaving(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] w-full bg-[#120622] text-white flex flex-col justify-between px-5 pt-7 pb-8 relative overflow-x-hidden"
    >
      {/* Subtle Ambient Royal Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(147,51,234,0.28),transparent_60%),radial-gradient(ellipse_at_bottom,rgba(234,179,8,0.12),transparent_55%)]"
      />

      <div className="relative z-10 flex-1 flex flex-col">
        {/* Top Progress Header */}
        <div className="flex items-center justify-between gap-3 mb-5">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1));
              }}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
              aria-label="الخطوة السابقة"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-10 h-10 rounded-full bg-[#FFD700]/15 border border-[#FFD700]/35 flex items-center justify-center text-[#FFE066] font-black text-sm">
              ل
            </div>
          )}

          <div className="flex-1 px-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-white/70 mb-1.5">
              <span>إعداد حسابك الجديد</span>
              <span className="tabular-nums text-[#FFE066]">{step} / 4</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-[#FFD700] to-[#A855F7] transition-all duration-300"
                style={{ width: `${(step / 4) * 100}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live Profile Identity Preview (Matches reference screenshot gender + age + flag + name) */}
        <div className="rounded-2xl bg-[#1E0B38]/90 border border-purple-300/20 px-4 py-3.5 mb-6 flex items-center gap-3.5 shadow-lg">
          <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#6B21A8] to-[#2E1065] border-2 border-[#FFD700]/60 overflow-hidden flex items-center justify-center shrink-0 text-xl font-extrabold text-[#FFE066]">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={previewName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              (previewName[0] || 'ل').toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1 text-right">
            <div className="flex items-center flex-wrap gap-1.5 mb-1">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-white text-[11px] font-bold tabular-nums shadow ${
                  previewGender === 'female' ? 'bg-pink-500' : 'bg-[#2563EB]'
                }`}
              >
                <span>{previewGender === 'female' ? '♀' : '♂'}</span>
                <span>{age}</span>
              </span>
              <CountryFlag code={country} className="w-5 h-3.5 shrink-0" />
              <span className="text-base font-extrabold text-white truncate">{previewName}</span>
            </div>
            <p className="text-[11px] text-white/60 tabular-nums">
              {selectedCountryInfo.nameAr}
              {accountId ? ` · ID:${accountId}` : ''}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-xl bg-rose-950/85 border border-rose-400/45 px-3.5 py-2.5 text-xs font-semibold text-rose-100">
            {errorMsg}
          </div>
        )}

        {/* STEP 1: Account Name */}
        {step === 1 && (
          <div className="space-y-4 flex-1">
            <div>
              <h1 className="text-2xl font-black text-white mb-1">اختر اسم حسابك</h1>
              <p className="text-xs text-white/65 leading-relaxed">
                هذا هو الاسم الذي سيظهر لأصدقائك في الغرف الصوتية والملف الشخصي.
              </p>
            </div>

            <div className="pt-2">
              <label
                htmlFor="onboarding-name"
                className="block text-xs font-bold text-white/80 mb-2"
              >
                الاسم الظاهر
              </label>
              <div className="relative">
                <input
                  id="onboarding-name"
                  type="text"
                  autoFocus
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleNext();
                  }}
                  placeholder="مثال: ألماسة أو سيف"
                  className="w-full h-13 rounded-2xl bg-black/45 border border-white/20 pr-11 pl-4 text-base font-bold text-white placeholder:text-white/35 focus:outline-none focus:border-[#FFD700]"
                />
                <User className="w-5 h-5 text-[#FFD700]/75 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-white/50">
                <span>يمكنك تغييره لاحقاً من تعديل الملف الشخصي</span>
                <span className="tabular-nums">{displayName.trim().length} / 40</span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: Country */}
        {step === 2 && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="mb-3">
              <h1 className="text-2xl font-black text-white mb-1">اختر دولتك</h1>
              <p className="text-xs text-white/65 leading-relaxed">
                سيظهر علم دولتك بجانب اسمك، وسترتبط غرفتك الصوتية تلقائياً بفلتر دولتك في الشاشة الرئيسية.
              </p>
            </div>

            <div className="relative mb-3">
              <input
                type="text"
                value={countryQuery}
                onChange={(e) => setCountryQuery(e.target.value)}
                placeholder="ابحث عن الدولة..."
                className="w-full h-11 rounded-xl bg-black/45 border border-white/15 pr-10 pl-3.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FFD700]"
              />
              <Search className="w-4 h-4 text-white/45 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="grid grid-cols-2 gap-2.5 overflow-y-auto max-h-[42dvh] pr-0.5 pb-2">
              {filteredCountries.map((item) => {
                const active = country === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setCountry(item.code)}
                    className={`h-12 px-3 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-pointer ${
                      active
                        ? 'bg-[#6B21A8]/55 border-[#FFD700] text-white shadow-[0_0_16px_rgba(255,215,0,0.22)]'
                        : 'bg-white/[0.04] border-white/12 text-white/80 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <CountryFlag code={item.code} className="w-6 h-4 shrink-0" />
                      <span className="text-xs font-bold truncate">{item.nameAr}</span>
                    </span>
                    {active && <Check className="w-4 h-4 text-[#FFD700] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {filteredCountries.length === 0 && (
              <div className="py-8 text-center text-xs text-white/55 flex flex-col items-center gap-2">
                <Globe2 className="w-6 h-6 text-white/35" />
                <span>لا توجد دولة مطابقة للبحث</span>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: Gender */}
        {step === 3 && (
          <div className="space-y-5 flex-1">
            <div>
              <h1 className="text-2xl font-black text-white mb-1">اختر الجنس</h1>
              <p className="text-xs text-white/65 leading-relaxed">
                يظهر رمز الجنس مع العمر بجانب اسمك في ملفك الشخصي.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setGender('male');
                  setErrorMsg(null);
                }}
                className={`rounded-2xl p-5 border-2 flex flex-col items-center justify-center gap-3 transition-all cursor-pointer ${
                  gender === 'male'
                    ? 'bg-[#1D4ED8]/35 border-[#60A5FA] shadow-[0_0_24px_rgba(59,130,246,0.35)]'
                    : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
                }`}
              >
                <span className="w-16 h-16 rounded-full bg-[#2563EB] text-white text-3xl font-black flex items-center justify-center shadow-lg">
                  ♂
                </span>
                <span className="text-base font-extrabold text-white">ذكر</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setGender('female');
                  setErrorMsg(null);
                }}
                className={`rounded-2xl p-5 border-2 flex flex-col items-center justify-center gap-3 transition-all cursor-pointer ${
                  gender === 'female'
                    ? 'bg-[#BE185D]/35 border-[#F472B6] shadow-[0_0_24px_rgba(236,72,153,0.35)]'
                    : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
                }`}
              >
                <span className="w-16 h-16 rounded-full bg-pink-500 text-white text-3xl font-black flex items-center justify-center shadow-lg">
                  ♀
                </span>
                <span className="text-base font-extrabold text-white">أنثى</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Age */}
        {step === 4 && (
          <div className="space-y-5 flex-1">
            <div>
              <h1 className="text-2xl font-black text-white mb-1">اختر عمرك</h1>
              <p className="text-xs text-white/65 leading-relaxed">
                حدّد عمرك الحقيقي ليظهر داخل شارة الهوية بجانب علم دولتك.
              </p>
            </div>

            <div className="rounded-2xl bg-black/35 border border-white/15 p-5 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setAge((prev) => Math.max(13, prev - 1))}
                className="w-12 h-12 rounded-xl bg-white/10 hover:bg-white/15 text-2xl font-black text-white flex items-center justify-center cursor-pointer"
                aria-label="إنقاص العمر"
              >
                −
              </button>

              <div className="text-center">
                <input
                  type="number"
                  min={13}
                  max={99}
                  value={age}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(parsed)) {
                      setAge(Math.max(13, Math.min(99, parsed)));
                    }
                  }}
                  aria-label="العمر"
                  className="w-24 text-center bg-transparent text-4xl font-black text-[#FFE066] tabular-nums focus:outline-none"
                />
                <p className="text-[11px] font-semibold text-white/55 mt-0.5">سنة</p>
              </div>

              <button
                type="button"
                onClick={() => setAge((prev) => Math.min(99, prev + 1))}
                className="w-12 h-12 rounded-xl bg-white/10 hover:bg-white/15 text-2xl font-black text-white flex items-center justify-center cursor-pointer"
                aria-label="زيادة العمر"
              >
                +
              </button>
            </div>

            <div>
              <p className="text-xs font-bold text-white/65 mb-2">اختيار سريع</p>
              <div className="grid grid-cols-4 gap-2">
                {QUICK_AGES.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAge(val)}
                    className={`h-10 rounded-xl text-sm font-extrabold tabular-nums border transition-all cursor-pointer ${
                      age === val
                        ? 'bg-[#FFD700] text-[#1A0826] border-[#FEF08A]'
                        : 'bg-white/[0.05] text-white/80 border-white/12 hover:bg-white/10'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Primary Action */}
      <div className="relative z-10 pt-5">
        {step < 4 ? (
          <button
            type="button"
            onClick={handleNext}
            className="w-full h-13 rounded-2xl bg-gradient-to-l from-[#FFD700] via-[#F59E0B] to-[#D97706] text-[#1A0826] text-base font-black shadow-[0_10px_28px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>التالي</span>
            <ChevronLeft className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleFinish}
            disabled={saving}
            className="w-full h-13 rounded-2xl bg-gradient-to-l from-[#FFD700] via-[#F59E0B] to-[#D97706] text-[#1A0826] text-base font-black shadow-[0_10px_28px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.99] transition-all disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check className="w-5 h-5" />
            <span>{saving ? 'جارٍ حفظ حسابك...' : 'حفظ والدخول إلى لمتنا'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
