import React, { useEffect, useState } from 'react';
import {
  Building2,
  ChevronRight,
  ArrowLeftRight,
  Receipt,
  Coins,
  CheckCircle2,
  Clock,
  Gift,
  LogIn,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { RECHARGE_PACKAGES, type OfficialCoinPackage } from '../data/assets';
import type { InvoiceRecord } from '../types/app';
import { CyanDiamond3D } from '../components/LuxuryAssets';
import { auth, FIREBASE_PROJECT_ID, googleProvider } from '../lib/firebase';
import {
  DIAMOND_TO_AGENCY_BONUS_COINS,
  approveRechargeOrder,
  computeDiamondExchangeQuote,
  isUserAdminEmail,
  rejectRechargeOrder,
  resolveDisplayEmail,
  seedOfficialRechargePackages,
  submitAgencyRechargeOrder,
  subscribeActiveRechargePackages,
  subscribeUserDiamondExchanges,
  subscribeUserInvoices,
  subscribeUserReceivedDiamondCredits,
  subscribeUserRechargeOrders,
  updateDiamondExchangeStatus,
  type DiamondExchangeMode,
  type FirestoreDiamondExchange,
  type FirestoreGiftDiamondCredit,
  type FirestoreRechargeOrder,
  type FirestoreUserWallet,
  type FirestoreWalletInvoice,
} from '../lib/walletFirestore';

import type {
  AppPricingConfig,
  MonthEndBonusConfig,
  VipMonthEndBonusConfig,
} from '../lib/pricingConfig';
import {
  computeMonthEndBonusWindow,
} from '../lib/pricingConfig';
import { MonthEndRechargePromoCard } from '../components/MonthEndRechargePromoCard';
import { VipMonthEndPromoCard } from '../components/VipMonthEndPromoCard';

interface WalletScreenProps {
  initialTab: 'recharge' | 'exchange' | 'invoice';
  coins: number;
  isInfiniteCoins?: boolean;
  hasActiveAgency?: boolean;
  diamonds: number;
  vipPoints: number;
  invoices: InvoiceRecord[];
  firebaseUser: User | null;
  firestoreWallet: FirestoreUserWallet | null;
  monthEndBonusConfig?: MonthEndBonusConfig | null;
  vipMonthEndBonusConfig?: VipMonthEndBonusConfig | null;
  pricingConfig?: AppPricingConfig | null;
  onRecharge: (coinsAmount: number, priceUsd: string) => void;
  onExchange: (
    diamondsToConvert: number,
    mode: DiamondExchangeMode,
    agencyInfo?: { agencyName?: string; agencyAccountId?: string }
  ) => Promise<boolean> | boolean | void;
  onOpenRechargeAgency?: () => void;
  onToast?: (msg: string) => void;
  onBack: () => void;
}

/** Classical Gold Coin Emblem matching the attached "عروض الشهر" screenshots */
const TempleGoldCoinSVG: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="coinGoldRim" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#FFF5B8" />
        <stop offset="48%" stopColor="#F5C736" />
        <stop offset="100%" stopColor="#B8820E" />
      </radialGradient>
      <radialGradient id="coinGoldInner" cx="45%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#FFE982" />
        <stop offset="70%" stopColor="#E6AF1F" />
        <stop offset="100%" stopColor="#B9820B" />
      </radialGradient>
    </defs>
    {/* Outer golden disc */}
    <circle cx="32" cy="32" r="29" fill="url(#coinGoldRim)" stroke="#C89116" strokeWidth="1.5" />
    {/* Inner dotted ring */}
    <circle
      cx="32"
      cy="32"
      r="24.5"
      fill="url(#coinGoldInner)"
      stroke="#FFF4B8"
      strokeWidth="1.2"
      strokeDasharray="2 2.4"
    />
    {/* Classical temple / pillar emblem */}
    <path d="M18 26 L32 16 L46 26 Z" fill="#FFF7C8" stroke="#B8820E" strokeWidth="1.1" strokeLinejoin="round" />
    <rect x="20" y="26.5" width="24" height="3" rx="1" fill="#FFF3AE" />
    <rect x="22" y="30.5" width="3.2" height="12" rx="1" fill="#FFF7C8" />
    <rect x="27.6" y="30.5" width="3.2" height="12" rx="1" fill="#FFF7C8" />
    <rect x="33.2" y="30.5" width="3.2" height="12" rx="1" fill="#FFF7C8" />
    <rect x="38.8" y="30.5" width="3.2" height="12" rx="1" fill="#FFF7C8" />
    <rect x="19" y="43" width="26" height="3.6" rx="1.5" fill="#FFF3AE" stroke="#B8820E" strokeWidth="0.9" />
  </svg>
);

