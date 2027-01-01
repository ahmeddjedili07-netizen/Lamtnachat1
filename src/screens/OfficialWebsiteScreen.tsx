import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Download,
  Gift,
  Globe,
  Heart,
  Mic,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { ARAB_AND_TURKEY_COUNTRIES } from '../data/countries';
import { CountryFlag } from '../components/LuxuryAssets';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface OfficialWebsiteScreenProps {
  onOpenApp: () => void;
}

type PreviewTab = 'room' | 'profile' | 'gifts' | 'recharge';

const APP_ICON_URL = '/app-icon.png';
const DIRECT_APK_DOWNLOAD_URL =
  'https://github.com/ahmeddjedili07-netizen/Lamtnachat1/releases/latest/download/Lamtnachat.apk';
const HERO_SHOWCASE_URL = '/src/assets/images/lamtna_hero_showcase_1798739086763.jpg';
const FEATURE_VOICEROOM_URL = '/src/assets/images/lamtna_feature_voiceroom_1798739085552.jpg';
const FEATURE_GIFTS_URL = '/src/assets/images/lamtna_feature_gifts_1798739088006.jpg';
const FEATURE_VIP_URL = '/src/assets/images/lamtna_feature_vip_recharge_1798739085916.jpg';

export const OfficialWebsiteScreen: React.FC<OfficialWebsiteScreenProps> = ({ onOpenApp }) => {
  const { canInstall, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [previewTab, setPreviewTab] = useState<PreviewTab>('room');
  const [copiedLink, setCopiedLink] = useState(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://lamtna.app/download';
    return `${window.location.origin}/download`;
  }, []);

  const handleDirectAndroidDownload = async () => {
    if (isInstalled) {
      setInstallNotice('تطبيق لمتنا مثبّت بالفعل على جهازك — يمكنك فتحه الآن.');
      return;
    }
    if (canInstall) {
      const outcome = await install();
      if (outcome === 'accepted') {
        setInstallNotice('تم بدء تثبيت تطبيق لمتنا مباشرة على هاتفك الأندرويد.');
        return;
      }
    }
    setShowInstallModal(true);
  };

  const handleCopyShareUrl = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  return (
    <div dir="rtl" className="min-h-screen w-full bg-[#090412] text-white selection:bg-[#FFD700]/30">
      {/* 1. Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-20 bg-[#090412]/88 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Brand Zone */}
          <a href="#top" className="flex items-center gap-3 shrink-0">
            <img
              src={APP_ICON_URL}
              alt="أيقونة تطبيق لمتنا"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-2xl object-cover border border-[#FFD700]/55 shadow-[0_6px_18px_rgba(255,215,0,0.22)]"
            />
            <div className="leading-tight">
              <span className="block text-xl font-black tracking-tight text-white">لمتنا</span>
              <span className="block text-[11px] font-bold tracking-widest text-[#FFE066]/85 uppercase font-sans">
                LAMTNA
              </span>
            </div>
          </a>

          {/* Navigation Zone (4 single-line links) */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-8 text-sm font-bold text-white/75"
          >
            <a href="#features" className="hover:text-[#FFE066] transition-colors whitespace-nowrap">
              المزايا
            </a>
            <a href="#rooms" className="hover:text-[#FFE066] transition-colors whitespace-nowrap">
              الغرف الصوتية
            </a>
            <a href="#countries" className="hover:text-[#FFE066] transition-colors whitespace-nowrap">
              الدول العربية
            </a>
            <a href="#download" className="hover:text-[#FFE066] transition-colors whitespace-nowrap">
              تحميل الأندرويد
            </a>
          </nav>

          {/* Primary Action Zone */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenApp}
              className="hidden sm:inline-flex items-center text-xs font-bold text-white/80 hover:text-white px-3 py-2 cursor-pointer whitespace-nowrap"
            >
              فتح التطبيق
            </button>
            <button
              type="button"
              onClick={handleDirectAndroidDownload}
              className="h-11 px-5 rounded-2xl bg-gradient-to-l from-[#FFD700] via-[#F59E0B] to-[#D97706] text-[#1A0826] text-xs sm:text-sm font-black shadow-[0_8px_24px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>تحميل للأندرويد</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. Hero Showcase Stage */}
      <section id="top" className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28">
        {/* Studio Velvet & Gold Architectural Background */}
        <div className="absolute inset-0 pointer-events-none">
          <img
            src={HERO_SHOWCASE_URL}
            alt="مجلس لمتنا الصوتي الفاخر"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#090412]/70 via-[#0F0520]/82 to-[#090412]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(255,215,0,0.12),transparent_55%)]" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Editorial Value Proposition */}
            <div className="lg:col-span-7 space-y-7 text-right">
              <p className="text-xs sm:text-sm font-extrabold tracking-wide text-[#FFE066]">
                التطبيق العربي الأول للغرف الصوتية المباشرة على الهواتف الذكية
              </p>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black leading-[1.15] tracking-tight text-white">
                غرف صوتية فاخرة تجمعك بأصدقائك من كل الدول العربية
              </h1>

              <p className="text-base sm:text-lg text-white/75 leading-relaxed max-w-2xl">
                افتح غرفتك الصوتية بمعرّفك الخاص وعلم دولتك، تبادل الهدايا الملكية المتحركة، وتابع
                قلب الدعم الأسبوعي الحقيقي الذي يتجدد تلقائياً كل يوم جمعة — في تجربة مصممة حصرياً
                لهواتف الأندرويد والجوال.
              </p>

              {installNotice && (
                <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 px-4 py-3 text-xs sm:text-sm font-bold text-emerald-200 flex items-center gap-2.5 max-w-xl">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>{installNotice}</span>
                </div>
              )}

              {/* Primary + Secondary CTAs */}
              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={handleDirectAndroidDownload}
                  className="h-14 px-7 rounded-2xl bg-gradient-to-l from-[#FFD700] via-[#F59E0B] to-[#D97706] text-[#1A0826] text-base font-black shadow-[0_14px_34px_rgba(245,158,11,0.38)] hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-2.5 cursor-pointer"
                >
                  <Download className="w-5 h-5" />
                  <span>
                    {isInstalled
                      ? 'مثبّت على جهازك — افتح لمتنا'
                      : 'تحميل مباشر لهواتف الأندرويد'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenApp}
                  className="h-14 px-6 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-sm sm:text-base font-extrabold transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-5 h-5 text-[#FFE066]" />
                  <span>الدخول الفوري للتطبيق</span>
                </button>
              </div>

              {/* Concrete Platform Facts (Clean typographic metrics, zero pills) */}
              <div className="grid grid-cols-3 gap-6 pt-5 border-t border-white/10 max-w-xl">
                <div>
                  <p className="text-2xl sm:text-3xl font-black text-[#FFE066] tabular-nums">23</p>
                  <p className="text-xs text-white/65 font-semibold mt-0.5">
                    دولة عربية وتركيا مرتبطة بالغرف
                  </p>
                </div>
                <div>
                  <p className="text-2xl sm:text-3xl font-black text-white tabular-nums">30</p>
                  <p className="text-xs text-white/65 font-semibold mt-0.5">
                    مايك صوتي فائق النقاء بالغرفة
                  </p>
                </div>
                <div>
                  <p className="text-2xl sm:text-3xl font-black text-white tabular-nums">VIP 9</p>
                  <p className="text-xs text-white/65 font-semibold mt-0.5">
                    إطارات وموجات ودخوليات ملكية
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive In-App Mobile Preview Phone */}
            <div className="lg:col-span-5 flex flex-col items-center">
              <div className="w-full max-w-[360px] rounded-[36px] bg-[#120722] border border-[#FFD700]/35 p-3 shadow-[0_32px_90px_rgba(0,0,0,0.75)]">
                {/* Phone Top Notch Bar */}
                <div className="flex items-center justify-between px-4 py-2 text-[11px] font-bold text-white/65">
                  <span className="tabular-nums">9:41</span>
                  <span className="w-20 h-4 rounded-full bg-black/75 border border-white/10" />
                  <span className="text-[#FFE066]">5G</span>
                </div>

                {/* Interactive Preview Tab Switcher */}
                <div className="grid grid-cols-4 gap-1 bg-black/40 p-1 rounded-2xl mb-3">
                  {(
                    [
                      { id: 'room', label: 'الروم' },
                      { id: 'profile', label: 'الحساب' },
                      { id: 'gifts', label: 'الهدايا' },
                      { id: 'recharge', label: 'الشحن' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPreviewTab(t.id)}
                      className={`h-8 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                        previewTab === t.id
                          ? 'bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826]'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Live Preview Screen Area */}
                <div className="rounded-[26px] overflow-hidden bg-[#0D051A] border border-white/10 min-h-[400px] flex flex-col justify-between relative">
                  {previewTab === 'room' && (
                    <div className="relative flex-1 flex flex-col justify-between p-4">
                      <img
                        src={FEATURE_VOICEROOM_URL}
                        alt="معاينة الغرفة الصوتية في لمتنا"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover opacity-30"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-[#17072B]/85 via-[#130624]/80 to-[#0B0414]/95" />

                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={APP_ICON_URL}
                            alt="غلاف الغرفة"
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-xl object-cover border border-[#FFD700]/60"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-black text-white">مجلس لمتنا الملكي</span>
                              <CountryFlag code="DZ" className="w-4 h-3" />
                            </div>
                            <p className="text-[11px] text-white/65 tabular-nums">ID: 882410</p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600/80 border border-rose-300/40 px-2.5 py-1 text-[11px] font-black tabular-nums">
                          <Heart className="w-3 h-3 fill-white text-white" />
                          1.2M
                        </span>
                      </div>

                      {/* 8 Voice Seats Grid */}
                      <div className="relative z-10 grid grid-cols-4 gap-3 my-5">
                        {[
                          { name: 'أحمد', flag: 'DZ' as const, active: true, vip: 'VIP9' },
                          { name: 'سارة', flag: 'SA' as const, active: true, vip: 'VIP7' },
                          { name: 'يوسف', flag: 'EG' as const, active: false, vip: 'VIP4' },
                          { name: 'ريم', flag: 'MA' as const, active: false, vip: 'VIP6' },
                          { name: 'مايك 5', flag: null, active: false, vip: null },
                          { name: 'مايك 6', flag: null, active: false, vip: null },
                          { name: 'مايك 7', flag: null, active: false, vip: null },
                          { name: 'مايك 8', flag: null, active: false, vip: null },
                        ].map((seat, idx) => (
                          <div key={idx} className="flex flex-col items-center gap-1">
                            <div
                              className={`w-12 h-12 rounded-full flex items-center justify-center border-2 ${
                                seat.active
                                  ? 'bg-gradient-to-br from-[#9333EA] to-[#4C1D95] border-[#FFD700] shadow-[0_0_16px_rgba(255,215,0,0.45)]'
                                  : seat.flag
                                    ? 'bg-purple-950/80 border-purple-400/50'
                                    : 'bg-white/5 border-white/15'
                              }`}
                            >
                              {seat.flag ? (
                                <span className="text-xs font-black text-white">{seat.name[0]}</span>
                              ) : (
                                <Mic className="w-4 h-4 text-white/40" />
                              )}
                            </div>
                            <span className="text-[10px] font-bold text-white/85 truncate max-w-[60px]">
                              {seat.name}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="relative z-10 rounded-2xl bg-black/55 border border-white/10 p-3 space-y-1.5 text-[11px]">
                        <p className="text-[#FFE066] font-bold">
                          مرحباً بك في غرفتك الصوتية — الدعم الأسبوعي يتجدد كل يوم جمعة!
                        </p>
                        <p className="text-white/75">
                          <strong className="text-rose-300">سارة:</strong> أرسلت سيارة ملكية ×1
                        </p>
                      </div>
                    </div>
                  )}

                  {previewTab === 'profile' && (
                    <div className="p-4 flex-1 flex flex-col justify-between bg-gradient-to-b from-[#2A0A4A] via-[#17062B] to-[#0D0418]">
                      <div className="text-center pt-3 space-y-3">
                        <div className="w-20 h-20 mx-auto rounded-full p-1 bg-gradient-to-tr from-[#FFD700] via-[#F472B6] to-[#9333EA] shadow-[0_0_24px_rgba(255,215,0,0.35)]">
                          <img
                            src={APP_ICON_URL}
                            alt="صورة الملف الشخصي"
                            referrerPolicy="no-referrer"
                            className="w-full h-full rounded-full object-cover"
                          />
                        </div>

                        <div className="flex items-center justify-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FF4B91] to-[#E11D74] px-2.5 py-0.5 text-[11px] font-black text-white tabular-nums">
                            ♀ 25
                          </span>
                          <CountryFlag code="DZ" className="w-5 h-3.5" />
                          <span className="text-base font-black text-white">الأميرة سلمى</span>
                        </div>

                        <p className="text-xs text-white/65 tabular-nums">ID: 7661267 • الجزائر</p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-black/35 border border-white/10 p-3 text-center my-4">
                        <div>
                          <p className="text-base font-black text-white tabular-nums">128</p>
                          <p className="text-[10px] text-white/60">الأصدقاء</p>
                        </div>
                        <div>
                          <p className="text-base font-black text-white tabular-nums">64</p>
                          <p className="text-[10px] text-white/60">متابعة</p>
                        </div>
                        <div>
                          <p className="text-base font-black text-white tabular-nums">412</p>
                          <p className="text-[10px] text-white/60">المعجبين</p>
                        </div>
                      </div>

                      <div className="rounded-2xl bg-gradient-to-l from-rose-950/70 to-purple-950/70 border border-rose-400/35 p-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Heart className="w-5 h-5 text-rose-400 fill-rose-400" />
                          <div>
                            <p className="text-xs font-black text-white">قلب الدعم الأسبوعي</p>
                            <p className="text-[10px] text-white/65">دعم حقيقي بالكوينز</p>
                          </div>
                        </div>
                        <span className="text-sm font-black text-[#FFE066] tabular-nums">540K</span>
                      </div>
                    </div>
                  )}

                  {previewTab === 'gifts' && (
                    <div className="relative flex-1 flex flex-col justify-between p-4">
                      <img
                        src={FEATURE_GIFTS_URL}
                        alt="الهدايا الملكية في لمتنا"
                        referrerPolicy="no-referrer"
                        className="w-full h-48 rounded-2xl object-cover border border-[#FFD700]/35"
                      />
                      <div className="space-y-2.5 pt-3">
                        <h3 className="text-base font-black text-[#FFE066]">
                          صندوق الهدايا الملكية المتحركة
                        </h3>
                        <p className="text-xs text-white/75 leading-relaxed">
                          أرسل تيجاناً ذهبية وسيارات فاخرة ومؤثرات كاملة الشاشة ترفع مستوى الثروة
                          والسحر وتضيف فوراً إلى قلب دعم الغرفة.
                        </p>
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          {[
                            { name: 'تاج ملكي', coins: '5,000' },
                            { name: 'قلب ياقوت', coins: '25,000' },
                            { name: 'هايبر كار', coins: '150,000' },
                          ].map((g) => (
                            <div
                              key={g.name}
                              className="rounded-xl bg-white/5 border border-white/10 p-2 text-center"
                            >
                              <p className="text-[11px] font-extrabold text-white">{g.name}</p>
                              <p className="text-[10px] font-bold text-[#FFE066] tabular-nums mt-0.5">
                                {g.coins}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {previewTab === 'recharge' && (
                    <div className="relative flex-1 flex flex-col justify-between p-4">
                      <img
                        src={FEATURE_VIP_URL}
                        alt="المحفظة والشحن و VIP في لمتنا"
                        referrerPolicy="no-referrer"
                        className="w-full h-48 rounded-2xl object-cover border border-[#FFD700]/35"
                      />
                      <div className="space-y-2.5 pt-3">
                        <h3 className="text-base font-black text-[#FFE066]">
                          المحفظة ووكالات الشحن المعتمدة
                        </h3>
                        <p className="text-xs text-white/75 leading-relaxed">
                          شحن فوري وآمن للكوينز، استبدال الألماس بشفافية، وعضويات VIP حتى المستوى 9
                          بإطارات وموجات صوت متزامنة لجميع الحضور.
                        </p>
                        <div className="flex items-center justify-between rounded-xl bg-amber-500/10 border border-[#FFD700]/35 px-3 py-2.5">
                          <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                            <Coins className="w-4 h-4 text-[#FFD700]" />
                            باقة البداية الرسمية
                          </span>
                          <span className="text-xs font-black text-[#FFE066] tabular-nums">
                            100,000 كونز
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Asymmetric Bento Feature Showcase (Real App Visuals) */}
      <section id="features" className="py-20 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-extrabold text-[#FFE066]">تجربة متكاملة داخل لمتنا</p>
            <h2 className="text-3xl sm:text-4xl font-black text-white">
              كل ما تحتاجه لأمسية صوتية لا تُنسى
            </h2>
            <p className="text-sm sm:text-base text-white/70 leading-relaxed">
              من الصوت المباشر النقي وحتى الهدايا ووكالات الشحن، كل تفصيل صُمم بعناية ليعمل بسلاسة
              على هاتفك الأندرويد.
            </p>
          </div>

          <div id="rooms" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Wide Primary Bento Card: Voice Rooms */}
            <article className="lg:col-span-7 rounded-3xl overflow-hidden bg-[#130824] border border-white/10 flex flex-col justify-between">
              <div className="aspect-[16/10] w-full overflow-hidden bg-black/40">
                <img
                  src={FEATURE_VOICEROOM_URL}
                  alt="غرف صوتية فاخرة في لمتنا"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                />
              </div>
              <div className="p-6 sm:p-8 space-y-3">
                <div className="flex items-center gap-2.5 text-[#FFE066]">
                  <Mic className="w-5 h-5" />
                  <span className="text-xs font-black">غرف صوتية مباشرة بمعرّف مستقل</span>
                </div>
                <h3 className="text-2xl font-black text-white">
                  غرفتك الصوتية الخاصة باسمك وعلم دولتك
                </h3>
                <p className="text-sm text-white/75 leading-relaxed">
                  كل حساب يحصل على غرفة مستقلة بمعرّف فريد قابل للنسخ والبحث، مع صوت حي فائق النقاء،
                  تخصيص خلفية وصورة الغرفة بشكل دائم، وتصنيف تلقائي حسب دولتك في الشاشة الرئيسية.
                </p>
              </div>
            </article>

            {/* Stacked Side Bento Cards */}
            <div className="lg:col-span-5 grid grid-cols-1 gap-6">
              <article className="rounded-3xl overflow-hidden bg-[#130824] border border-white/10">
                <div className="aspect-[16/9] w-full overflow-hidden bg-black/40">
                  <img
                    src={FEATURE_GIFTS_URL}
                    alt="الهدايا الملكية وقلب الدعم الأسبوعي"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                  />
                </div>
                <div className="p-6 space-y-2.5">
                  <div className="flex items-center gap-2 text-rose-300">
                    <Gift className="w-4 h-4" />
                    <span className="text-xs font-black">دعم حقيقي يتجدد كل يوم جمعة</span>
                  </div>
                  <h3 className="text-xl font-black text-white">الهدايا الملكية وقلب الدعم</h3>
                  <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
                    كل هدية بالكوينز تُحتسب مباشرة في قلب الدعم الخاص بكل غرفة على حدة، مع تصفير
                    أسبوعي عادل كل يوم جمعة للمنافسة المتجددة.
                  </p>
                </div>
              </article>

              <article className="rounded-3xl overflow-hidden bg-[#130824] border border-white/10">
                <div className="aspect-[16/9] w-full overflow-hidden bg-black/40">
                  <img
                    src={FEATURE_VIP_URL}
                    alt="عضويات VIP ووكالات الشحن"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                  />
                </div>
                <div className="p-6 space-y-2.5">
                  <div className="flex items-center gap-2 text-[#FFE066]">
                    <Crown className="w-4 h-4" />
                    <span className="text-xs font-black">VIP 1–9 ووكالات الشحن</span>
                  </div>
                  <h3 className="text-xl font-black text-white">امتيازات ملكية متزامنة</h3>
                  <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
                    إطارات، موجات صوت، ودخوليات فخمة متزامنة لحظياً بين جميع الأعضاء في الغرفة مع
                    حفظ كامل لصور البروفايل العادية والمتحركة (GIF).
                  </p>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      {/* 4. 23-Country Arab & Turkey Community Linking Section */}
      <section id="countries" className="py-16 border-t border-white/10 bg-[#0D051A]/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2 text-[#FFE066]">
                <Globe className="w-4 h-4" />
                <span className="text-xs font-black">غرف مرتبطة بأعلام الدول</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white">
                تعرّف على مجالس بلدك وكل الدول العربية بلمسة واحدة
              </h2>
              <p className="text-sm text-white/70">
                عند تسجيلك الأول تختار اسمك ودولتك وجنسك وعمرك، فيظهر علم بلدك على ملفك وغرفتك وتظهر
                غرفتك فوراً ضمن تصنيف دولتك في الشاشة الرئيسية.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
            {ARAB_AND_TURKEY_COUNTRIES.map((c) => (
              <div
                key={c.code}
                className="rounded-2xl bg-white/[0.04] border border-white/10 px-3 py-2.5 flex items-center gap-2"
              >
                <CountryFlag code={c.code} className="w-5 h-3.5 shrink-0" />
                <span className="text-xs font-bold text-white/90 truncate">{c.nameAr}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Direct Android Download & Share Hub */}
      <section id="download" className="py-20 border-t border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-[32px] bg-gradient-to-br from-[#230B44] via-[#15072A] to-[#0D041A] border border-[#FFD700]/35 p-7 sm:p-10 lg:p-12 shadow-[0_28px_80px_rgba(0,0,0,0.6)]">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="flex items-center gap-3">
                  <img
                    src={APP_ICON_URL}
                    alt="أيقونة لمتنا"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-2xl object-cover border border-[#FFD700]/60 shadow-lg"
                  />
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-black text-white">
                      حمّل لمتنا مباشرة على أندرويد
                    </h2>
                    <p className="text-xs sm:text-sm text-[#FFE066] font-bold mt-0.5">
                      مصمم حصرياً للهواتف الذكية — تثبيت فوري بدون انتظار
                    </p>
                  </div>
                </div>

                <p className="text-sm text-white/75 leading-relaxed">
                  اضغط على زر التحميل المباشر من هاتفك الأندرويد لتثبيت تطبيق <strong>لمتنا</strong>{' '}
                  مباشرة على الشاشة الرئيسية بملء الشاشة وبأيقونته الرسمية. كما يمكنك نسخ الرابط
                  لمشاركته مع أصدقائك.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={DIRECT_APK_DOWNLOAD_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-13 px-7 rounded-2xl bg-gradient-to-l from-[#FFD700] via-[#F59E0B] to-[#D97706] text-[#1A0826] text-sm sm:text-base font-black shadow-[0_12px_28px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-5 h-5" />
                    <span>تحميل مباشر APK للأندرويد</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleDirectAndroidDownload}
                    className="h-13 px-5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 text-[#FFE066]" />
                    <span>تثبيت كـ تطبيق ويب</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyShareUrl}
                    className="h-13 px-5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>تم نسخ رابط التحميل</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-[#FFE066]" />
                        <span>نسخ رابط التحميل</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded-2xl bg-black/35 border border-white/10 px-4 py-2.5 flex items-center justify-between gap-3">
                  <span dir="ltr" className="text-xs text-white/75 truncate font-mono">
                    {shareUrl}
                  </span>
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
              </div>

              {/* Clean 3-Step Mobile Install Steps Card */}
              <div className="lg:col-span-5 rounded-3xl bg-black/35 border border-white/10 p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#FFE066]">
                  <Sparkles className="w-4 h-4" />
                  <h3 className="text-sm font-black">خطوات التثبيت السريع على أندرويد</h3>
                </div>
                <ol className="space-y-3 text-xs sm:text-sm text-white/80 leading-relaxed">
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#FFD700]/20 border border-[#FFD700]/45 text-[#FFE066] text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
                      1
                    </span>
                    <span>افتح هذا الرابط من متصفح Chrome على هاتفك الأندرويد.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#FFD700]/20 border border-[#FFD700]/45 text-[#FFE066] text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
                      2
                    </span>
                    <span>
                      اضغط <strong>«تحميل مباشر للأندرويد الآن»</strong> أو اختر{' '}
                      <strong>تثبيت التطبيق</strong> من قائمة المتصفح (⋮).
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#FFD700]/20 border border-[#FFD700]/45 text-[#FFE066] text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
                      3
                    </span>
                    <span>سجّل دخولك واختر اسمك ودولتك وجنسك وعمرك وابدأ غرفتك الصوتية!</span>
                  </li>
                </ol>
                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-white/60">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#FFE066]" />
                    يعمل أيضاً على iPhone عبر Safari
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Quiet Footer */}
      <footer className="border-t border-white/10 py-10 bg-[#06020C]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/55">
          <div className="flex items-center gap-2.5">
            <img
              src={APP_ICON_URL}
              alt="لمتنا"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover border border-[#FFD700]/40"
            />
            <span className="font-bold text-white/80">
              لمتنا (LAMTNA) — جميع الحقوق محفوظة © 2026
            </span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-white transition-colors">
              المزايا
            </a>
            <a href="#download" className="hover:text-white transition-colors">
              التحميل
            </a>
            <button
              type="button"
              onClick={onOpenApp}
              className="text-[#FFE066] hover:underline font-bold cursor-pointer"
            >
              فتح التطبيق
            </button>
          </div>
        </div>
      </footer>

      {/* Direct Guided Android / iOS Install Modal (fallback when browser doesn't emit beforeinstallprompt yet) */}
      {showInstallModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowInstallModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#19092C] border border-[#FFD700]/40 p-6 space-y-4 text-right shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={APP_ICON_URL}
                  alt="لمتنا"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover border border-[#FFD700]/50"
                />
                <div>
                  <h3 className="text-base font-black text-[#FFE066]">تثبيت تطبيق لمتنا</h3>
                  <p className="text-[11px] text-white/65">
                    {isIOS ? 'دليل التثبيت على iPhone' : 'دليل التثبيت المباشر على أندرويد'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-white/85 leading-relaxed">
                <li>
                  1. اضغط على زر المشاركة <Share className="w-3.5 h-3.5 inline text-sky-300" /> أسفل
                  متصفح Safari.
                </li>
                <li>
                  2. اختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> (Add to Home Screen).
                </li>
                <li>3. اضغط «إضافة» وسيظهر تطبيق لمتنا بأيقونته الكاملة.</li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-white/85 leading-relaxed">
                <li>
                  1.{' '}
                  {isAndroid
                    ? 'اضغط على القائمة (⋮) أعلى متصفح Chrome في هاتفك الأندرويد.'
                    : 'افتح رابط التحميل على هاتفك الأندرويد عبر متصفح Chrome.'}
                </li>
                <li>
                  2. اختر <strong>«تثبيت التطبيق»</strong> (Install App) أو{' '}
                  <strong>«الإضافة إلى الشاشة الرئيسية»</strong>.
                </li>
                <li>3. اضغط «تثبيت» ليُحمّل التطبيق مباشرة ويعمل بملء الشاشة.</li>
              </ol>
            )}

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowInstallModal(false);
                  onOpenApp();
                }}
                className="flex-1 h-11 rounded-2xl bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826] text-xs font-black cursor-pointer"
              >
                فتح التطبيق الآن
              </button>
              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="h-11 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer"
              >
                {copiedLink ? 'تم النسخ ✓' : 'نسخ الرابط'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
