import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { registerLiveKitRoutesAndProxy } from './src/server/livekitServer.ts';
import type {
  AgencyProfitLogEntry,
  AgencyPurchaseRequest,
  AgencyWithdrawalRequest,
  RechargeAgencyAccount,
  RechargeAgencyLedgerEntry,
  RechargeAgencyLevel,
  RechargeAgencyPackage,
  RechargeAgencySettings,
} from './src/types/rechargeAgency.ts';
import {
  BONUS_BOOST_PERCENT,
  SUPPORTED_TIMEZONES,
  computePackageBreakdown,
  computeTargetWindowStatus,
  createDefaultPackages,
  roundUsd,
} from './src/utils/rechargeAgencyMath.ts';
import {
  DEFAULT_LUCKY_MULTIPLIERS,
  DEFAULT_LUCKY_POLICY,
  LUCKY_GIFTS_CATALOG,
  LUCKY_GIFT_BY_ID,
  LUCKY_MAX_APP_PROFIT,
  LUCKY_MAX_RTP,
  LUCKY_MAX_WIN_RATE,
  LUCKY_MIN_APP_PROFIT,
  LUCKY_MIN_RTP,
  LUCKY_MIN_WIN_RATE,
  createDefaultLuckyPrices,
  type LuckyDrawRecord,
  type LuckyGiftConfig,
  type LuckyGiftId,
  type LuckyPolicyConfig,
  type LuckyPoolStats,
  type LuckyRecipientSnapshot,
  type LuckySystemMode,
} from './src/types/luckyGifts.ts';

dotenv.config();

interface AdminCredentialRecord {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface RechargeAgencyStore {
  version: number;
  settings: RechargeAgencySettings;
  packages: RechargeAgencyPackage[];
  agencies: RechargeAgencyAccount[];
  ledger: RechargeAgencyLedgerEntry[];
  profitLogs: AgencyProfitLogEntry[];
  withdrawals: AgencyWithdrawalRequest[];
  purchaseRequests: AgencyPurchaseRequest[];
  processedRequestIds: string[];
  adminCredential: AdminCredentialRecord | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'recharge-agency-store.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const VALID_LEVELS = new Set<number>([1, 2, 3, 4, 5, 6, 7]);
const VALID_TIMEZONES = new Set<string>(SUPPORTED_TIMEZONES.map((t) => t.id));

const adminSessions = new Map<string, number>();

function createInitialStore(): RechargeAgencyStore {
  return {
    version: 1,
    settings: {
      timeZone: 'Asia/Riyadh',
      coinsPerUsd: 50_000,
      targetProfitPercent: 100,
      packageImmediateTargetPercent: 50,
    },
    packages: createDefaultPackages(),
    agencies: [],
    ledger: [],
    profitLogs: [],
    withdrawals: [],
    purchaseRequests: [],
    processedRequestIds: [],
    adminCredential: null,
  };
}

function loadStore(): RechargeAgencyStore {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      const fresh = createInitialStore();
      saveStore(fresh);
      return fresh;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<RechargeAgencyStore>;
    const defaults = createInitialStore();
    return {
      version: 1,
      settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
      packages: Array.isArray(parsed.packages) && parsed.packages.length === 7 ? parsed.packages : defaults.packages,
      agencies: Array.isArray(parsed.agencies) ? parsed.agencies : [],
      ledger: Array.isArray(parsed.ledger) ? parsed.ledger : [],
      profitLogs: Array.isArray(parsed.profitLogs) ? parsed.profitLogs : [],
      withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
      purchaseRequests: Array.isArray(parsed.purchaseRequests) ? parsed.purchaseRequests : [],
      processedRequestIds: Array.isArray(parsed.processedRequestIds) ? parsed.processedRequestIds : [],
      adminCredential: parsed.adminCredential ?? null,
    };
  } catch {
    return createInitialStore();
  }
}

function saveStore(data: RechargeAgencyStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

let store: RechargeAgencyStore = loadStore();

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parsePositiveInt(value: unknown): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || !Number.isInteger(num)) return null;
  if (num > 10_000_000_000) return null;
  return num;
}

function parsePositiveUsd(value: unknown): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > 10_000_000) return null;
  return roundUsd(num);
}

function parseLevel(value: unknown): RechargeAgencyLevel | null {
  const num = Number(value);
  if (!Number.isInteger(num) || !VALID_LEVELS.has(num)) return null;
  return num as RechargeAgencyLevel;
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function isRequestProcessed(requestId: string): boolean {
  return store.processedRequestIds.includes(requestId);
}

function markRequestProcessed(requestId: string): void {
  store.processedRequestIds.push(requestId);
  if (store.processedRequestIds.length > 5000) {
    store.processedRequestIds = store.processedRequestIds.slice(-4000);
  }
}

function hashPassword(password: string, saltHex: string): string {
  const derived = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
  return derived.toString('hex');
}

function safeCompareString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function getAdminAuthMode(): { configured: boolean; source: 'env' | 'claimed' | 'unclaimed' } {
  if (getEnvAdminPasscode().length > 0) {
    return { configured: true, source: 'env' };
  }
  if (store.adminCredential) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'unclaimed' };
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function isAdminTokenValid(token: string): boolean {
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isAdminTokenValid(token)) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب الإدارة أولاً.' });
    return;
  }
  next();
}

function getServerWindow() {
  return computeTargetWindowStatus(new Date(), store.settings.timeZone);
}

function buildPublicStateForUser(userId: string) {
  const agency = userId
    ? store.agencies.find((a) => a.userId === userId) ?? null
    : null;
  const agencyId = agency?.id ?? '';

  return {
    windowStatus: getServerWindow(),
    settings: store.settings,
    packages: store.packages,
    agency,
    ledger: agencyId ? store.ledger.filter((l) => l.agencyId === agencyId).slice(0, 300) : [],
    profitLogs: agencyId ? store.profitLogs.filter((p) => p.agencyId === agencyId).slice(0, 300) : [],
    withdrawals: agencyId ? store.withdrawals.filter((w) => w.agencyId === agencyId).slice(0, 200) : [],
    pendingPurchaseRequests: userId
      ? store.purchaseRequests.filter((r) => r.userId === userId).slice(0, 50)
      : [],
  };
}

function appendLedger(entry: RechargeAgencyLedgerEntry): void {
  store.ledger.unshift(entry);
}

function appendProfit(entry: AgencyProfitLogEntry): void {
  store.profitLogs.unshift(entry);
}