export const WalletScreen: React.FC<WalletScreenProps> = ({
  initialTab,
  coins,
  isInfiniteCoins = false,
  hasActiveAgency = false,
  diamonds,
  vipPoints,
  invoices,
  firebaseUser,
  firestoreWallet,
  monthEndBonusConfig = null,
  vipMonthEndBonusConfig = null,
  onExchange,
  onOpenRechargeAgency,
  onToast,
  onBack,
}) => {
  const [tab, setTab] = useState<'recharge' | 'exchange' | 'invoice'>(initialTab);
  const [showExchangeModal, setShowExchangeModal] = useState(false);
  const [exchangeMode, setExchangeMode] = useState<DiamondExchangeMode>('to_coins');
  const [exchangeAmount, setExchangeAmount] = useState(100);
  const [agencyName, setAgencyName] = useState('');
  const [agencyAccountId, setAgencyAccountId] = useState('');
  const [exchangeBusy, setExchangeBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [livePackages, setLivePackages] = useState<OfficialCoinPackage[]>([]);
  const [firestoreInvoices, setFirestoreInvoices] = useState<FirestoreWalletInvoice[]>([]);
  const [orders, setOrders] = useState<FirestoreRechargeOrder[]>([]);
  const [diamondExchanges, setDiamondExchanges] = useState<FirestoreDiamondExchange[]>([]);
  const [receivedCredits, setReceivedCredits] = useState<FirestoreGiftDiamondCredit[]>([]);
  const [selectedPkgModal, setSelectedPkgModal] = useState<OfficialCoinPackage | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);

  const isAdmin = isUserAdminEmail(firebaseUser, firestoreWallet);
  const displayCoins = hasActiveAgency
    ? coins
    : firebaseUser && firestoreWallet
      ? firestoreWallet.coins
      : coins;
  const displayVipPoints = firebaseUser && firestoreWallet ? firestoreWallet.vipPoints : vipPoints;
  const displayDiamonds = firebaseUser && firestoreWallet ? firestoreWallet.diamonds : diamonds;
  const packagesToRender = livePackages.length > 0 ? livePackages : RECHARGE_PACKAGES;
  const clampedExchangeInput = Math.max(0, Math.min(displayDiamonds, Math.floor(Number(exchangeAmount) || 0)));
  const exchangeQuote = computeDiamondExchangeQuote(clampedExchangeInput, exchangeMode);

  // Live Firestore subscriptions when user is authenticated
  useEffect(() => {
    if (!firebaseUser) {
      setLivePackages([]);
      setFirestoreInvoices([]);
      setOrders([]);
      setDiamondExchanges([]);
      setReceivedCredits([]);
      return;
    }
    const unsubPkg = subscribeActiveRechargePackages(
      (pkgs) => setLivePackages(pkgs),
      (err) => setWalletError(err.message)
    );
    const unsubInv = subscribeUserInvoices(
      firebaseUser.uid,
      (invs) => setFirestoreInvoices(invs),
      (err) => setWalletError(err.message)
    );
    const unsubOrd = subscribeUserRechargeOrders(
      firebaseUser.uid,
      isAdmin,
      (list) => setOrders(list),
      (err) => setWalletError(err.message)
    );
    const unsubExchanges = subscribeUserDiamondExchanges(
      firebaseUser.uid,
      isAdmin,
      (list) => setDiamondExchanges(list),
      (err) => setWalletError(err.message)
    );
    const unsubCredits = subscribeUserReceivedDiamondCredits(
      firebaseUser.uid,
      (list) => setReceivedCredits(list),
      (err) => setWalletError(err.message)
    );
    return () => {
      unsubPkg();
      unsubInv();
      unsubOrd();
      unsubExchanges();
      unsubCredits();
    };
  }, [firebaseUser, isAdmin]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setWalletError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      onToast?.(`تم تسجيل الدخول وربط المحفظة بمشروع ${FIREBASE_PROJECT_ID}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google';
      setWalletError(msg);
      onToast?.('تعذر تسجيل الدخول عبر Google');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmOrder = async (pkg: OfficialCoinPackage) => {
    if (!firebaseUser) {
      setSelectedPkgModal(null);
      await handleGoogleSignIn();
      return;
    }
    setBusyId(pkg.id);
    setWalletError(null);
    try {
      await submitAgencyRechargeOrder(firebaseUser, pkg);
      setSelectedPkgModal(null);
      onToast?.(
        `تم إرسال طلب شحن ${pkg.coins.toLocaleString('en-US')} كوينز (${Math.floor(
          pkg.coins / 1000
        ).toLocaleString('en-US')} نقطة VIP) إلى وكالة الشحن المعتمدة`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر إرسال طلب الشحن';
      setWalletError(msg);
      onToast?.(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedPackages = async () => {
    setBusyId('seed');
    setWalletError(null);
    try {
      await seedOfficialRechargePackages();
      onToast?.('تم حفظ الباقات الـ 8 الرسمية في قاعدة بيانات wisallive-ee1d3');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر حفظ الباقات';
      setWalletError(msg);
      onToast?.(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveOrder = async (order: FirestoreRechargeOrder) => {
    setBusyId(order.id);
    try {
      const res = await approveRechargeOrder(order);
      const parts: string[] = [
        `تم تأكيد الطلب وإضافة ${order.coins.toLocaleString('en-US')} كوينز`,
      ];
      if (res.bonusCoins > 0) {
        parts.push(`+ ${res.bonusCoins.toLocaleString('en-US')} كوينز بونص (${res.bonusPercent}%)`);
      }
      parts.push(`و${order.vipPoints.toLocaleString('en-US')} نقطة VIP`);
      if (res.bonusVipPoints > 0) {
        parts.push(`+ ${res.bonusVipPoints.toLocaleString('en-US')} VIP إضافية (${res.bonusVipPercent}%)`);
      }
      onToast?.(parts.join(' '));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تأكيد الطلب';
      setWalletError(msg);
      onToast?.(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectOrder = async (order: FirestoreRechargeOrder) => {
    setBusyId(order.id);
    try {
      await rejectRechargeOrder(order);
      onToast?.('تم رفض طلب الشحن');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر رفض الطلب';
      setWalletError(msg);
      onToast?.(msg);
    } finally {
      setBusyId(null);
    }
  };

  const openExchangeModal = (mode: DiamondExchangeMode) => {
    setExchangeMode(mode);
    const defaultAmount = displayDiamonds >= 100 ? 100 : displayDiamonds >= 2 ? displayDiamonds : 100;
    setExchangeAmount(defaultAmount);
    setShowExchangeModal(true);
  };

  const handleConfirmExchange = async () => {
    if (exchangeBusy) return;
    if (exchangeQuote.diamondsSpent < 2 || displayDiamonds < exchangeQuote.diamondsSpent) {
      onToast?.('الحد الأدنى للاستبدال هو 2 ألماسة (تُحوّل إلى 1 كوينز).');
      return;
    }
    setExchangeBusy(true);
    setWalletError(null);
    try {
      const ok = await onExchange(
        exchangeQuote.diamondsSpent,
        exchangeMode,
        exchangeMode === 'to_agency'
          ? {
              agencyName: agencyName.trim() || undefined,
              agencyAccountId: agencyAccountId.trim() || undefined,
            }
          : undefined
      );
      if (ok !== false) {
        setShowExchangeModal(false);
        setAgencyName('');
        setAgencyAccountId('');
      }
    } finally {
      setExchangeBusy(false);
    }
  };

  const handleUpdateExchangeStatus = async (
    exchange: FirestoreDiamondExchange,
    status: 'completed' | 'rejected'
  ) => {
    setBusyId(exchange.id);
    setWalletError(null);
    try {
      await updateDiamondExchangeStatus(exchange.id, exchange.userId, status);
      onToast?.(
        status === 'completed'
          ? `تم اعتماد تحويل ${exchange.totalCoinsCredited.toLocaleString('en-US')} كوينز لوكيل الشحن`
          : 'تم رفض طلب تحويل الألماس لوكيل الشحن'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تحديث حالة التحويل';
      setWalletError(msg);
      onToast?.(msg);
    } finally {
      setBusyId(null);
    }
  };

  const pendingOrders = orders.filter((o) => o.status === 'pending');

  return (
    <div
      className={`min-h-screen w-full pb-16 transition-colors ${
        tab === 'recharge' ? 'bg-[#0C3B2E]' : 'bg-[#060916]'
      }`}
    >
      {/* Top Header */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-3">
        <header className="relative flex items-center justify-between h-14 mb-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          <nav className="flex items-center gap-7 sm:gap-12">
            {[
              { id: 'recharge' as const, label: 'شحن' },
              { id: 'exchange' as const, label: 'التبادل' },
              { id: 'invoice' as const, label: 'الفاتورة' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative py-2.5 text-base sm:text-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === item.id ? 'text-white' : 'text-white/50 hover:text-white/80'
                }`}
              >
                {item.label}
                {tab === 'recharge' && item.id === 'recharge' ? (
                  <span className="absolute bottom-0 right-1/2 translate-x-1/2 w-8 h-0.5 rounded-full bg-[#E8C547]" />
                ) : tab === item.id ? (
                  <span className="absolute bottom-0 right-1/2 translate-x-1/2 w-8 h-0.5 rounded-full bg-white" />
                ) : null}
              </button>
            ))}
          </nav>

          <div className="w-11 shrink-0" />
        </header>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: RECHARGE — EXACT "عروض الشهر" SHEET MATCHING SCREENSHOTS   */}
      {/* ================================================================= */}
      {tab === 'recharge' && (
        <div className="max-w-lg mx-auto mt-1 rounded-t-[30px] bg-[#F8FAF5] text-[#0E2F26] shadow-[0_-12px_40px_rgba(0,0,0,0.35)] px-5 pt-3 pb-10 min-h-[calc(100vh-76px)]">
          {/* Top Grab Handle */}
          <div className="w-11 h-1.5 rounded-full bg-[#DCE2D6] mx-auto mb-5" />

          {/* Title & Subtitle */}
          <div className="text-right mb-5">
            <h1 className="text-3xl font-extrabold text-[#0B3B2E] tracking-tight">عروض الشهر</h1>
            <p className="text-sm font-medium text-[#5A6C64] mt-1.5">
              اختر باقة الكوينزات المناسبة لك
            </p>
          </div>

          {/* Real Firebase Sign-in / Connection Strip */}
          {!firebaseUser ? (
            <div className="rounded-2xl bg-[#E7F0EA] border border-[#C6D8CC] px-4 py-3 mb-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D3B2E]">اربط حسابك بقاعدة البيانات ({FIREBASE_PROJECT_ID})</p>
                <p className="text-[11px] text-[#4C655B] mt-0.5">
                  لتحديث رصيد الكوينز ونقاط VIP تلقائياً وحفظ طلبات الشحن الحقيقية
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authBusy}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#0C3B2E] hover:bg-[#125240] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{authBusy ? 'جارٍ...' : 'دخول Google'}</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#E9F2EC] border border-[#C8DCD0] px-4 py-2.5 mb-4 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="font-bold text-[#0D3B2E] truncate">
                  متصل بـ {FIREBASE_PROJECT_ID} · {firebaseUser.displayName || resolveDisplayEmail(firebaseUser, firestoreWallet)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="text-[11px] font-bold text-[#5A6C64] hover:text-rose-700 cursor-pointer shrink-0"
              >
                خروج
              </button>
            </div>
          )}

          {walletError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 mb-4 text-xs text-rose-800">
              {walletError}
            </div>
          )}

          {/* Month-End 4-Day Recharge Bonus Card (Visible strictly when active) */}
          {monthEndBonusConfig && computeMonthEndBonusWindow(monthEndBonusConfig).isActiveNow && (() => {
            const now = new Date();
            const earnedThisMonth = firestoreInvoices.reduce((sum, inv) => {
              if (!inv.title?.includes('عرض نهاية الشهر') || inv.status !== 'completed') return sum;
              const dt = inv.createdAt?.toDate?.();
              if (!dt || dt.getMonth() !== now.getMonth() || dt.getFullYear() !== now.getFullYear()) return sum;
              return sum + Math.max(0, Number(inv.deltaCoins ?? 0));
            }, 0);
            return (
              <div className="mb-5">
                <MonthEndRechargePromoCard
                  config={monthEndBonusConfig}
                  earnedBonusCoins={earnedThisMonth}
                  variant="light"
                />
              </div>
            );
          })()}

          {/* Month-End 3-Day 100% VIP Points Bonus Card (Visible strictly when active) */}
          {vipMonthEndBonusConfig && computeMonthEndBonusWindow(vipMonthEndBonusConfig).isActiveNow && (() => {
            const now = new Date();
            const earnedVipThisMonth = firestoreInvoices.reduce((sum, inv) => {
              if (!inv.title?.includes('نقاط VIP نهاية الشهر') || inv.status !== 'completed') return sum;
              const dt = inv.createdAt?.toDate?.();
              if (!dt || dt.getMonth() !== now.getMonth() || dt.getFullYear() !== now.getFullYear()) return sum;
              return sum + Math.max(0, Number(inv.deltaVipPoints ?? 0));
            }, 0);
            return (
              <div className="mb-5">
                <VipMonthEndPromoCard
                  config={vipMonthEndBonusConfig}
                  earnedBonusVipPoints={earnedVipThisMonth}
                  variant="light"
                />
              </div>
            );
          })()}

          {/* Top Balance Card (Exact layout from screenshot) */}
          <div className="rounded-2xl bg-[#F3F6EE] border border-[#DEE4D8] px-4 py-4 mb-5 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <TempleGoldCoinSVG className="w-12 h-12 shrink-0" />
            <div className="flex-1 text-right min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#5C6E66]">رصيد الكوينزات الحالي</p>
                {isInfiniteCoins ? (
                  <span className="text-[10px] font-extrabold text-[#9A6B05] bg-[#FEF3C7] border border-[#F59E0B]/40 rounded-full px-2 py-0.5">
                    مالك المنصة · لا نهائي
                  </span>
                ) : hasActiveAgency ? (
                  <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-100 border border-emerald-300 rounded-full px-2 py-0.5">
                    متزامن مع وكالة الشحن
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mt-0.5">
                <p className="text-2xl sm:text-3xl font-extrabold text-[#C99B1D] tabular-nums leading-tight">
                  {isInfiniteCoins ? '∞' : coins.toLocaleString('en-US')}
                </p>
                <span className="text-xs font-bold text-[#4A6258] tabular-nums bg-white/80 border border-[#DCE3D7] rounded-full px-2.5 py-0.5">
                  {displayVipPoints.toLocaleString('en-US')} نقطة VIP
                </span>
              </div>
            </div>
          </div>

          {/* Admin-only one-time sync if Firestore rechargePackages collection is empty */}
          {isAdmin && livePackages.length === 0 && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300/70 px-4 py-3 mb-4 flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-amber-900">
                الباقات الـ 8 غير مزامنة بعد في مجموعة rechargePackages داخل {FIREBASE_PROJECT_ID}.
              </p>
              <button
                type="button"
                disabled={busyId === 'seed'}
                onClick={handleSeedPackages}
                className="shrink-0 px-3.5 h-9 rounded-full bg-[#C99B1D] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {busyId === 'seed' ? 'جارٍ الحفظ...' : 'حفظ الباقات'}
              </button>
            </div>
          )}

          {/* Exact 2-Column 8-Package Grid Matching Screenshots */}
          <div className="grid grid-cols-2 gap-3.5 mb-5">
            {packagesToRender.map((pkg) => {
              const exactVipPoints = Math.floor(pkg.coins / 1000);
              const bonusWin = monthEndBonusConfig ? computeMonthEndBonusWindow(monthEndBonusConfig) : null;
              const pkgBonusCoins =
                bonusWin && bonusWin.isActiveNow && bonusWin.bonusPercent > 0
                  ? Math.floor(pkg.coins * (bonusWin.bonusPercent / 100))
                  : 0;
              const vipBonusWin = vipMonthEndBonusConfig
                ? computeMonthEndBonusWindow(vipMonthEndBonusConfig)
                : null;
              const pkgBonusVip =
                vipBonusWin && vipBonusWin.isActiveNow && vipBonusWin.bonusPercent > 0
                  ? Math.floor(exactVipPoints * (vipBonusWin.bonusPercent / 100))
                  : 0;
              return (
                <div
                  key={pkg.id}
                  className="rounded-2xl bg-[#F3F5EE] border border-[#E0E5DA] px-3.5 py-4 flex flex-col items-center text-center shadow-[0_1px_2px_rgba(12,59,46,0.03)]"
                >
                  <TempleGoldCoinSVG className="w-10 h-10 mb-2.5" />
                  <p className="text-xl sm:text-[22px] font-extrabold text-[#D09F23] tabular-nums leading-tight">
                    {pkg.coins.toLocaleString('en-US')}
                  </p>
                  {pkgBonusCoins > 0 && (
                    <p className="text-[11px] font-extrabold text-[#EA580C] tabular-nums mt-0.5">
                      +{pkgBonusCoins.toLocaleString('en-US')} بونص ({bonusWin?.bonusPercent}%)
                    </p>
                  )}
                  <p className="text-xs font-semibold text-[#5E6E67] tabular-nums mt-1">
                    {exactVipPoints.toLocaleString('en-US')} نقطة VIP
                  </p>
                  {pkgBonusVip > 0 && (
                    <p className="text-[11px] font-extrabold text-[#7C3AED] tabular-nums mt-0.5">
                      +{pkgBonusVip.toLocaleString('en-US')} VIP ({vipBonusWin?.bonusPercent}%)
                    </p>
                  )}
                  <div className="mb-3" />
                  <button
                    type="button"
                    onClick={() => setSelectedPkgModal(pkg)}
                    className="w-full h-11 rounded-full bg-[#D2A733] hover:bg-[#C39724] active:scale-[0.98] text-white text-base font-extrabold tabular-nums transition-all cursor-pointer shadow-sm"
                  >
                    {pkg.price}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Exact Soft Mint-Green Notice Box from Screenshot 1 */}
          <div className="rounded-2xl bg-[#E5EEE8] border border-[#CADBD0] px-4 py-4 text-right text-sm font-medium text-[#1F4236] leading-relaxed">
            <p>
              الشحن داخل التطبيق عبر Google Play غير مفعّل حاليًا. اشحن عن طريق وكالة شحن معتمدة.
            </p>
            {onOpenRechargeAgency && (
              <button
                type="button"
                onClick={onOpenRechargeAgency}
                className="mt-2.5 inline-flex items-center gap-1 text-xs font-extrabold text-[#0C3B2E] underline underline-offset-4 cursor-pointer"
              >
                فتح وكالة الشحن المعتمدة
              </button>
            )}
          </div>

          {/* Exact Conversion Rule Note */}
          <p className="text-center text-[11px] font-semibold text-[#60726A] mt-3 tabular-nums">
            المعادلة المعتمدة: كل 1,000 كوينز = 1 نقطة VIP
          </p>

          {/* Pending Admin Approval Panel (Real Firestore Orders) */}
          {isAdmin && pendingOrders.length > 0 && (
            <div className="mt-6 rounded-2xl bg-white border border-[#D4DEC9] p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B3B2E]">
                <ShieldCheck className="w-4 h-4 text-[#C99B1D]" />
                <span>طلبات الشحن بانتظار موافقة الإدارة ({pendingOrders.length})</span>
              </div>
              {pendingOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-xl bg-[#F5F7F2] border border-[#E0E6DA] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0B3B2E] truncate">{ord.userName}</span>
                    <span className="font-extrabold text-[#C99B1D] tabular-nums">{ord.priceLabel}</span>
                  </div>
                  <p className="text-[#4F635B] tabular-nums">
                    {ord.coins.toLocaleString('en-US')} كوينز · {ord.vipPoints.toLocaleString('en-US')} نقطة VIP
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => handleApproveOrder(ord)}
                      className="h-9 rounded-full bg-[#0C3B2E] text-white font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>تأكيد الشحن</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => handleRejectOrder(ord)}
                      className="h-9 rounded-full bg-rose-600 text-white font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>رفض</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* User's own pending orders summary */}
          {!isAdmin && pendingOrders.length > 0 && (
            <div className="mt-5 rounded-2xl bg-white border border-[#DCE4D5] p-4 space-y-2">
              <p className="text-xs font-extrabold text-[#0B3B2E] flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#C99B1D]" />
                <span>طلباتك قيد المراجعة ({pendingOrders.length})</span>
              </p>
              {pendingOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex items-center justify-between text-xs text-[#4F635B] py-1 border-t border-[#EDF1E8] tabular-nums"
                >
                  <span>
                    {ord.coins.toLocaleString('en-US')} كوينز ({ord.vipPoints.toLocaleString('en-US')} VIP)
                  </span>
                  <span className="font-bold text-[#C99B1D]">{ord.priceLabel}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: EXCHANGE                                                   */}
      {/* ================================================================= */}
      {tab === 'exchange' && (
        <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-6 flex flex-col items-center">
          <div className="mb-4 animate-float-slow">
            <CyanDiamond3D className="w-24 h-24 sm:w-28 sm:h-28" />
          </div>
          <p className="text-sm sm:text-base text-white/85 font-medium mb-1">رصيدي الماسي</p>
          <p className="text-4xl sm:text-5xl font-extrabold text-[#A855F7] tabular-nums mb-6 drop-shadow-[0_0_20px_rgba(168,85,247,0.45)]">
            {displayDiamonds.toLocaleString('en-US')}
          </p>

          {walletError && (
            <div className="w-full rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-2.5 mb-4 text-xs text-rose-200 text-right">
              {walletError}
            </div>
          )}

          {/* Policy summary */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-6 text-right">
            <div className="rounded-2xl bg-white/[0.04] border border-cyan-400/20 px-3.5 py-3">
              <p className="text-[11px] font-bold text-cyan-300">استلام الهدايا</p>
              <p className="text-xs font-extrabold text-white mt-1 tabular-nums">
                1 كوينز = 1 ألماسة
              </p>
            </div>
            <div className="rounded-2xl bg-white/[0.04] border border-purple-400/25 px-3.5 py-3">
              <p className="text-[11px] font-bold text-purple-300">استبدال لكوينزات</p>
              <p className="text-xs font-extrabold text-white mt-1 tabular-nums">
                نصف القيمة (100 = 50)
              </p>
            </div>
            <div className="rounded-2xl bg-white/[0.04] border border-amber-400/25 px-3.5 py-3">
              <p className="text-[11px] font-bold text-amber-300">إرسال لوكيل الشحن</p>
              <p className="text-xs font-extrabold text-white mt-1 tabular-nums">
                نصف القيمة + {DIAMOND_TO_AGENCY_BONUS_COINS.toLocaleString('en-US')}
              </p>
            </div>
          </div>

          {/* Primary exchange actions */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <button
              type="button"
              onClick={() => openExchangeModal('to_coins')}
              className="w-full h-14 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#9333EA] to-[#7C3AED] hover:brightness-110 text-white text-sm sm:text-base font-bold shadow-[0_10px_28px_rgba(147,51,234,0.4)] transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
            >
              <ArrowLeftRight className="w-4 h-4 shrink-0" />
              <span>استبدال إلى كوينزات (نصف القيمة)</span>
            </button>

            <button
              type="button"
              onClick={() => openExchangeModal('to_agency')}
              className="w-full h-14 px-4 rounded-2xl bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#B45309] hover:brightness-110 text-white text-sm sm:text-base font-bold shadow-[0_10px_28px_rgba(217,119,6,0.35)] transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>إرسال لوكيل الشحن (+50,000)</span>
            </button>
          </div>

          <p className="text-xs text-white/55 text-center leading-relaxed mb-7 tabular-nums">
            مثال: 100,000 ألماسة تستبدل إلى 50,000 كوينز، أو تُرسل لوكيل الشحن بقيمة 100,000 كوينز (50,000 + 50,000 بونص).
          </p>

          {/* Diamond Exchange History */}
          {firebaseUser && (
            <div className="w-full space-y-5">
              <section className="rounded-2xl bg-[#111226] border border-white/[0.08] p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                    <ArrowLeftRight className="w-4 h-4 text-purple-300" />
                    <span>سجل استبدال الألماس</span>
                  </div>
                  <span className="text-[11px] font-bold text-white/45 tabular-nums">
                    {diamondExchanges.length}
                  </span>
                </div>

                {diamondExchanges.length === 0 ? (
                  <p className="text-xs text-white/45 text-center py-5">
                    لا توجد عمليات استبدال ألماس مسجلة بعد
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {diamondExchanges.map((ex) => {
                      const dt = ex.createdAt?.toDate?.();
                      const dateLabel = dt
                        ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
                            dt.getDate()
                          ).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(
                            dt.getMinutes()
                          ).padStart(2, '0')}`
                        : 'الآن';
                      const isAgency = ex.mode === 'to_agency';
                      return (
                        <div
                          key={ex.id}
                          className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-3.5 py-3 text-right space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-white">
                                {isAgency ? 'إرسال إلى وكيل الشحن' : 'استبدال إلى كوينزات'}
                                {isAdmin && ex.userName ? ` · ${ex.userName}` : ''}
                              </p>
                              <p className="text-[11px] text-white/50 tabular-nums mt-0.5">
                                {dateLabel}
                                {ex.agencyName ? ` · ${ex.agencyName}` : ''}
                                {ex.agencyAccountId ? ` (ID: ${ex.agencyAccountId})` : ''}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                                ex.status === 'completed'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : ex.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {ex.status === 'completed'
                                ? 'مكتمل'
                                : ex.status === 'rejected'
                                ? 'مرفوض'
                                : 'قيد المراجعة'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                            <span className="text-purple-200">
                              -{ex.diamondsSpent.toLocaleString('en-US')} ألماسة
                            </span>
                            <span className="font-extrabold text-amber-300">
                              {isAgency
                                ? `${ex.halfCoins.toLocaleString('en-US')} + ${ex.bonusCoins.toLocaleString('en-US')} = ${ex.totalCoinsCredited.toLocaleString('en-US')} كوينز`
                                : `+${ex.totalCoinsCredited.toLocaleString('en-US')} كوينز`}
                            </span>
                          </div>

                          {isAdmin && isAgency && ex.status === 'pending' && (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              <button
                                type="button"
                                disabled={busyId === ex.id}
                                onClick={() => handleUpdateExchangeStatus(ex, 'completed')}
                                className="h-9 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>اعتماد للوكيل</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === ex.id}
                                onClick={() => handleUpdateExchangeStatus(ex, 'rejected')}
                                className="h-9 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>رفض</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Recent 1:1 Received Gift Diamond Credits */}
              <section className="rounded-2xl bg-[#111226] border border-white/[0.08] p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                    <Gift className="w-4 h-4 text-cyan-300" />
                    <span>آخر الهدايا المستلمة (1 كوينز = 1 ألماسة)</span>
                  </div>
                  <span className="text-[11px] font-bold text-white/45 tabular-nums">
                    {receivedCredits.length}
                  </span>
                </div>

                {receivedCredits.length === 0 ? (
                  <p className="text-xs text-white/45 text-center py-5">
                    كل كوينز تصلك من الهدايا ستظهر هنا فوراً كألماس
                  </p>
                ) : (
                  <div className="space-y-2">
                    {receivedCredits.map((credit) => {
                      const dt = credit.createdAt?.toDate?.();
                      const dateLabel = dt
                        ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
                            dt.getDate()
                          ).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(
                            dt.getMinutes()
                          ).padStart(2, '0')}`
                        : 'الآن';
                      return (
                        <div
                          key={credit.id}
                          className="rounded-xl bg-white/[0.04] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 text-right">
                            <p className="text-xs sm:text-sm font-bold text-white truncate">
                              {credit.giftName} ×{credit.quantity}
                              {credit.sourceType === 'lucky_gift' ? ' (حظ)' : ''}
                            </p>
                            <p className="text-[11px] text-white/50 truncate tabular-nums">
                              {credit.senderName ? `من ${credit.senderName} · ` : ''}
                              {dateLabel}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs sm:text-sm font-extrabold text-cyan-300 tabular-nums">
                            +{credit.diamondsAwarded.toLocaleString('en-US')} ألماسة
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: INVOICES (Live Firestore + local fallback)                 */}
      {/* ================================================================= */}
      {tab === 'invoice' && (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 space-y-3">
          {firebaseUser && firestoreInvoices.length > 0 ? (
            firestoreInvoices.map((inv) => {
              const dt = inv.createdAt?.toDate?.();
              const dateLabel = dt
                ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
                    dt.getDate()
                  ).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(
                    dt.getMinutes()
                  ).padStart(2, '0')}`
                : 'الآن';
              return (
                <div
                  key={inv.id}
                  className="rounded-2xl bg-[#131325] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0 text-[#FFD700]">
                      {inv.type === 'exchange' ? (
                        <ArrowLeftRight className="w-5 h-5 text-purple-300" />
                      ) : inv.type === 'recharge' || inv.type === 'recharge_request' ? (
                        <Coins className="w-5 h-5 text-amber-300" />
                      ) : (
                        <Receipt className="w-5 h-5 text-emerald-300" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-bold text-white truncate">{inv.title}</p>
                      <p className="text-xs text-white/50 tabular-nums mt-0.5">
                        {dateLabel} ·{' '}
                        {inv.status === 'completed'
                          ? 'مكتمل'
                          : inv.status === 'rejected'
                          ? 'مرفوض'
                          : 'قيد المراجعة'}
                      </p>
                    </div>
                  </div>
                  <div className="text-left shrink-0 tabular-nums">
                    <p className="text-sm sm:text-base font-extrabold text-amber-300">{inv.amountLabel}</p>
                    {inv.priceUsd && <p className="text-xs text-white/55">{inv.priceUsd}</p>}
                  </div>
                </div>
              );
            })
          ) : invoices.length === 0 ? (
            <div className="py-16 text-center text-white/50">لا توجد معاملات مسجلة بعد</div>
          ) : (
            invoices.map((inv) => (
              <div
                key={inv.id}
                className="rounded-2xl bg-[#131325] border border-white/[0.07] px-5 py-4 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0 text-[#FFD700]">
                    {inv.type === 'exchange' ? (
                      <ArrowLeftRight className="w-5 h-5 text-purple-300" />
                    ) : inv.type === 'recharge' ? (
                      <Coins className="w-5 h-5 text-amber-300" />
                    ) : (
                      <Receipt className="w-5 h-5 text-emerald-300" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm sm:text-base font-bold text-white truncate">{inv.title}</p>
                    <p className="text-xs text-white/50 tabular-nums mt-0.5">{inv.date}</p>
                  </div>
                </div>
                <div className="text-left shrink-0 tabular-nums">
                  <p className="text-sm sm:text-base font-extrabold text-amber-300">{inv.amountLabel}</p>
                  {inv.priceUsd && <p className="text-xs text-white/55">{inv.priceUsd}</p>}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Package Order Confirmation Modal */}
      {selectedPkgModal && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedPkgModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#F8FAF5] text-[#0E2F26] border border-[#D4DEC9] p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <TempleGoldCoinSVG className="w-14 h-14 mx-auto mb-3" />
            <h2 className="text-lg font-extrabold text-[#0B3B2E]">تأكيد طلب باقة الشحن</h2>
            <p className="text-2xl font-extrabold text-[#C99B1D] tabular-nums mt-2">
              {selectedPkgModal.coins.toLocaleString('en-US')} كوينز
            </p>
            <p className="text-sm font-bold text-[#4C655B] tabular-nums mt-1">
              +{Math.floor(selectedPkgModal.coins / 1000).toLocaleString('en-US')} نقطة VIP · {selectedPkgModal.price}
            </p>
            {(() => {
              const coinWin = monthEndBonusConfig ? computeMonthEndBonusWindow(monthEndBonusConfig) : null;
              const vipWin = vipMonthEndBonusConfig ? computeMonthEndBonusWindow(vipMonthEndBonusConfig) : null;
              const baseVip = Math.floor(selectedPkgModal.coins / 1000);
              const bCoins = coinWin?.isActiveNow ? Math.floor(selectedPkgModal.coins * (coinWin.bonusPercent / 100)) : 0;
              const bVip = vipWin?.isActiveNow ? Math.floor(baseVip * (vipWin.bonusPercent / 100)) : 0;
              if (bCoins <= 0 && bVip <= 0) return null;
              return (
                <div className="mt-2.5 rounded-xl bg-[#F3E8FF] border border-[#DDD6FE] px-3 py-2 text-[11px] font-extrabold space-y-1 tabular-nums">
                  {bCoins > 0 && (
                    <p className="text-[#EA580C]">
                      مكافأة الكوينز ({coinWin?.bonusPercent}%): +{bCoins.toLocaleString('en-US')} كوينز إضافية
                    </p>
                  )}
                  {bVip > 0 && (
                    <p className="text-[#6D28D9]">
                      مكافأة VIP ({vipWin?.bonusPercent}%): +{bVip.toLocaleString('en-US')} نقطة VIP إضافية
                    </p>
                  )}
                </div>
              );
            })()}
            <div className="rounded-xl bg-[#E5EEE8] border border-[#CADBD0] p-3 text-xs text-[#1F4236] leading-relaxed mt-4 mb-5">
              سيتم تسجيل الطلب كـ «قيد المراجعة» في قاعدة بيانات <strong>{FIREBASE_PROJECT_ID}</strong> ليتم تنفيذه عبر وكالة الشحن المعتمدة دون إضافة رصيد وهمي.
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedPkgModal(null)}
                className="h-11 rounded-full bg-[#E4E9DF] text-[#354B42] text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyId === selectedPkgModal.id}
                onClick={() => handleConfirmOrder(selectedPkgModal)}
                className="h-11 rounded-full bg-[#D2A733] hover:bg-[#C39724] text-white text-sm font-extrabold cursor-pointer disabled:opacity-50"
              >
                {firebaseUser
                  ? busyId === selectedPkgModal.id
                    ? 'جارٍ الإرسال...'
                    : 'إرسال الطلب'
                  : 'دخول وإرسال'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exchange Modal */}
      {showExchangeModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !exchangeBusy && setShowExchangeModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#15122A] border border-purple-400/35 p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-extrabold text-white mb-1.5">
              {exchangeMode === 'to_agency'
                ? 'إرسال الألماس إلى وكيل الشحن'
                : 'استبدال الألماس إلى كوينزات'}
            </h2>
            <p className="text-xs sm:text-sm text-white/65 mb-4 tabular-nums">
              المتاح في رصيدك: {displayDiamonds.toLocaleString('en-US')} ألماسة
            </p>

            {/* Mode Toggle */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-black/35 border border-white/10 mb-4">
              <button
                type="button"
                onClick={() => setExchangeMode('to_coins')}
                className={`h-10 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  exchangeMode === 'to_coins'
                    ? 'bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white shadow'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                إلى كوينزات (50%)
              </button>
              <button
                type="button"
                onClick={() => setExchangeMode('to_agency')}
                className={`h-10 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  exchangeMode === 'to_agency'
                    ? 'bg-gradient-to-r from-[#B45309] to-[#D97706] text-white shadow'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                لوكيل الشحن (+50,000)
              </button>
            </div>

            <label className="block text-xs font-semibold text-white/75 mb-2">عدد الألماس</label>
            <input
              type="number"
              min={2}
              max={Math.max(2, displayDiamonds)}
              value={exchangeAmount}
              onChange={(e) => setExchangeAmount(Number(e.target.value))}
              className="w-full h-12 rounded-xl bg-black/40 border border-white/20 px-4 text-white text-lg font-bold tabular-nums focus:outline-none focus:border-purple-400 mb-2.5"
            />

            {/* Quick Presets */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mb-4">
              {[50, 100, 1000, 10000, 100000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={displayDiamonds < preset}
                  onClick={() => setExchangeAmount(preset)}
                  className="h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-30 text-[11px] font-bold text-white tabular-nums cursor-pointer"
                >
                  {preset >= 1000 ? `${preset / 1000}K` : preset}
                </button>
              ))}
              <button
                type="button"
                disabled={displayDiamonds < 2}
                onClick={() => setExchangeAmount(displayDiamonds)}
                className="h-8 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 disabled:opacity-30 text-[11px] font-bold text-purple-200 cursor-pointer"
              >
                الكل
              </button>
            </div>

            {/* Optional Agency Details */}
            {exchangeMode === 'to_agency' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4">
                <div>
                  <label className="block text-[11px] font-semibold text-white/65 mb-1">
                    اسم وكيل الشحن (اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={agencyName}
                    onChange={(e) => setAgencyName(e.target.value)}
                    placeholder="مثال: الوكالة المعتمدة"
                    className="w-full h-10 rounded-xl bg-black/40 border border-white/15 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-white/65 mb-1">
                    معرّف الوكيل ID (اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={agencyAccountId}
                    onChange={(e) => setAgencyAccountId(e.target.value)}
                    placeholder="أرقام فقط"
                    className="w-full h-10 rounded-xl bg-black/40 border border-white/15 px-3 text-xs text-white tabular-nums focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            )}

            {/* Live Quote Breakdown */}
            <div className="rounded-2xl bg-black/35 border border-white/10 p-3.5 mb-5 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between text-white/75">
                <span>الألماس المستخدم</span>
                <span className="font-bold text-purple-300">
                  {exchangeQuote.diamondsSpent.toLocaleString('en-US')} ألماسة
                </span>
              </div>
              <div className="flex items-center justify-between text-white/75">
                <span>نصف القيمة (50%)</span>
                <span className="font-bold text-white">
                  {exchangeQuote.halfCoins.toLocaleString('en-US')} كوينز
                </span>
              </div>
              {exchangeMode === 'to_agency' && (
                <div className="flex items-center justify-between text-amber-200/90">
                  <span>بونص وكيل الشحن</span>
                  <span className="font-bold text-amber-300">
                    +{exchangeQuote.bonusCoins.toLocaleString('en-US')} كوينز
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-sm">
                <span className="font-bold text-white">
                  {exchangeMode === 'to_agency' ? 'إجمالي المرسل للوكيل' : 'ستحصل فوراً على'}
                </span>
                <span className="font-extrabold text-amber-300">
                  {exchangeQuote.totalCoinsCredited.toLocaleString('en-US')} كوينز
                </span>
              </div>
              {exchangeQuote.leftoverDiamond > 0 && (
                <p className="text-[11px] text-cyan-300 pt-1">
                  سيبقى {exchangeQuote.leftoverDiamond} ألماسة في رصيدك للحفاظ على دقة نصف القيمة.
                </p>
              )}
              {exchangeMode === 'to_agency' && (
                <p className="text-[11px] text-amber-200/80 pt-1 leading-relaxed">
                  يُسجّل الطلب كـ «قيد المراجعة» لإرساله إلى وكيل الشحن بالقيمة أعلاه (دون إضافته لمحفظتك الشخصية).
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={exchangeBusy}
                onClick={() => setShowExchangeModal(false)}
                className="h-11 rounded-full bg-white/10 hover:bg-white/15 text-white text-sm font-bold cursor-pointer disabled:opacity-40"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmExchange}
                disabled={exchangeBusy || displayDiamonds < 2 || exchangeQuote.diamondsSpent < 2}
                className={`h-11 rounded-full hover:brightness-110 disabled:opacity-40 text-white text-sm font-bold cursor-pointer ${
                  exchangeMode === 'to_agency'
                    ? 'bg-gradient-to-r from-[#B45309] to-[#D97706]'
                    : 'bg-gradient-to-r from-[#7C3AED] to-[#9333EA]'
                }`}
              >
                {exchangeBusy
                  ? 'جارٍ التنفيذ...'
                  : exchangeMode === 'to_agency'
                  ? 'إرسال للوكيل'
                  : 'تأكيد التبادل'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
