import React, { useEffect, useState } from 'react';
import {
  Gift,
  Save,
  Search,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { GIFTS_CATALOG, SHOP_FRAMES, SHOP_VEHICLES } from '../data/assets';
import { LEGENDARY_GIFTS_ALLOWLIST, WESSAL_STORE_SECTIONS } from '../services/wessalStorage';
import {
  GIFT_CATEGORY_LABELS_AR,
  createDefaultAppPricingConfig,
  saveAppPricingConfig,
  subscribeAppPricingConfig,
  type AppPricingConfig,
  type GiftCategoryDefaultKey,
} from '../lib/pricingConfig';

interface OwnerPricingTabProps {
  firebaseUser: User | null;
  isVerifiedOwner: boolean;
  onOpenLuckyTab?: () => void;
  onOpenBonusTab?: () => void;
  onToast: (msg: string) => void;
}

type PricingSubTab = 'gifts' | 'store';

export const OwnerPricingTab: React.FC<OwnerPricingTabProps> = ({
  firebaseUser,
  isVerifiedOwner,
  onOpenLuckyTab,
  onOpenBonusTab,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<PricingSubTab>('gifts');
  const [pricing, setPricing] = useState<AppPricingConfig>(() => createDefaultAppPricingConfig());
  const [legendarySearch, setLegendarySearch] = useState('');
  const [savingPricing, setSavingPricing] = useState(false);

  useEffect(() => {
    const unsubP = subscribeAppPricingConfig(setPricing);
    return () => {
      unsubP();
    };
  }, []);

  const handleSavePricing = async () => {
    if (!firebaseUser || !isVerifiedOwner || savingPricing) return;
    setSavingPricing(true);
    try {
      await saveAppPricingConfig(firebaseUser.uid, pricing);
      onToast('تم حفظ جميع أسعار الهدايا والمتجر في Firebase بنجاح.');
    } catch (err) {
      console.error('saveAppPricingConfig error:', err);
      onToast('تعذر حفظ الأسعار — تحقق من صلاحية المالك في Firestore.');
    } finally {
      setSavingPricing(false);
    }
  };

  const filteredLegendary = LEGENDARY_GIFTS_ALLOWLIST.filter((item) => {
    const q = legendarySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.arabicLabel.toLowerCase().includes(q) ||
      item.key.toLowerCase().includes(q)
    );
  });

  if (!isVerifiedOwner) {
    return (
      <div className="rounded-3xl bg-[#160820] border border-rose-400/35 p-8 text-center text-sm text-rose-200">
        تعديل الأسعار متاح حصرياً لحساب المالك الرسمي.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Shortcut to Dedicated Bonus Control Unit */}
      {onOpenBonusTab && (
        <div className="rounded-2xl bg-[#160820] border border-purple-400/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-right">
            <p className="text-xs font-extrabold text-purple-200">وحدة تحكم البونص (الشحن والفيبي)</p>
            <p className="text-[11px] text-white/60">
              لتفعيل وإظهار بونص الشحن (20%) وبونص VIP (100%) للجميع فوراً أو ضبط أيام آخر الشهر.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenBonusTab}
            className="h-9 px-4 rounded-xl bg-purple-600/30 hover:bg-purple-600/45 border border-purple-300/40 text-xs font-bold text-purple-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Gift className="w-3.5 h-3.5" />
            <span>فتح وحدة تحكم البونص</span>
          </button>
        </div>
      )}

      {/* Organized Sub-navigation */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#160820] border border-white/10">
        {[
          { id: 'gifts' as const, label: 'أسعار الهدايا', icon: Gift },
          { id: 'store' as const, label: 'أسعار المتجر', icon: ShoppingBag },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`h-11 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826]'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: GIFT PRICES                                            */}
      {/* ================================================================= */}
      {subTab === 'gifts' && (
        <div className="space-y-5">
          {/* Quick link to Lucky Gifts pricing */}
          {onOpenLuckyTab && (
            <div className="rounded-2xl bg-[#160820] border border-amber-400/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-right">
                <p className="text-xs font-extrabold text-[#FFE066]">أسعار هدايا الحظ الـ 8</p>
                <p className="text-[11px] text-white/60">
                  تُدار من قسم «هدايا الحظ» إلى جانب سياسة الربح والخسارة (0%–60%).
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenLuckyTab}
                className="h-9 px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-[#FFD700]/40 text-xs font-bold text-[#FFE066] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>فتح هدايا الحظ</span>
              </button>
            </div>
          )}

          {/* Basic Gifts */}
          <section className="rounded-2xl bg-[#160820] border border-white/10 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white">الهدايا الأساسية</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {GIFTS_CATALOG.map((g) => (
                <label
                  key={g.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-3 py-2.5"
                >
                  <span className="text-xs font-bold text-white truncate">{g.name}</span>
                  <input
                    type="number"
                    min={1}
                    max={100000000}
                    value={pricing.defaultGifts[g.id] ?? g.price}
                    onChange={(e) =>
                      setPricing((prev) => ({
                        ...prev,
                        defaultGifts: {
                          ...prev.defaultGifts,
                          [g.id]: Math.max(1, Number(e.target.value) || 1),
                        },
                      }))
                    }
                    className="w-28 h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                    dir="ltr"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Storage Gift Category Default Prices */}
          <section className="rounded-2xl bg-[#160820] border border-white/10 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-white">الأسعار الافتراضية لأقسام الهدايا</h3>
              <p className="text-[11px] text-white/55 mt-0.5">
                تنطبق تلقائياً على جميع الهدايا المرفوعة في كل قسم داخل الغرفة الصوتية.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(Object.keys(GIFT_CATEGORY_LABELS_AR) as GiftCategoryDefaultKey[]).map((key) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-3 py-2.5"
                >
                  <span className="text-xs font-bold text-white truncate">
                    {GIFT_CATEGORY_LABELS_AR[key]}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={100000000}
                    value={pricing.categoryDefaults[key] ?? 500}
                    onChange={(e) =>
                      setPricing((prev) => ({
                        ...prev,
                        categoryDefaults: {
                          ...prev.categoryDefaults,
                          [key]: Math.max(1, Number(e.target.value) || 1),
                        },
                      }))
                    }
                    className="w-28 h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                    dir="ltr"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Legendary Gifts (All 22) */}
          <section className="rounded-2xl bg-[#160820] border border-white/10 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-white">
                الهدايا الأسطورية ({LEGENDARY_GIFTS_ALLOWLIST.length})
              </h3>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-white/40 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={legendarySearch}
                  onChange={(e) => setLegendarySearch(e.target.value)}
                  placeholder="بحث باسم الهدية..."
                  className="w-full h-9 rounded-xl bg-black/40 border border-white/15 pr-8 pl-3 text-xs text-white focus:outline-none focus:border-[#FFD700]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredLegendary.map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{item.arabicLabel}</p>
                    <p className="text-[10px] text-white/45 truncate" dir="ltr">
                      {item.key}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={100000000}
                    value={pricing.legendaryGifts[item.key] ?? item.defaultCoins}
                    onChange={(e) =>
                      setPricing((prev) => ({
                        ...prev,
                        legendaryGifts: {
                          ...prev.legendaryGifts,
                          [item.key]: Math.max(1, Number(e.target.value) || 1),
                        },
                      }))
                    }
                    className="w-32 h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700] shrink-0"
                    dir="ltr"
                  />
                </label>
              ))}
            </div>
          </section>

          <button
            type="button"
            disabled={savingPricing}
            onClick={handleSavePricing}
            className="w-full h-12 rounded-2xl bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{savingPricing ? 'جارٍ حفظ أسعار الهدايا...' : 'حفظ جميع أسعار الهدايا'}</span>
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: STORE PRICES & DURATIONS                               */}
      {/* ================================================================= */}
      {subTab === 'store' && (
        <div className="space-y-5">
          {/* 8 Main Store Sections */}
          <section className="rounded-2xl bg-[#160820] border border-white/10 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-white">أقسام المتجر الملكي (السعر والمدة)</h3>
              <p className="text-[11px] text-white/55 mt-0.5">
                تحكم في سعر الكوينز ومدة الصلاحية بالأيام لكل قسم داخل المتجر مباشرة.
              </p>
            </div>
            <div className="space-y-2.5">
              {WESSAL_STORE_SECTIONS.map((sec) => {
                const entry = pricing.storeSections[sec.id];
                return (
                  <div
                    key={sec.id}
                    className="rounded-xl bg-black/35 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-white">{sec.label}</p>
                      <p className="text-[10px] text-white/45 truncate" dir="ltr">
                        {sec.subtitle}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:w-72 shrink-0">
                      <label className="space-y-1">
                        <span className="block text-[10px] text-white/55">السعر (كوينز)</span>
                        <input
                          type="number"
                          min={1}
                          max={100000000}
                          value={entry?.priceCoins ?? 100000}
                          onChange={(e) =>
                            setPricing((prev) => ({
                              ...prev,
                              storeSections: {
                                ...prev.storeSections,
                                [sec.id]: {
                                  ...prev.storeSections[sec.id],
                                  priceCoins: Math.max(1, Number(e.target.value) || 1),
                                },
                              },
                            }))
                          }
                          className="w-full h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                          dir="ltr"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] text-white/55">المدة (أيام)</span>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={entry?.durationDays ?? 7}
                          onChange={(e) =>
                            setPricing((prev) => ({
                              ...prev,
                              storeSections: {
                                ...prev.storeSections,
                                [sec.id]: {
                                  ...prev.storeSections[sec.id],
                                  durationDays: Math.max(1, Math.min(365, Number(e.target.value) || 1)),
                                },
                              },
                            }))
                          }
                          className="w-full h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-cyan-300 tabular-nums focus:outline-none focus:border-[#FFD700]"
                          dir="ltr"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Local Frames */}
          <section className="rounded-2xl bg-[#160820] border border-white/10 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white">الإطارات المحلية الإضافية</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SHOP_FRAMES.map((fr) => (
                <label
                  key={fr.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-3 py-2.5"
                >
                  <span className="text-xs font-bold text-white truncate">{fr.name}</span>
                  <input
                    type="number"
                    min={1}
                    max={100000000}
                    value={pricing.localFrames[fr.id] ?? fr.price}
                    onChange={(e) =>
                      setPricing((prev) => ({
                        ...prev,
                        localFrames: {
                          ...prev.localFrames,
                          [fr.id]: Math.max(1, Number(e.target.value) || 1),
                        },
                      }))
                    }
                    className="w-32 h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                    dir="ltr"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Vehicles & Entry Cars */}
          <section className="rounded-2xl bg-[#160820] border border-white/10 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white">السيارات والدخوليات</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SHOP_VEHICLES.map((v) => (
                <label
                  key={v.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-3 py-2.5"
                >
                  <span className="text-xs font-bold text-white truncate">{v.name}</span>
                  <input
                    type="number"
                    min={1}
                    max={100000000}
                    value={pricing.vehicles[v.id] ?? v.price}
                    onChange={(e) =>
                      setPricing((prev) => ({
                        ...prev,
                        vehicles: {
                          ...prev.vehicles,
                          [v.id]: Math.max(1, Number(e.target.value) || 1),
                        },
                      }))
                    }
                    className="w-32 h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                    dir="ltr"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Animated Profile Avatar (GIF) Firebase Rules & VIP 7+ Free Access */}
          <section className="rounded-2xl bg-[#160820] border border-[#FFD700]/30 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#FFE066] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#FFD700]" />
                <span>إعدادات الصورة الرمزية المتحركة (GIF)</span>
              </h3>
              <span className="text-[11px] font-bold text-purple-200/80">
                متزامن في Firebase
              </span>
            </div>
            <p className="text-[11px] text-white/65 leading-relaxed">
              يُحدد سعر شراء الصورة المتحركة ومدتها قبل عودة الصورة السابقة تلقائياً، والمستوى الأدنى لـ VIP الذي يحصل على تغيير الصورة المتحركة مجاناً بلا حدود (الافتراضي: 300,000 كوينز لمدة 30 يوماً، ومجاني لـ VIP 7 و 8 و 9 و 10).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-1.5">
                <span className="block text-[11px] font-bold text-white/80">سعر الشراء (كوينز)</span>
                <input
                  type="number"
                  min={1}
                  max={100000000}
                  value={pricing.animatedAvatar.priceCoins}
                  onChange={(e) =>
                    setPricing((prev) => ({
                      ...prev,
                      animatedAvatar: {
                        ...prev.animatedAvatar,
                        priceCoins: Math.max(1, Number(e.target.value) || 300000),
                      },
                    }))
                  }
                  className="w-full h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                  dir="ltr"
                />
              </label>

              <label className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-1.5">
                <span className="block text-[11px] font-bold text-white/80">مدة الصلاحية (أيام)</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={pricing.animatedAvatar.durationDays}
                  onChange={(e) =>
                    setPricing((prev) => ({
                      ...prev,
                      animatedAvatar: {
                        ...prev.animatedAvatar,
                        durationDays: Math.max(1, Math.min(365, Number(e.target.value) || 30)),
                      },
                    }))
                  }
                  className="w-full h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-emerald-300 tabular-nums focus:outline-none focus:border-[#FFD700]"
                  dir="ltr"
                />
              </label>

              <label className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-1.5">
                <span className="block text-[11px] font-bold text-white/80">مجاني ابتداءً من VIP</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={pricing.animatedAvatar.freeMinVipTier}
                  onChange={(e) =>
                    setPricing((prev) => ({
                      ...prev,
                      animatedAvatar: {
                        ...prev.animatedAvatar,
                        freeMinVipTier: Math.max(1, Math.min(10, Number(e.target.value) || 7)),
                      },
                    }))
                  }
                  className="w-full h-9 rounded-lg bg-[#0B0617] border border-white/15 px-2.5 text-left text-xs font-extrabold text-purple-300 tabular-nums focus:outline-none focus:border-[#FFD700]"
                  dir="ltr"
                />
              </label>
            </div>
          </section>

          <button
            type="button"
            disabled={savingPricing}
            onClick={handleSavePricing}
            className="w-full h-12 rounded-2xl bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{savingPricing ? 'جارٍ حفظ أسعار المتجر...' : 'حفظ جميع أسعار المتجر'}</span>
          </button>
        </div>
      )}

    </div>
  );
};