/** Applies confirmed package purchase atomically into unified wallet + 50% immediate target rule */
function applyConfirmedPackagePurchase(params: {
  agency: RechargeAgencyAccount;
  pkg: RechargeAgencyPackage;
  requestId: string;
  note: string;
  actorName: string;
  actorId: string;
}): void {
  const { agency, pkg, requestId, note, actorName, actorId } = params;
  const nowIso = new Date().toISOString();

  // Merge base + boosted bonus (+5% ONLY on bonus) directly into ONE unified coin wallet
  agency.coinBalance += pkg.totalCoins;
  agency.level = pkg.level;
  agency.totalPackagesPurchased += 1;
  agency.updatedAt = nowIso;

  appendLedger({
    id: newId('led'),
    requestId,
    agencyId: agency.id,
    agencyName: agency.agencyName,
    type: 'package_purchase',
    status: 'completed',
    senderName: actorName,
    senderId: actorId,
    recipientName: agency.agencyName,
    recipientId: agency.userId,
    coinsAmount: pkg.totalCoins,
    usdAmount: pkg.priceUsd,
    packageLevel: pkg.level,
    baseCoins: pkg.baseCoins,
    bonusCoins: pkg.bonusCoinsAfterBoost,
    note,
    timestamp: nowIso,
  });

  // Section 8 rule: immediate 50% target percentage recorded in independent USD Agency Profits
  const immediatePct = store.settings.packageImmediateTargetPercent;
  if (immediatePct > 0) {
    const immediateUsd = roundUsd((pkg.priceUsd * immediatePct) / 100);
    agency.totalProfitsUsd = roundUsd(agency.totalProfitsUsd + immediateUsd);
    agency.availableProfitsUsd = roundUsd(agency.availableProfitsUsd + immediateUsd);

    appendProfit({
      id: newId('prf'),
      requestId: `${requestId}-t50`,
      agencyId: agency.id,
      source: 'package_immediate_50',
      sourceLabel: `نسبة التارجت الفورية (${immediatePct}%) لباقة Level ${pkg.level}`,
      coinsReference: pkg.totalCoins,
      usdAmount: immediateUsd,
      percentageApplied: immediatePct,
      senderName: actorName,
      senderId: actorId,
      timestamp: nowIso,
    });

    appendLedger({
      id: newId('led'),
      requestId: `${requestId}-p50`,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: 'profit_credit',
      status: 'completed',
      senderName: actorName,
      senderId: actorId,
      recipientName: agency.agencyName,
      recipientId: agency.userId,
      coinsAmount: 0,
      usdAmount: immediateUsd,
      packageLevel: pkg.level,
      note: `تسجيل أرباح التارجت الفوري (${immediatePct}%) بعد تأكيد باقة Level ${pkg.level}`,
      timestamp: nowIso,
    });
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // Allow standalone Capacitor Android/iOS APK, GitHub Pages, and AI Studio preview origins to call /api/* securely
  const allowedNativeOrigins = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    'https://ahmeddjedili07-netizen.github.io',
    'https://ais-dev-jvslfo4nnz7lwpxyixxlnh-802766250607.europe-west1.run.app',
    'https://ais-pre-jvslfo4nnz7lwpxyixxlnh-802766250607.europe-west1.run.app',
  ]);
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (origin && allowedNativeOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // =========================================================================
  // PUBLIC AGENCY ENDPOINTS
  // =========================================================================

  app.get('/api/agency/status', (req: Request, res: Response) => {
    const userId = sanitizeText(req.query.userId, 64);
    res.json(buildPublicStateForUser(userId));
  });

  app.post('/api/agency/request-activation', (req: Request, res: Response) => {
    const requestId = sanitizeText(req.body?.requestId, 120);
    const userId = sanitizeText(req.body?.userId, 64);
    const ownerName = sanitizeText(req.body?.ownerName, 80);
    const agencyName = sanitizeText(req.body?.agencyName, 80);
    const level = parseLevel(req.body?.level);

    if (!requestId || !userId || !ownerName || !agencyName || !level) {
      res.status(400).json({ error: 'بيانات طلب الباقة غير مكتملة أو غير صالحة.' });
      return;
    }

    if (isRequestProcessed(requestId)) {
      res.json({ duplicate: true, message: 'تم استلام هذا الطلب مسبقاً دون تكرار.', state: buildPublicStateForUser(userId) });
      return;
    }

    const windowStatus = getServerWindow();
    void windowStatus;

    const pkg = store.packages.find((p) => p.level === level);
    if (!pkg) {
      res.status(404).json({ error: 'الباقة المطلوبة غير موجودة.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const requestEntry: AgencyPurchaseRequest = {
      id: newId('req'),
      requestId,
      userId,
      ownerName,
      agencyName,
      level,
      priceUsd: pkg.priceUsd,
      expectedBaseCoins: pkg.baseCoins,
      expectedBonusCoins: pkg.bonusCoinsAfterBoost,
      expectedTotalCoins: pkg.totalCoins,
      status: 'pending',
      requestedAt: nowIso,
    };

    // Never grant coins before Admin confirmation!
    store.purchaseRequests.unshift(requestEntry);
    markRequestProcessed(requestId);
    saveStore(store);

    res.status(201).json({
      ok: true,
      message: `تم إرسال طلب شراء باقة Level ${level} بنجاح — لن يُمنح الرصيد إلا بعد تأكيد الإدارة.`,
      request: requestEntry,
      state: buildPublicStateForUser(userId),
    });
  });

  // Core Task 1: Selling coins / recharging users
  app.post('/api/agency/sell-coins', (req: Request, res: Response) => {
    const requestId = sanitizeText(req.body?.requestId, 120);
    const userId = sanitizeText(req.body?.userId, 64);
    const recipientId = sanitizeText(req.body?.recipientId, 64);
    const recipientName = sanitizeText(req.body?.recipientName, 80) || `مستخدم ${recipientId}`;
    const coinsAmount = parsePositiveInt(req.body?.coinsAmount);
    const note = sanitizeText(req.body?.note, 200);

    if (!requestId || !userId || !recipientId || !coinsAmount) {
      res.status(400).json({ error: 'يرجى إدخال معرّف المستلم وعدد كوينز صحيح وموجب.' });
      return;
    }

    if (isRequestProcessed(requestId)) {
      res.json({ duplicate: true, message: 'تم تنفيذ هذه العملية مسبقاً دون تكرار.', state: buildPublicStateForUser(userId) });
      return;
    }

    const windowStatus = getServerWindow();
    if (!windowStatus.isOpen) {
      res.status(403).json({
        error: `عمليات بيع الكوينزات متاحة فقط يومي الاثنين والخميس (00:00 – 00:00 بتوقيت ${windowStatus.timeZone}). ${windowStatus.nextChangeLabelAr}.`,
        windowStatus,
      });
      return;
    }

    const agency = store.agencies.find((a) => a.userId === userId);
    if (!agency) {
      res.status(404).json({ error: 'لا توجد وكالة شحن مفعّلة مرتبطة بهذا الحساب.' });
      return;
    }
    if (agency.status !== 'active') {
      res.status(403).json({ error: 'تم إيقاف هذه الوكالة مؤقتاً من قِبل الإدارة.' });
      return;
    }
    if (agency.coinBalance < coinsAmount) {
      res.status(400).json({ error: 'رصيد المحفظة الموحدة غير كافٍ لإتمام عملية البيع.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const usdEquivalent = roundUsd(coinsAmount / store.settings.coinsPerUsd);

    agency.coinBalance -= coinsAmount;
    agency.totalCoinsSold += coinsAmount;
    agency.updatedAt = nowIso;

    appendLedger({
      id: newId('led'),
      requestId,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: 'sale',
      status: 'completed',
      senderName: agency.agencyName,
      senderId: agency.userId,
      recipientName,
      recipientId,
      coinsAmount,
      usdAmount: usdEquivalent,
      note: note || `بيع وشحن ${coinsAmount.toLocaleString('en-US')} كوينز للمستخدم ${recipientName}`,
      timestamp: nowIso,
    });

    markRequestProcessed(requestId);
    saveStore(store);

    res.json({
      ok: true,
      message: `تم شحن ${coinsAmount.toLocaleString('en-US')} كوينز بنجاح إلى ${recipientName}`,
      state: buildPublicStateForUser(userId),
    });
  });

  // Core Task 2: Purchasing / receiving Target (strictly Mon/Thu verified on server)
  app.post('/api/agency/receive-target', (req: Request, res: Response) => {
    const requestId = sanitizeText(req.body?.requestId, 120);
    const userId = sanitizeText(req.body?.userId, 64);
    const senderId = sanitizeText(req.body?.senderId, 64);
    const senderName = sanitizeText(req.body?.senderName, 80) || `مرسل ${senderId}`;
    const coinsAmount = parsePositiveInt(req.body?.coinsAmount);
    const note = sanitizeText(req.body?.note, 200);

    if (!requestId || !userId || !senderId || !coinsAmount) {
      res.status(400).json({ error: 'يرجى إدخال بيانات المرسل وعدد كوينز التارجت بشكل صحيح.' });
      return;
    }

    if (isRequestProcessed(requestId)) {
      res.json({ duplicate: true, message: 'تم تسجيل عملية التارجت هذه مسبقاً دون تكرار.', state: buildPublicStateForUser(userId) });
      return;
    }

    const windowStatus = getServerWindow();
    if (!windowStatus.isOpen) {
      res.status(403).json({
        error: `استقبال وشراء التارجت متاح فقط يومي الاثنين والخميس (00:00 – 00:00 بتوقيت ${windowStatus.timeZone}). ${windowStatus.nextChangeLabelAr}.`,
        windowStatus,
      });
      return;
    }

    const agency = store.agencies.find((a) => a.userId === userId);
    if (!agency) {
      res.status(404).json({ error: 'لا توجد وكالة شحن مفعّلة مرتبطة بهذا الحساب.' });
      return;
    }
    if (agency.status !== 'active') {
      res.status(403).json({ error: 'تم إيقاف هذه الوكالة مؤقتاً من قِبل الإدارة.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const baseUsdValue = roundUsd(coinsAmount / store.settings.coinsPerUsd);
    const profitPercent = store.settings.targetProfitPercent;
    const profitUsd = roundUsd((baseUsdValue * profitPercent) / 100);

    // Unified wallet receives coins + independent USD profit ledger logs dollar profit
    agency.coinBalance += coinsAmount;
    agency.totalTargetCoinsReceived += coinsAmount;
    agency.totalProfitsUsd = roundUsd(agency.totalProfitsUsd + profitUsd);
    agency.availableProfitsUsd = roundUsd(agency.availableProfitsUsd + profitUsd);
    agency.updatedAt = nowIso;

    appendLedger({
      id: newId('led'),
      requestId,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: 'target_receive',
      status: 'completed',
      senderName,
      senderId,
      recipientName: agency.agencyName,
      recipientId: agency.userId,
      coinsAmount,
      usdAmount: profitUsd,
      note: note || `استقبال تارجت بقيمة ${coinsAmount.toLocaleString('en-US')} كوينز من ${senderName}`,
      timestamp: nowIso,
    });

    appendProfit({
      id: newId('prf'),
      requestId: `${requestId}-prf`,
      agencyId: agency.id,
      source: 'target_receive',
      sourceLabel: `استقبال تارجت من ${senderName}`,
      coinsReference: coinsAmount,
      usdAmount: profitUsd,
      percentageApplied: profitPercent,
      senderName,
      senderId,
      timestamp: nowIso,
    });

    markRequestProcessed(requestId);
    saveStore(store);

    res.json({
      ok: true,
      message: `تم تسجيل استقبال تارجت (${coinsAmount.toLocaleString('en-US')} كوينز) وأُضيف $${profitUsd.toFixed(2)} إلى أرباح الوكالة.`,
      state: buildPublicStateForUser(userId),
    });
  });

  // Withdrawal request (strictly Mon/Thu verified on server)
  app.post('/api/agency/request-withdrawal', (req: Request, res: Response) => {
    const requestId = sanitizeText(req.body?.requestId, 120);
    const userId = sanitizeText(req.body?.userId, 64);
    const amountUsd = parsePositiveUsd(req.body?.amountUsd);
    const method = sanitizeText(req.body?.method, 60);
    const destination = sanitizeText(req.body?.destination, 120);

    if (!requestId || !userId || !amountUsd || !method || !destination) {
      res.status(400).json({ error: 'يرجى تعبئة مبلغ السحب وطريقة الاستلام وبيانات الحساب.' });
      return;
    }

    if (isRequestProcessed(requestId)) {
      res.json({ duplicate: true, message: 'تم إرسال طلب السحب هذا مسبقاً دون تكرار.', state: buildPublicStateForUser(userId) });
      return;
    }

    const windowStatus = getServerWindow();
    if (!windowStatus.isOpen) {
      res.status(403).json({
        error: `طلبات السحب متاحة فقط يومي الاثنين والخميس (00:00 – 00:00 بتوقيت ${windowStatus.timeZone}). ${windowStatus.nextChangeLabelAr}.`,
        windowStatus,
      });
      return;
    }

    const agency = store.agencies.find((a) => a.userId === userId);
    if (!agency) {
      res.status(404).json({ error: 'لا توجد وكالة شحن مفعّلة مرتبطة بهذا الحساب.' });
      return;
    }
    if (agency.status !== 'active') {
      res.status(403).json({ error: 'تم إيقاف هذه الوكالة مؤقتاً من قِبل الإدارة.' });
      return;
    }
    if (agency.availableProfitsUsd < amountUsd) {
      res.status(400).json({ error: 'المبلغ المطلوب يتجاوز الأرباح المتاحة للسحب.' });
      return;
    }

    const nowIso = new Date().toISOString();
    agency.availableProfitsUsd = roundUsd(agency.availableProfitsUsd - amountUsd);
    agency.pendingWithdrawalsUsd = roundUsd(agency.pendingWithdrawalsUsd + amountUsd);
    agency.updatedAt = nowIso;

    const withdrawal: AgencyWithdrawalRequest = {
      id: newId('wdr'),
      requestId,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      amountUsd,
      method,
      destination,
      status: 'pending',
      requestedAt: nowIso,
    };

    store.withdrawals.unshift(withdrawal);
    appendLedger({
      id: newId('led'),
      requestId,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: 'withdrawal_request',
      status: 'pending',
      senderName: agency.agencyName,
      senderId: agency.userId,
      recipientName: method,
      recipientId: destination,
      coinsAmount: 0,
      usdAmount: amountUsd,
      note: `طلب سحب أرباح بقيمة $${amountUsd.toFixed(2)} عبر ${method}`,
      timestamp: nowIso,
    });

    markRequestProcessed(requestId);
    saveStore(store);

    res.status(201).json({
      ok: true,
      message: `تم إرسال طلب سحب $${amountUsd.toFixed(2)} وهو الآن بانتظار موافقة الإدارة.`,
      state: buildPublicStateForUser(userId),
    });
  });

  // Sync in-app gift/shop/VIP coin spend directly from the unified agency wallet
  app.post('/api/agency/sync-spend', (req: Request, res: Response) => {
    const requestId = sanitizeText(req.body?.requestId, 120);
    const userId = sanitizeText(req.body?.userId, 64);
    const coinsAmount = parsePositiveInt(req.body?.coinsAmount);
    const reason = sanitizeText(req.body?.reason, 120) || 'إنفاق داخل التطبيق';

    if (!requestId || !userId || !coinsAmount) {
      res.status(400).json({ error: 'بيانات الخصم غير صالحة.' });
      return;
    }

    if (isRequestProcessed(requestId)) {
      res.json({ ok: true, duplicate: true, state: buildPublicStateForUser(userId) });
      return;
    }

    const agency = store.agencies.find((a) => a.userId === userId);
    if (!agency) {
      res.json({ ok: true, agencyLinked: false });
      return;
    }
    if (agency.coinBalance < coinsAmount) {
      res.status(400).json({ error: 'رصيد محفظة الوكالة الموحدة غير كافٍ.' });
      return;
    }

    const nowIso = new Date().toISOString();
    agency.coinBalance -= coinsAmount;
    agency.updatedAt = nowIso;

    appendLedger({
      id: newId('led'),
      requestId,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: 'wallet_spend',
      status: 'completed',
      senderName: agency.agencyName,
      senderId: agency.userId,
      recipientName: 'التطبيق',
      recipientId: 'APP',
      coinsAmount,
      usdAmount: roundUsd(coinsAmount / store.settings.coinsPerUsd),
      note: reason,
      timestamp: nowIso,
    });

    markRequestProcessed(requestId);
    saveStore(store);

    res.json({ ok: true, agencyLinked: true, state: buildPublicStateForUser(userId) });
  });

  // =========================================================================
  // ADMIN AUTHENTICATION (First-run claim OR ADMIN_PASSCODE env override)
  // =========================================================================

  app.get('/api/agency/admin/status', (req: Request, res: Response) => {
    const mode = getAdminAuthMode();
    const token = extractBearerToken(req);
    res.json({
      configured: mode.configured,
      source: mode.source,
      authenticated: isAdminTokenValid(token),
    });
  });

  app.post('/api/agency/admin/claim', (req: Request, res: Response) => {
    const mode = getAdminAuthMode();
    if (mode.configured) {
      res.status(409).json({ error: 'تم إعداد كلمة مرور الإدارة مسبقاً.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون بين 6 و 128 حرفاً.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);
    store.adminCredential = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    saveStore(store);

    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + SESSION_TTL_MS);
    res.json({ ok: true, token });
  });

  app.post('/api/agency/admin/login', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password) {
      res.status(400).json({ error: 'يرجى إدخال كلمة مرور الإدارة.' });
      return;
    }
    const envCode = getEnvAdminPasscode();
    let valid = false;
    if (envCode.length > 0) {
      valid = safeCompareString(password, envCode);
    } else if (store.adminCredential) {
      const candidate = hashPassword(password, store.adminCredential.salt);
      valid = safeCompareString(candidate, store.adminCredential.hash);
    } else {
      res.status(400).json({ error: 'لم يتم إعداد كلمة مرور الإدارة بعد.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'كلمة مرور الإدارة غير صحيحة.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + SESSION_TTL_MS);
    res.json({ ok: true, token });
  });

  app.post('/api/agency/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  // =========================================================================
  // PROTECTED ADMIN MANAGEMENT ENDPOINTS
  // =========================================================================

  function buildAdminOverview() {
    return {
      windowStatus: getServerWindow(),
      settings: store.settings,
      packages: store.packages,
      agencies: store.agencies,
      ledger: store.ledger.slice(0, 500),
      profitLogs: store.profitLogs.slice(0, 400),
      withdrawals: store.withdrawals.slice(0, 300),
      purchaseRequests: store.purchaseRequests.slice(0, 300),
    };
  }

  app.get('/api/agency/admin/overview', requireAdmin, (_req: Request, res: Response) => {
    res.json(buildAdminOverview());
  });

  app.post('/api/agency/admin/agencies', requireAdmin, (req: Request, res: Response) => {
    const requestId = sanitizeText(req.body?.requestId, 120) || newId('adm-create');
    const userId = sanitizeText(req.body?.userId, 64);
    const ownerName = sanitizeText(req.body?.ownerName, 80);
    const agencyName = sanitizeText(req.body?.agencyName, 80);
    const level = parseLevel(req.body?.level);
    const confirmInitialPackage = Boolean(req.body?.confirmInitialPackage);

    if (!userId || !ownerName || !agencyName || !level) {
      res.status(400).json({ error: 'يرجى إدخال معرّف المستخدم واسم المالك واسم الوكالة والمستوى (1–7).' });
      return;
    }

    if (store.agencies.some((a) => a.userId === userId)) {
      res.status(409).json({ error: 'توجد وكالة شحن مرتبطة بهذا المعرّف بالفعل.' });
      return;
    }

    const pkg = store.packages.find((p) => p.level === level);
    if (!pkg) {
      res.status(404).json({ error: 'الباقة المحددة غير موجودة.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const agency: RechargeAgencyAccount = {
      id: newId('ag'),
      userId,
      ownerName,
      agencyName,
      level,
      status: 'active',
      coinBalance: 0,
      totalProfitsUsd: 0,
      availableProfitsUsd: 0,
      pendingWithdrawalsUsd: 0,
      withdrawnUsd: 0,
      totalPackagesPurchased: 0,
      totalCoinsSold: 0,
      totalTargetCoinsReceived: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.agencies.unshift(agency);

    if (confirmInitialPackage && !isRequestProcessed(requestId)) {
      applyConfirmedPackagePurchase({
        agency,
        pkg,
        requestId,
        note: `تأكيد باقة التأسيس Level ${pkg.level} (${pkg.baseCoins.toLocaleString('en-US')} أساسي + ${pkg.bonusCoinsAfterBoost.toLocaleString('en-US')} بونص بعد زيادة ${pkg.bonusBoostPercent}%)`,
        actorName: 'الإدارة',
        actorId: 'ADMIN',
      });
      markRequestProcessed(requestId);
    }

    saveStore(store);
    res.status(201).json({
      ok: true,
      message: confirmInitialPackage
        ? `تم إنشاء وكالة "${agencyName}" ومنح باقة Level ${level} بنجاح.`
        : `تم إنشاء وكالة "${agencyName}" برصيد مبدئي 0 لحين تأكيد الشراء.`,
      overview: buildAdminOverview(),
    });
  });

  app.patch('/api/agency/admin/agencies/:id', requireAdmin, (req: Request, res: Response) => {
    const agency = store.agencies.find((a) => a.id === req.params.id);
    if (!agency) {
      res.status(404).json({ error: 'الوكالة غير موجودة.' });
      return;
    }

    if (req.body?.level !== undefined) {
      const level = parseLevel(req.body.level);
      if (!level) {
        res.status(400).json({ error: 'المستوى يجب أن يكون بين 1 و 7.' });
        return;
      }
      agency.level = level;
    }
    if (req.body?.status === 'active' || req.body?.status === 'suspended') {
      agency.status = req.body.status;
    }
    if (typeof req.body?.agencyName === 'string' && req.body.agencyName.trim()) {
      agency.agencyName = sanitizeText(req.body.agencyName, 80);
    }
    agency.updatedAt = new Date().toISOString();
    saveStore(store);

    res.json({ ok: true, message: 'تم تحديث بيانات الوكالة.', overview: buildAdminOverview() });
  });

  app.post('/api/agency/admin/agencies/:id/purchase-package', requireAdmin, (req: Request, res: Response) => {
    const agency = store.agencies.find((a) => a.id === req.params.id);
    const level = parseLevel(req.body?.level);
    const requestId = sanitizeText(req.body?.requestId, 120) || newId('adm-pkg');
    const note = sanitizeText(req.body?.note, 200);

    if (!agency) {
      res.status(404).json({ error: 'الوكالة غير موجودة.' });
      return;
    }
    if (!level) {
      res.status(400).json({ error: 'المستوى غير صالح (يجب أن يكون 1–7).' });
      return;
    }
    if (isRequestProcessed(requestId)) {
      res.json({ duplicate: true, message: 'تم تسجيل هذه الباقة مسبقاً دون تكرار.', overview: buildAdminOverview() });
      return;
    }

    const pkg = store.packages.find((p) => p.level === level);
    if (!pkg) {
      res.status(404).json({ error: 'الباقة غير موجودة.' });
      return;
    }

    applyConfirmedPackagePurchase({
      agency,
      pkg,
      requestId,
      note:
        note ||
        `شراء وتأكيد باقة Level ${pkg.level} (${pkg.baseCoins.toLocaleString('en-US')} أساسي + ${pkg.bonusCoinsAfterBoost.toLocaleString('en-US')} بونص)`,
      actorName: 'الإدارة',
      actorId: 'ADMIN',
    });

    markRequestProcessed(requestId);
    saveStore(store);

    res.json({
      ok: true,
      message: `تمت إضافة ${pkg.totalCoins.toLocaleString('en-US')} كوينز إلى المحفظة الموحدة وتسجيل التارجت الفوري (${store.settings.packageImmediateTargetPercent}%).`,
      overview: buildAdminOverview(),
    });
  });

  app.post('/api/agency/admin/agencies/:id/adjust-balance', requireAdmin, (req: Request, res: Response) => {
    const agency = store.agencies.find((a) => a.id === req.params.id);
    const mode = req.body?.mode === 'deduct' ? 'deduct' : 'add';
    const coinsAmount = parsePositiveInt(req.body?.coinsAmount);
    const requestId = sanitizeText(req.body?.requestId, 120) || newId('adm-adj');
    const note = sanitizeText(req.body?.note, 200);

    if (!agency) {
      res.status(404).json({ error: 'الوكالة غير موجودة.' });
      return;
    }
    if (!coinsAmount) {
      res.status(400).json({ error: 'يرجى إدخال عدد كوينز صحيح وموجب.' });
      return;
    }
    if (isRequestProcessed(requestId)) {
      res.json({ duplicate: true, message: 'تم تنفيذ هذا التعديل مسبقاً.', overview: buildAdminOverview() });
      return;
    }
    if (mode === 'deduct' && agency.coinBalance < coinsAmount) {
      res.status(400).json({ error: 'لا يمكن خصم رصيد أكبر من المتاح في محفظة الوكالة.' });
      return;
    }

    const nowIso = new Date().toISOString();
    agency.coinBalance = mode === 'add' ? agency.coinBalance + coinsAmount : agency.coinBalance - coinsAmount;
    agency.updatedAt = nowIso;

    appendLedger({
      id: newId('led'),
      requestId,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: mode === 'add' ? 'admin_add' : 'admin_deduct',
      status: 'completed',
      senderName: 'الإدارة',
      senderId: 'ADMIN',
      recipientName: agency.agencyName,
      recipientId: agency.userId,
      coinsAmount,
      usdAmount: roundUsd(coinsAmount / store.settings.coinsPerUsd),
      note:
        note ||
        (mode === 'add'
          ? `إضافة رصيد إداري بمقدار ${coinsAmount.toLocaleString('en-US')} كوينز`
          : `خصم رصيد إداري بمقدار ${coinsAmount.toLocaleString('en-US')} كوينز`),
      timestamp: nowIso,
    });

    markRequestProcessed(requestId);
    saveStore(store);

    res.json({
      ok: true,
      message: mode === 'add' ? 'تمت إضافة الرصيد بنجاح.' : 'تم خصم الرصيد بنجاح.',
      overview: buildAdminOverview(),
    });
  });

  app.post('/api/agency/admin/requests/:id/approve', requireAdmin, (req: Request, res: Response) => {
    const requestEntry = store.purchaseRequests.find((r) => r.id === req.params.id);
    if (!requestEntry) {
      res.status(404).json({ error: 'الطلب غير موجود.' });
      return;
    }
    if (requestEntry.status !== 'pending') {
      res.status(409).json({ error: 'تمت معالجة هذا الطلب مسبقاً.' });
      return;
    }
    const pkg = store.packages.find((p) => p.level === requestEntry.level);
    if (!pkg) {
      res.status(404).json({ error: 'الباقة غير موجودة.' });
      return;
    }

    let agency = store.agencies.find((a) => a.userId === requestEntry.userId);
    const nowIso = new Date().toISOString();
    if (!agency) {
      agency = {
        id: newId('ag'),
        userId: requestEntry.userId,
        ownerName: requestEntry.ownerName,
        agencyName: requestEntry.agencyName,
        level: requestEntry.level,
        status: 'active',
        coinBalance: 0,
        totalProfitsUsd: 0,
        availableProfitsUsd: 0,
        pendingWithdrawalsUsd: 0,
        withdrawnUsd: 0,
        totalPackagesPurchased: 0,
        totalCoinsSold: 0,
        totalTargetCoinsReceived: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.agencies.unshift(agency);
    }

    requestEntry.status = 'approved';
    requestEntry.reviewedAt = nowIso;
    requestEntry.reviewNote = sanitizeText(req.body?.note, 180) || 'تم التأكيد من الإدارة';

    applyConfirmedPackagePurchase({
      agency,
      pkg,
      requestId: `appr-${requestEntry.id}`,
      note: `تأكيد طلب شراء باقة Level ${pkg.level} (${requestEntry.id})`,
      actorName: 'الإدارة',
      actorId: 'ADMIN',
    });

    saveStore(store);
    res.json({
      ok: true,
      message: `تمت الموافقة على الطلب وتأكيد باقة Level ${pkg.level} بنجاح.`,
      overview: buildAdminOverview(),
    });
  });

  app.post('/api/agency/admin/requests/:id/reject', requireAdmin, (req: Request, res: Response) => {
    const requestEntry = store.purchaseRequests.find((r) => r.id === req.params.id);
    if (!requestEntry) {
      res.status(404).json({ error: 'الطلب غير موجود.' });
      return;
    }
    if (requestEntry.status !== 'pending') {
      res.status(409).json({ error: 'تمت معالجة هذا الطلب مسبقاً.' });
      return;
    }
    requestEntry.status = 'rejected';
    requestEntry.reviewedAt = new Date().toISOString();
    requestEntry.reviewNote = sanitizeText(req.body?.note, 180) || 'تم الرفض من الإدارة';
    saveStore(store);

    res.json({ ok: true, message: 'تم رفض طلب الشراء.', overview: buildAdminOverview() });
  });

  app.post('/api/agency/admin/withdrawals/:id/approve', requireAdmin, (req: Request, res: Response) => {
    const wd = store.withdrawals.find((w) => w.id === req.params.id);
    if (!wd) {
      res.status(404).json({ error: 'طلب السحب غير موجود.' });
      return;
    }
    if (wd.status !== 'pending') {
      res.status(409).json({ error: 'تمت معالجة طلب السحب مسبقاً.' });
      return;
    }
    const agency = store.agencies.find((a) => a.id === wd.agencyId);
    if (!agency) {
      res.status(404).json({ error: 'الوكالة المرتبطة غير موجودة.' });
      return;
    }

    const nowIso = new Date().toISOString();
    agency.pendingWithdrawalsUsd = roundUsd(Math.max(0, agency.pendingWithdrawalsUsd - wd.amountUsd));
    agency.withdrawnUsd = roundUsd(agency.withdrawnUsd + wd.amountUsd);
    agency.updatedAt = nowIso;

    wd.status = 'approved';
    wd.reviewedAt = nowIso;
    wd.reviewNote = sanitizeText(req.body?.note, 180) || 'تم تحويل المبلغ والموافقة';

    appendLedger({
      id: newId('led'),
      requestId: `wdr-appr-${wd.id}`,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: 'withdrawal_approved',
      status: 'completed',
      senderName: 'الإدارة',
      senderId: 'ADMIN',
      recipientName: agency.agencyName,
      recipientId: agency.userId,
      coinsAmount: 0,
      usdAmount: wd.amountUsd,
      note: `الموافقة على سحب $${wd.amountUsd.toFixed(2)} عبر ${wd.method}`,
      timestamp: nowIso,
    });

    saveStore(store);
    res.json({ ok: true, message: 'تمت الموافقة على السحب وتحديث الأرباح.', overview: buildAdminOverview() });
  });

  app.post('/api/agency/admin/withdrawals/:id/reject', requireAdmin, (req: Request, res: Response) => {
    const wd = store.withdrawals.find((w) => w.id === req.params.id);
    if (!wd) {
      res.status(404).json({ error: 'طلب السحب غير موجود.' });
      return;
    }
    if (wd.status !== 'pending') {
      res.status(409).json({ error: 'تمت معالجة طلب السحب مسبقاً.' });
      return;
    }
    const agency = store.agencies.find((a) => a.id === wd.agencyId);
    if (!agency) {
      res.status(404).json({ error: 'الوكالة المرتبطة غير موجودة.' });
      return;
    }

    const nowIso = new Date().toISOString();
    agency.pendingWithdrawalsUsd = roundUsd(Math.max(0, agency.pendingWithdrawalsUsd - wd.amountUsd));
    agency.availableProfitsUsd = roundUsd(agency.availableProfitsUsd + wd.amountUsd);
    agency.updatedAt = nowIso;

    wd.status = 'rejected';
    wd.reviewedAt = nowIso;
    wd.reviewNote = sanitizeText(req.body?.note, 180) || 'تم رفض الطلب وإرجاع المبلغ للأرباح المتاحة';

    appendLedger({
      id: newId('led'),
      requestId: `wdr-rej-${wd.id}`,
      agencyId: agency.id,
      agencyName: agency.agencyName,
      type: 'withdrawal_rejected',
      status: 'rejected',
      senderName: 'الإدارة',
      senderId: 'ADMIN',
      recipientName: agency.agencyName,
      recipientId: agency.userId,
      coinsAmount: 0,
      usdAmount: wd.amountUsd,
      note: `رفض سحب $${wd.amountUsd.toFixed(2)} وإرجاعه للرصيد المتاح`,
      timestamp: nowIso,
    });

    saveStore(store);
    res.json({ ok: true, message: 'تم رفض السحب وإرجاع المبلغ للأرباح المتاحة.', overview: buildAdminOverview() });
  });

  app.patch('/api/agency/admin/packages/:level', requireAdmin, (req: Request, res: Response) => {
    const level = parseLevel(req.params.level);
    if (!level) {
      res.status(400).json({ error: 'المستوى غير صالح (1–7).' });
      return;
    }
    const idx = store.packages.findIndex((p) => p.level === level);
    if (idx === -1) {
      res.status(404).json({ error: 'الباقة غير موجودة.' });
      return;
    }
    const current = store.packages[idx];
    const priceUsd = req.body?.priceUsd !== undefined ? parsePositiveUsd(req.body.priceUsd) : current.priceUsd;
    const baseCoins = req.body?.baseCoins !== undefined ? parsePositiveInt(req.body.baseCoins) : current.baseCoins;
    const bonusPercent =
      req.body?.bonusPercent !== undefined ? Number(req.body.bonusPercent) : current.bonusPercent;

    if (!priceUsd || !baseCoins || !Number.isFinite(bonusPercent) || bonusPercent < 0 || bonusPercent > 100) {
      res.status(400).json({ error: 'قيم الباقة غير صالحة.' });
      return;
    }

    store.packages[idx] = computePackageBreakdown(
      level,
      priceUsd,
      baseCoins,
      bonusPercent,
      BONUS_BOOST_PERCENT
    );
    saveStore(store);

    res.json({ ok: true, message: `تم تحديث باقة Level ${level} وإعادة حساب البونص (+5%).`, overview: buildAdminOverview() });
  });

  app.patch('/api/agency/admin/settings', requireAdmin, (req: Request, res: Response) => {
    if (typeof req.body?.timeZone === 'string' && VALID_TIMEZONES.has(req.body.timeZone)) {
      store.settings.timeZone = req.body.timeZone;
    }
    if (req.body?.coinsPerUsd !== undefined) {
      const ratio = parsePositiveInt(req.body.coinsPerUsd);
      if (!ratio) {
        res.status(400).json({ error: 'معدل الكوينز مقابل الدولار غير صالح.' });
        return;
      }
      store.settings.coinsPerUsd = ratio;
    }
    if (req.body?.targetProfitPercent !== undefined) {
      const pct = Number(req.body.targetProfitPercent);
      if (!Number.isFinite(pct) || pct < 0 || pct > 200) {
        res.status(400).json({ error: 'نسبة أرباح التارجت غير صالحة.' });
        return;
      }
      store.settings.targetProfitPercent = roundUsd(pct);
    }
    if (req.body?.packageImmediateTargetPercent !== undefined) {
      const pct = Number(req.body.packageImmediateTargetPercent);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        res.status(400).json({ error: 'نسبة التارجت الفوري عند الشراء يجب أن تكون بين 0 و 100.' });
        return;
      }
      store.settings.packageImmediateTargetPercent = roundUsd(pct);
    }

    saveStore(store);
    res.json({ ok: true, message: 'تم تحديث إعدادات النظام والتوقيت الموحّد.', overview: buildAdminOverview() });
  });

  // =========================================================================
  // READ-ONLY MEDIA PROXY (wisallive-ee1d3 Firebase Storage CORS bypass)
  // Supports .svga, .mp4, .webm, .mov, .webp, .png, .jpg, .jpeg, .gif
  // including Range requests for smooth Alpha MP4 streaming on canvas.
  // =========================================================================
  const ALLOWED_STORAGE_ORIGIN = 'https://firebasestorage.googleapis.com';
  const ALLOWED_STORAGE_PREFIX = '/v0/b/wisallive-ee1d3.firebasestorage.app/o/';
  const ALLOWED_MEDIA_EXTS = new Set(['.svga', '.mp4', '.m4v', '.webm', '.mov', '.ogv', '.3gp', '.mkv', '.webp', '.png', '.jpg', '.jpeg', '.gif']);
  const MAX_MEDIA_BYTES = 120 * 1024 * 1024;

  const MIME_BY_EXT: Record<string, string> = {
    '.svga': 'application/octet-stream',
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.ogv': 'video/ogg',
    '.3gp': 'video/3gpp',
    '.mkv': 'video/x-matroska',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
  };

  async function handleReadOnlyStorageMediaProxy(req: Request, res: Response, onlySvga = false): Promise<void> {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid URL.' });
      return;
    }

    if (
      parsed.protocol !== 'https:' ||
      parsed.origin !== ALLOWED_STORAGE_ORIGIN ||
      !parsed.pathname.startsWith(ALLOWED_STORAGE_PREFIX)
    ) {
      res.status(403).json({ error: 'URL not allowed.' });
      return;
    }

    const encodedObjectPath = parsed.pathname.slice(ALLOWED_STORAGE_PREFIX.length);
    let decodedObjectPath = '';
    try {
      decodedObjectPath = decodeURIComponent(encodedObjectPath);
    } catch {
      res.status(400).json({ error: 'Malformed object path.' });
      return;
    }

    const lowerPath = decodedObjectPath.toLowerCase();
    const dotIdx = lowerPath.lastIndexOf('.');
    const ext = dotIdx >= 0 ? lowerPath.slice(dotIdx) : '';

    if (
      decodedObjectPath.includes('..') ||
      decodedObjectPath.startsWith('/') ||
      (onlySvga ? ext !== '.svga' : !ALLOWED_MEDIA_EXTS.has(ext))
    ) {
      res.status(403).json({ error: onlySvga ? 'Only .svga objects are allowed.' : 'Object extension not allowed.' });
      return;
    }

    const safeTarget = new URL(parsed.pathname, ALLOWED_STORAGE_ORIGIN);
    safeTarget.searchParams.set('alt', 'media');
    const token = parsed.searchParams.get('token');
    if (token && /^[a-zA-Z0-9_-]{8,128}$/.test(token)) {
      safeTarget.searchParams.set('token', token);
    }

    const upstreamHeaders: Record<string, string> = {};
    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
      upstreamHeaders.Range = rangeHeader.trim();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const upstream = await fetch(safeTarget.toString(), {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: upstreamHeaders,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        res.status(502).json({ error: 'Unexpected redirect.' });
        return;
      }
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'Failed to load storage media object.' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (contentLength > MAX_MEDIA_BYTES) {
        res.status(413).json({ error: 'Media file exceeds size limit.' });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('Accept-Ranges', 'bytes');
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength > 0) res.setHeader('Content-Length', String(contentLength));

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeWebReadableStream);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Could not fetch storage media asset.' });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  app.all('/api/storage-svga', (req: Request, res: Response) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }
    void handleReadOnlyStorageMediaProxy(req, res, true);
  });

  app.all('/api/storage-media', (req: Request, res: Response) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }
    void handleReadOnlyStorageMediaProxy(req, res, false);
  });

  // =========================================================================
  // SERVER-AUTHORITATIVE LUCKY GIFTS SYSTEM (Firebase Auth ID token + crypto.randomInt)
  // =========================================================================
  const FIREBASE_PROJECT_ID = 'wisallive-ee1d3';
  const LUCKY_STORE_PATH = path.resolve(DATA_DIR, 'lucky-gifts-store.json');
  const LUCKY_OWNER_EMAILS = new Set(['ahmeddjedili7@gmail.com', 'ahmeddjedili07@gmail.com']);
  const LUCKY_LEGACY_OWNER_EMAIL = 'id_20752125@accounts.wisallive.app';
  const VALID_LUCKY_IDS = new Set<string>(LUCKY_GIFTS_CATALOG.map((g) => g.id));

  interface LuckyPoolState {
    cycleStartedAt: string;
    poolWagered: number;
    poolPaid: number;
    cappedWinsCount: number;
  }

  interface LuckyGiftsStore {
    version: number;
    config: LuckyGiftConfig;
    policy: LuckyPolicyConfig;
    pool: LuckyPoolState;
    signingSecret: string;
    draws: LuckyDrawRecord[];
    processedRequests: Record<string, string>;
  }

  const VALID_LUCKY_MODES = new Set<string>(['house_profit', 'balanced', 'player_win', 'manual']);

  function sanitizeLuckyPolicy(raw?: Partial<LuckyPolicyConfig> | null): LuckyPolicyConfig {
    const modeRaw = typeof raw?.mode === 'string' ? raw.mode : DEFAULT_LUCKY_POLICY.mode;
    const mode: LuckySystemMode = VALID_LUCKY_MODES.has(modeRaw)
      ? (modeRaw as LuckySystemMode)
      : DEFAULT_LUCKY_POLICY.mode;
    const rtpRaw = Number(raw?.targetRtpPercent);
    const targetRtpPercent = Number.isFinite(rtpRaw)
      ? Math.max(LUCKY_MIN_RTP, Math.min(LUCKY_MAX_RTP, Math.round(rtpRaw * 100) / 100))
      : DEFAULT_LUCKY_POLICY.targetRtpPercent;
    const strictPoolGuard =
      typeof raw?.strictPoolGuard === 'boolean'
        ? raw.strictPoolGuard
        : DEFAULT_LUCKY_POLICY.strictPoolGuard;
    const seedRaw = Math.floor(Number(raw?.poolSeedCoins ?? 0));
    const poolSeedCoins = Number.isFinite(seedRaw)
      ? Math.max(0, Math.min(100_000_000, seedRaw))
      : 0;
    return { mode, targetRtpPercent, strictPoolGuard, poolSeedCoins };
  }

  function createInitialLuckyStore(): LuckyGiftsStore {
    return {
      version: 2,
      config: {
        enabled: true,
        winRatePercent: 25,
        prices: createDefaultLuckyPrices(),
        updatedAt: new Date().toISOString(),
        updatedByUid: 'system',
      },
      policy: { ...DEFAULT_LUCKY_POLICY },
      pool: {
        cycleStartedAt: new Date().toISOString(),
        poolWagered: 0,
        poolPaid: 0,
        cappedWinsCount: 0,
      },
      signingSecret: process.env.LUCKY_SIGNING_SECRET || crypto.randomBytes(32).toString('hex'),
      draws: [],
      processedRequests: {},
    };
  }

  function loadLuckyStore(): LuckyGiftsStore {
    try {
      if (!fs.existsSync(LUCKY_STORE_PATH)) {
        const fresh = createInitialLuckyStore();
        saveLuckyStore(fresh);
        return fresh;
      }
      const raw = fs.readFileSync(LUCKY_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LuckyGiftsStore>;
      const defaults = createInitialLuckyStore();
      const mergedPrices = { ...defaults.config.prices };
      if (parsed.config?.prices && typeof parsed.config.prices === 'object') {
        for (const item of LUCKY_GIFTS_CATALOG) {
          const val = Number(parsed.config.prices[item.id]);
          if (Number.isFinite(val) && val >= 1 && val <= 10_000_000) {
            mergedPrices[item.id] = Math.floor(val);
          }
        }
      }
      const rawWinRate = Number(parsed.config?.winRatePercent);
      const winRatePercent = Number.isFinite(rawWinRate)
        ? Math.max(LUCKY_MIN_WIN_RATE, Math.min(LUCKY_MAX_WIN_RATE, Math.round(rawWinRate * 100) / 100))
        : defaults.config.winRatePercent;
      const draws = Array.isArray(parsed.draws) ? parsed.draws.slice(0, 500) : [];
      const fallbackWagered = draws.reduce((sum, d) => sum + (Number(d.totalCost) || 0), 0);
      const fallbackPaid = draws.reduce((sum, d) => sum + (Number(d.prizeCoins) || 0), 0);
      const pool: LuckyPoolState =
        parsed.pool && typeof parsed.pool === 'object'
          ? {
              cycleStartedAt:
                typeof parsed.pool.cycleStartedAt === 'string'
                  ? parsed.pool.cycleStartedAt
                  : defaults.pool.cycleStartedAt,
              poolWagered: Math.max(0, Math.floor(Number(parsed.pool.poolWagered) || 0)),
              poolPaid: Math.max(0, Math.floor(Number(parsed.pool.poolPaid) || 0)),
              cappedWinsCount: Math.max(0, Math.floor(Number(parsed.pool.cappedWinsCount) || 0)),
            }
          : {
              cycleStartedAt: defaults.pool.cycleStartedAt,
              poolWagered: fallbackWagered,
              poolPaid: fallbackPaid,
              cappedWinsCount: 0,
            };
      return {
        version: 2,
        config: {
          enabled: typeof parsed.config?.enabled === 'boolean' ? parsed.config.enabled : true,
          winRatePercent,
          prices: mergedPrices,
          updatedAt:
            typeof parsed.config?.updatedAt === 'string'
              ? parsed.config.updatedAt
              : defaults.config.updatedAt,
          updatedByUid:
            typeof parsed.config?.updatedByUid === 'string'
              ? parsed.config.updatedByUid
              : 'system',
        },
        policy: parsed.policy ? sanitizeLuckyPolicy(parsed.policy) : { ...DEFAULT_LUCKY_POLICY },
        pool,
        signingSecret:
          process.env.LUCKY_SIGNING_SECRET ||
          (typeof parsed.signingSecret === 'string' && parsed.signingSecret.length >= 32
            ? parsed.signingSecret
            : crypto.randomBytes(32).toString('hex')),
        draws,
        processedRequests:
          parsed.processedRequests && typeof parsed.processedRequests === 'object'
            ? parsed.processedRequests
            : {},
      };
    } catch {
      return createInitialLuckyStore();
    }
  }

  function saveLuckyStore(data: LuckyGiftsStore): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${LUCKY_STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, LUCKY_STORE_PATH);
  }

  const luckyStore: LuckyGiftsStore = loadLuckyStore();

  // Cached Google public x509 certs for Firebase Auth ID token verification (requires zero IAM)
  let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } = {
    certs: {},
    expiresAt: 0,
  };

  async function getFirebasePublicCerts(): Promise<Record<string, string>> {
    const now = Date.now();
    if (cachedGoogleCerts.expiresAt > now && Object.keys(cachedGoogleCerts.certs).length > 0) {
      return cachedGoogleCerts.certs;
    }
    const resp = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      { method: 'GET' },
    );
    if (!resp.ok) {
      throw new Error('Failed to load Firebase signing certificates.');
    }
    const certs = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get('cache-control') || '';
    const m = /max-age=(\d+)/i.exec(cc);
    const maxAgeMs = m ? Math.min(Number(m[1]) * 1000, 6 * 3600 * 1000) : 3600 * 1000;
    cachedGoogleCerts = { certs, expiresAt: now + Math.max(60_000, maxAgeMs) };
    return certs;
  }

  interface VerifiedFirebaseUser {
    uid: string;
    email?: string;
    emailVerified: boolean;
    name?: string;
    picture?: string;
    isOfficialOwner: boolean;
  }

  async function verifyFirebaseBearer(req: Request): Promise<VerifiedFirebaseUser | null> {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
      if (header.alg !== 'RS256' || !header.kid) return null;

      const certs = await getFirebasePublicCerts();
      const certPem = certs[header.kid];
      if (!certPem) return null;

      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const sigOk = verifier.verify(certPem, Buffer.from(parts[2], 'base64url'));
      if (!sigOk) return null;

      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        aud?: string;
        iss?: string;
        sub?: string;
        exp?: number;
        iat?: number;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };

      const nowSec = Math.floor(Date.now() / 1000);
      if (
        payload.aud !== FIREBASE_PROJECT_ID ||
        payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
        typeof payload.sub !== 'string' ||
        payload.sub.length < 1 ||
        payload.sub.length > 128 ||
        typeof payload.exp !== 'number' ||
        payload.exp <= nowSec - 30 ||
        typeof payload.iat !== 'number' ||
        payload.iat > nowSec + 300
      ) {
        return null;
      }

      const emailLower = typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined;
      const emailVerified = Boolean(payload.email_verified);
      const isOfficialOwner = Boolean(
        emailLower &&
          ((emailVerified && LUCKY_OWNER_EMAILS.has(emailLower)) ||
            emailLower === LUCKY_LEGACY_OWNER_EMAIL),
      );

      return {
        uid: payload.sub,
        email: payload.email,
        emailVerified,
        name: typeof payload.name === 'string' ? payload.name.slice(0, 80) : undefined,
        picture: typeof payload.picture === 'string' ? payload.picture.slice(0, 1000) : undefined,
        isOfficialOwner,
      };
    } catch {
      return null;
    }
  }

  function pickLuckyMultiplier(): number {
    const scaled = DEFAULT_LUCKY_MULTIPLIERS.map((m) => ({
      multiplier: m.multiplier,
      weight: Math.max(1, Math.round(m.weight * 10)),
    }));
    const totalWeight = scaled.reduce((sum, item) => sum + item.weight, 0);
    let cursor = crypto.randomInt(0, totalWeight);
    for (const item of scaled) {
      if (cursor < item.weight) return item.multiplier;
      cursor -= item.weight;
    }
    return scaled[0].multiplier;
  }

  function pickLuckyMultiplierWithinBudget(maxPrizeCoins: number, totalCost: number): number {
    if (totalCost <= 0 || maxPrizeCoins < totalCost * 2) return 0;
    const desc = [...DEFAULT_LUCKY_MULTIPLIERS]
      .map((m) => m.multiplier)
      .sort((a, b) => b - a);
    for (const mult of desc) {
      if (totalCost * mult <= maxPrizeCoins) return mult;
    }
    return 0;
  }

  function buildLuckyPoolStats(store: LuckyGiftsStore): LuckyPoolStats {
    const allowedBudgetTotal =
      Math.floor(store.pool.poolWagered * (store.policy.targetRtpPercent / 100)) +
      store.policy.poolSeedCoins;
    const availablePoolCoins = Math.max(0, allowedBudgetTotal - store.pool.poolPaid);
    const poolNetAppProfit = store.pool.poolWagered - store.pool.poolPaid;
    const poolActualRtpPercent =
      store.pool.poolWagered > 0
        ? Math.round((store.pool.poolPaid / store.pool.poolWagered) * 1000) / 10
        : 0;
    return {
      cycleStartedAt: store.pool.cycleStartedAt,
      poolWagered: store.pool.poolWagered,
      poolPaid: store.pool.poolPaid,
      poolNetAppProfit,
      poolActualRtpPercent,
      allowedBudgetTotal,
      availablePoolCoins,
      cappedWinsCount: store.pool.cappedWinsCount,
    };
  }

  function signLuckyDraw(record: Omit<LuckyDrawRecord, 'serverSignature'>): string {
    const canonical = [
      record.drawId,
      record.requestId,
      record.senderUid,
      record.giftId,
      record.unitPrice,
      record.quantity,
      record.totalCost,
      record.winRateUsed,
      record.isWin ? '1' : '0',
      record.multiplier,
      record.prizeCoins,
      record.createdAt,
    ].join('|');
    return crypto.createHmac('sha256', luckyStore.signingSecret).update(canonical).digest('hex');
  }

  // Public config endpoint — deliberately excludes owner-only profit/loss policy & pool state
  app.get('/api/lucky/config', (_req: Request, res: Response) => {
    const recentWinners = luckyStore.draws.filter((d) => d.isWin).slice(0, 25);
    res.json({
      ok: true,
      config: luckyStore.config,
      recentWinners,
    });
  });

  app.get('/api/lucky/admin/draws', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseBearer(req);
    if (!caller || !caller.isOfficialOwner) {
      res.status(403).json({ ok: false, error: 'صلاحية المالك الرسمي مطلوبة.' });
      return;
    }
    const totalDraws = luckyStore.draws.length;
    const totalWins = luckyStore.draws.filter((d) => d.isWin).length;
    const totalWagered = luckyStore.draws.reduce((sum, d) => sum + d.totalCost, 0);
    const totalPaid = luckyStore.draws.reduce((sum, d) => sum + d.prizeCoins, 0);
    res.json({
      ok: true,
      config: luckyStore.config,
      policy: luckyStore.policy,
      poolStats: buildLuckyPoolStats(luckyStore),
      draws: luckyStore.draws.slice(0, 60),
      stats: {
        totalDraws,
        totalWins,
        actualWinRate: totalDraws > 0 ? Math.round((totalWins / totalDraws) * 1000) / 10 : 0,
        totalWagered,
        totalPaid,
      },
    });
  });

  app.post('/api/lucky/admin/reset-pool', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseBearer(req);
    if (!caller || !caller.isOfficialOwner) {
      res.status(403).json({ ok: false, error: 'صلاحية المالك الرسمي فقط.' });
      return;
    }
    const body = req.body as { seedCoins?: unknown };
    let nextSeed = luckyStore.policy.poolSeedCoins;
    if (body?.seedCoins !== undefined) {
      const parsedSeed = Math.floor(Number(body.seedCoins));
      if (!Number.isFinite(parsedSeed) || parsedSeed < 0 || parsedSeed > 100_000_000) {
        res.status(400).json({ ok: false, error: 'رصيد بداية الخزينة غير صالح.' });
        return;
      }
      nextSeed = parsedSeed;
    }
    luckyStore.policy = {
      ...luckyStore.policy,
      poolSeedCoins: nextSeed,
    };
    luckyStore.pool = {
      cycleStartedAt: new Date().toISOString(),
      poolWagered: 0,
      poolPaid: 0,
      cappedWinsCount: 0,
    };
    saveLuckyStore(luckyStore);
    res.json({
      ok: true,
      policy: luckyStore.policy,
      poolStats: buildLuckyPoolStats(luckyStore),
    });
  });

  app.post('/api/lucky/config', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseBearer(req);
    if (!caller || !caller.isOfficialOwner) {
      res.status(403).json({ ok: false, error: 'تعديل إعدادات هدايا الحظ مخصص للمالك الرسمي فقط.' });
      return;
    }

    const body = req.body as {
      enabled?: unknown;
      winRatePercent?: unknown;
      prices?: Record<string, unknown>;
      policy?: Partial<LuckyPolicyConfig>;
    };

    const nextEnabled =
      typeof body?.enabled === 'boolean' ? body.enabled : luckyStore.config.enabled;

    let nextWinRate = luckyStore.config.winRatePercent;
    if (body?.winRatePercent !== undefined) {
      const parsedRate = Number(body.winRatePercent);
      if (
        !Number.isFinite(parsedRate) ||
        parsedRate < LUCKY_MIN_WIN_RATE ||
        parsedRate > LUCKY_MAX_WIN_RATE
      ) {
        res.status(400).json({
          ok: false,
          error: `نسبة الفوز يجب أن تكون بين ${LUCKY_MIN_WIN_RATE}% و ${LUCKY_MAX_WIN_RATE}% فقط.`,
        });
        return;
      }
      nextWinRate = Math.round(parsedRate * 100) / 100;
    }

    const nextPrices = { ...luckyStore.config.prices };
    if (body?.prices && typeof body.prices === 'object') {
      for (const item of LUCKY_GIFTS_CATALOG) {
        if (body.prices[item.id] !== undefined) {
          const p = Math.floor(Number(body.prices[item.id]));
          if (!Number.isFinite(p) || p < 1 || p > 10_000_000) {
            res.status(400).json({ ok: false, error: `سعر الهدية ${item.nameAr} غير صالح.` });
            return;
          }
          nextPrices[item.id] = p;
        }
      }
    }

    let nextPolicy = luckyStore.policy;
    if (body?.policy && typeof body.policy === 'object') {
      const mergedRaw: Partial<LuckyPolicyConfig> = {
        mode: body.policy.mode ?? luckyStore.policy.mode,
        targetRtpPercent:
          body.policy.targetRtpPercent !== undefined
            ? Number(body.policy.targetRtpPercent)
            : luckyStore.policy.targetRtpPercent,
        strictPoolGuard:
          typeof body.policy.strictPoolGuard === 'boolean'
            ? body.policy.strictPoolGuard
            : luckyStore.policy.strictPoolGuard,
        poolSeedCoins:
          body.policy.poolSeedCoins !== undefined
            ? Math.floor(Number(body.policy.poolSeedCoins))
            : luckyStore.policy.poolSeedCoins,
      };
      if (
        !Number.isFinite(mergedRaw.targetRtpPercent!) ||
        mergedRaw.targetRtpPercent! < LUCKY_MIN_RTP ||
        mergedRaw.targetRtpPercent! > LUCKY_MAX_RTP
      ) {
        res.status(400).json({
          ok: false,
          error: `نسبة ربح التطبيق يجب أن تكون بين ${LUCKY_MIN_APP_PROFIT}% و ${LUCKY_MAX_APP_PROFIT}% (أي عائد اللاعبين بين ${LUCKY_MIN_RTP}% و ${LUCKY_MAX_RTP}%).`,
        });
        return;
      }
      nextPolicy = sanitizeLuckyPolicy(mergedRaw);
    }

    luckyStore.config = {
      enabled: nextEnabled,
      winRatePercent: nextWinRate,
      prices: nextPrices,
      updatedAt: new Date().toISOString(),
      updatedByUid: caller.uid,
    };
    luckyStore.policy = nextPolicy;
    saveLuckyStore(luckyStore);

    res.json({
      ok: true,
      config: luckyStore.config,
      policy: luckyStore.policy,
      poolStats: buildLuckyPoolStats(luckyStore),
      recentWinners: luckyStore.draws.filter((d) => d.isWin).slice(0, 25),
    });
  });

  app.post('/api/lucky/draw', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseBearer(req);
    if (!caller) {
      res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Firebase حقيقي أولاً.' });
      return;
    }

    const body = req.body as {
      requestId?: unknown;
      roomId?: unknown;
      giftId?: unknown;
      quantity?: unknown;
      senderName?: unknown;
      senderAvatar?: unknown;
      recipients?: unknown;
    };

    const requestId = sanitizeText(body?.requestId, 128);
    if (!requestId || !/^[a-zA-Z0-9_-]{6,128}$/.test(requestId)) {
      res.status(400).json({ ok: false, error: 'معرّف الطلب غير صالح.' });
      return;
    }

    // Idempotency guard: return exact previous draw on retries/rapid clicks
    const existingDrawId = luckyStore.processedRequests[requestId];
    if (existingDrawId) {
      const existingDraw = luckyStore.draws.find((d) => d.drawId === existingDrawId);
      if (existingDraw && existingDraw.senderUid === caller.uid) {
        res.json({ ok: true, duplicate: true, draw: existingDraw });
        return;
      }
      res.status(409).json({ ok: false, error: 'تمت معالجة هذا الطلب مسبقاً.' });
      return;
    }

    if (!luckyStore.config.enabled) {
      res.status(403).json({ ok: false, error: 'نظام هدايا الحظ متوقف مؤقتاً من قبل الإدارة.' });
      return;
    }

    const roomId = sanitizeText(body?.roomId, 128);
    if (!roomId || !/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
      res.status(400).json({ ok: false, error: 'معرّف الغرفة غير صالح.' });
      return;
    }

    const giftIdRaw = sanitizeText(body?.giftId, 64);
    if (!VALID_LUCKY_IDS.has(giftIdRaw)) {
      res.status(400).json({ ok: false, error: 'هدية الحظ المحددة غير صالحة.' });
      return;
    }
    const giftId = giftIdRaw as LuckyGiftId;
    const giftMeta = LUCKY_GIFT_BY_ID[giftId];

    const quantity = Math.floor(Number(body?.quantity ?? 1));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 99) {
      res.status(400).json({ ok: false, error: 'الكمية غير صالحة.' });
      return;
    }

    if (!Array.isArray(body?.recipients) || body.recipients.length === 0 || body.recipients.length > 30) {
      res.status(400).json({ ok: false, error: 'يرجى اختيار مستلم واحد على الأقل من أصحاب المايكات.' });
      return;
    }

    const cleanRecipients: LuckyRecipientSnapshot[] = [];
    const seenUids = new Set<string>();
    for (const r of body.recipients) {
      if (!r || typeof r !== 'object') continue;
      const item = r as Record<string, unknown>;
      const rUid = sanitizeText(item.uid, 128);
      const rName = sanitizeText(item.name, 80);
      const rSeat = Math.floor(Number(item.seatNum));
      const rAvatar = sanitizeText(item.avatar, 1000);
      const rAccountId = sanitizeText(item.accountId, 12);
      if (
        !rUid ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(rUid) ||
        !rName ||
        !Number.isFinite(rSeat) ||
        rSeat < 1 ||
        rSeat > 30 ||
        seenUids.has(rUid)
      ) {
        continue;
      }
      seenUids.add(rUid);
      cleanRecipients.push({
        uid: rUid,
        name: rName,
        seatNum: rSeat,
        ...(rAvatar && (rAvatar.startsWith('http') || rAvatar.startsWith('/')) ? { avatar: rAvatar } : {}),
        ...(rAccountId && /^[0-9]{6,8}$/.test(rAccountId) ? { accountId: rAccountId } : {}),
      });
    }

    if (cleanRecipients.length === 0) {
      res.status(400).json({ ok: false, error: 'قائمة المستلمين على المايكات غير صالحة.' });
      return;
    }

    // Authoritative server price, win rate & owner-configured return policy (NEVER trusts client)
    const unitPrice = luckyStore.config.prices[giftId] || giftMeta.defaultPrice;
    const totalCost = unitPrice * quantity * cleanRecipients.length;
    const winRateUsed = luckyStore.config.winRatePercent;
    const policy = luckyStore.policy;

    // Projected cycle budget under owner's target RTP policy
    const projectedWagered = luckyStore.pool.poolWagered + totalCost;
    const allowedBudgetTotal =
      Math.floor(projectedWagered * (policy.targetRtpPercent / 100)) + policy.poolSeedCoins;
    const availablePoolCoins = Math.max(0, allowedBudgetTotal - luckyStore.pool.poolPaid);

    // Cryptographically fair server-side draw constrained strictly by owner's return policy
    const rollBasisPoints = crypto.randomInt(0, 10_000);
    const thresholdBasisPoints = Math.round(winRateUsed * 100);
    let isWin =
      policy.targetRtpPercent > 0 && winRateUsed > 0 && rollBasisPoints < thresholdBasisPoints;
    let multiplier = isWin ? pickLuckyMultiplier() : 0;
    let prizeCoins = isWin ? Math.min(totalCost * 100, totalCost * multiplier) : 0;

    if (isWin && policy.strictPoolGuard && prizeCoins > availablePoolCoins) {
      const cappedMult = pickLuckyMultiplierWithinBudget(availablePoolCoins, totalCost);
      luckyStore.pool.cappedWinsCount += 1;
      if (cappedMult > 0) {
        multiplier = cappedMult;
        prizeCoins = Math.min(totalCost * 100, totalCost * cappedMult);
      } else {
        isWin = false;
        multiplier = 0;
        prizeCoins = 0;
      }
    }

    const netCoinsDelta = prizeCoins - totalCost;

    // Update live cycle pool accounting atomically
    luckyStore.pool.poolWagered = projectedWagered;
    luckyStore.pool.poolPaid += prizeCoins;

    const drawId = `lky-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const createdAt = new Date().toISOString();
    const senderName = sanitizeText(body?.senderName, 80) || caller.name || 'مستخدم لمتنا';
    const senderAvatarRaw = sanitizeText(body?.senderAvatar, 1000);
    const senderAvatar =
      senderAvatarRaw && (senderAvatarRaw.startsWith('http') || senderAvatarRaw.startsWith('/'))
        ? senderAvatarRaw
        : caller.picture;

    const unsigned: Omit<LuckyDrawRecord, 'serverSignature'> = {
      drawId,
      requestId,
      roomId,
      senderUid: caller.uid,
      senderName,
      ...(senderAvatar ? { senderAvatar } : {}),
      recipients: cleanRecipients,
      giftId,
      giftName: giftMeta.nameAr,
      unitPrice,
      quantity,
      totalCost,
      winRateUsed,
      isWin,
      multiplier,
      prizeCoins,
      netCoinsDelta,
      createdAt,
    };

    const draw: LuckyDrawRecord = {
      ...unsigned,
      serverSignature: signLuckyDraw(unsigned),
    };

    luckyStore.draws.unshift(draw);
    if (luckyStore.draws.length > 500) {
      luckyStore.draws.length = 500;
    }
    luckyStore.processedRequests[requestId] = drawId;
    const reqKeys = Object.keys(luckyStore.processedRequests);
    if (reqKeys.length > 2000) {
      for (const oldKey of reqKeys.slice(0, reqKeys.length - 1500)) {
        delete luckyStore.processedRequests[oldKey];
      }
    }
    saveLuckyStore(luckyStore);

    res.json({ ok: true, draw });
  });

  // =========================================================================
  // AUTHENTICATED USER MEDIA UPLOAD & STREAMING FALLBACK (DM Images & Voice)
  // =========================================================================

  const MEDIA_UPLOAD_DIR = path.resolve(process.cwd(), 'data', 'uploads');
  fs.mkdirSync(MEDIA_UPLOAD_DIR, { recursive: true });

  const MEDIA_MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'audio/webm': 'webm',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'audio/aac': 'aac',
  };

  const MEDIA_EXT_TO_MIME: Record<string, string> = {
    jpg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    webm: 'audio/webm',
    m4a: 'audio/mp4',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    aac: 'audio/aac',
  };

  const MEDIA_MAX_BYTES = 6 * 1024 * 1024;
  const MEDIA_FILENAME_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(jpg|png|webp|gif|webm|m4a|mp3|ogg|aac)$/;

  app.post(
    '/api/media/upload',
    express.raw({ type: () => true, limit: '7mb' }),
    async (req: Request, res: Response) => {
      const caller = await verifyFirebaseBearer(req);
      if (!caller) {
        res.status(401).json({ ok: false, error: 'يجب تسجيل الدخول لرفع الوسائط.' });
        return;
      }

      const rawContentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const ext = MEDIA_MIME_TO_EXT[rawContentType];
      if (!ext) {
        res.status(400).json({ ok: false, error: 'نوع الملف غير مدعوم.' });
        return;
      }

      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (bodyBuf.length === 0 || bodyBuf.length > MEDIA_MAX_BYTES) {
        res.status(400).json({ ok: false, error: 'حجم الملف غير صالح (الحد الأقصى 6 ميجابايت).' });
        return;
      }

      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(MEDIA_UPLOAD_DIR, filename);
      if (!targetPath.startsWith(MEDIA_UPLOAD_DIR + path.sep)) {
        res.status(400).json({ ok: false, error: 'مسار غير صالح.' });
        return;
      }

      try {
        await fs.promises.writeFile(targetPath, bodyBuf);
        res.json({ ok: true, url: `/api/media/${filename}` });
      } catch (err) {
        console.error('Failed to save uploaded media:', err);
        res.status(500).json({ ok: false, error: 'تعذر حفظ الملف على الخادم.' });
      }
    }
  );

  app.get('/api/media/:filename', async (req: Request, res: Response) => {
    const filename = String(req.params.filename || '').trim();
    if (!MEDIA_FILENAME_RE.test(filename)) {
      res.status(404).end();
      return;
    }

    const filePath = path.resolve(MEDIA_UPLOAD_DIR, filename);
    if (!filePath.startsWith(MEDIA_UPLOAD_DIR + path.sep)) {
      res.status(403).end();
      return;
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) {
        res.status(404).end();
        return;
      }
    } catch {
      res.status(404).end();
      return;
    }

    const ext = filename.slice(filename.lastIndexOf('.') + 1);
    const mimeType = MEDIA_EXT_TO_MIME[ext] || 'application/octet-stream';
    const fileSize = stat.size;

    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Accept-Ranges', 'bytes');

    const rangeHeader = req.headers.range;
    if (rangeHeader && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
      const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, '').split('-');
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Number.parseInt(rawEnd, 10) : fileSize - 1;
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        end >= fileSize ||
        start > end
      ) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  });

  const port = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);
  registerLiveKitRoutesAndProxy(app, httpServer);

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
  // =========================================================================

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Lammatna server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
