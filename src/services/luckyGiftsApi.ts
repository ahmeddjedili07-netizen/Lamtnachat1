import { apiUrl } from '../lib/apiConfig';
import { auth } from '../lib/firebase';
import type {
  LuckyConfigApiResponse,
  LuckyDrawApiResponse,
  LuckyDrawRecord,
  LuckyGiftConfig,
  LuckyGiftId,
  LuckyPolicyConfig,
  LuckyPoolStats,
  LuckyRecipientSnapshot,
} from '../types/luckyGifts';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('يرجى تسجيل الدخول بحساب حقيقي أولاً.');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchLuckyConfig(): Promise<LuckyConfigApiResponse> {
  const resp = await fetch(apiUrl('/api/lucky/config'), { method: 'GET' });
  const data = (await resp.json()) as LuckyConfigApiResponse;
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'تعذر تحميل إعدادات هدايا الحظ.');
  }
  return data;
}

export interface UpdateLuckyConfigResponse extends LuckyConfigApiResponse {
  policy?: LuckyPolicyConfig;
  poolStats?: LuckyPoolStats;
}

export async function updateLuckyConfigOnServer(patch: {
  enabled?: boolean;
  winRatePercent?: number;
  prices?: Partial<Record<LuckyGiftId, number>>;
  policy?: Partial<LuckyPolicyConfig>;
}): Promise<UpdateLuckyConfigResponse> {
  const headers = await getBearerHeaders();
  const resp = await fetch(apiUrl('/api/lucky/config'), {
    method: 'POST',
    headers,
    body: JSON.stringify(patch),
  });
  const data = (await resp.json()) as UpdateLuckyConfigResponse;
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'تعذر حفظ إعدادات هدايا الحظ على الخادم.');
  }
  return data;
}

export interface LuckyAdminDrawsResponse {
  ok: boolean;
  config: LuckyGiftConfig;
  policy: LuckyPolicyConfig;
  poolStats: LuckyPoolStats;
  draws: LuckyDrawRecord[];
  stats: {
    totalDraws: number;
    totalWins: number;
    actualWinRate: number;
    totalWagered: number;
    totalPaid: number;
  };
  error?: string;
}

export async function fetchLuckyAdminDraws(): Promise<LuckyAdminDrawsResponse> {
  const headers = await getBearerHeaders();
  const resp = await fetch(apiUrl('/api/lucky/admin/draws'), {
    method: 'GET',
    headers,
  });
  const data = (await resp.json()) as LuckyAdminDrawsResponse;
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'تعذر جلب سجل سحوبات الحظ.');
  }
  return data;
}

export async function resetLuckyPoolOnServer(
  seedCoins?: number,
): Promise<{ ok: boolean; policy: LuckyPolicyConfig; poolStats: LuckyPoolStats; error?: string }> {
  const headers = await getBearerHeaders();
  const resp = await fetch(apiUrl('/api/lucky/admin/reset-pool'), {
    method: 'POST',
    headers,
    body: JSON.stringify({ seedCoins }),
  });
  const data = (await resp.json()) as {
    ok: boolean;
    policy: LuckyPolicyConfig;
    poolStats: LuckyPoolStats;
    error?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'تعذر تصفير عدّاد الخزينة.');
  }
  return data;
}

export async function executeServerLuckyDraw(params: {
  requestId: string;
  roomId: string;
  giftId: LuckyGiftId;
  quantity: number;
  recipients: LuckyRecipientSnapshot[];
  senderName: string;
  senderAvatar?: string;
}): Promise<LuckyDrawApiResponse & { endpointMissing?: boolean }> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch(apiUrl('/api/lucky/draw'), {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const text = await resp.text();
    let data: LuckyDrawApiResponse = { ok: false };
    try {
      data = (text ? JSON.parse(text) : {}) as LuckyDrawApiResponse;
    } catch {
      return {
        ok: false,
        endpointMissing: resp.status === 404,
        error:
          resp.status === 404
            ? 'خادم هدايا الحظ غير مفعّل على السيرفر الحالي.'
            : `استجابة غير صالحة من خادم الهدايا (${resp.status}).`,
      };
    }
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        endpointMissing: resp.status === 404,
        error: data.error || 'تعذر تنفيذ السحب على الخادم.',
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      endpointMissing: true,
      error: 'تعذر الوصول إلى خادم سحب الحظ.',
    };
  }
}
