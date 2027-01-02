import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Power,
  Share2,
  Trophy,
  Lock,
  Unlock,
  Mic,
  MicOff,
  Gift,
  LayoutGrid,
  Send,
  Smile,
  Music,
  Swords,
  MessageSquare,
  Sliders,
  ShieldCheck,
  History,
  UserX,
  Volume2,
  VolumeX,
  ChevronRight,
  ChevronLeft,
  X,
  Armchair,
  Crown,
  Camera,
  Heart,
  MessageCircle,
  AtSign,
  Copy,
  MoreHorizontal,
  Image as ImageIcon,
  RefreshCw,
  Loader2,
  Eye,
  Sparkles,
  Check,
  Users,
  LogOut,
  AlertTriangle,
  Shrink,
  Bell,
  Clock,
  Upload,
  Hand,
  Ban,
  ArrowDownCircle,
  Shield,
} from 'lucide-react';
import { APP_IMAGES, GIFTS_CATALOG, LEGACY_PLAIN_ROOM_BG } from '../data/assets';
import type { AppPricingConfig } from '../lib/pricingConfig';
import { useLiveKitVoiceRoom } from '../lib/livekitVoice';
import { uploadUserImageToStorage } from '../services/userMediaUpload';
import { ClanLevelCard } from '../components/ClanLevelCard';
import {
  fetchWessalGifts,
  fetchWessalRoomBackgrounds,
  getCachedWessalGiftsSync,
  loadCachedWessalGifts,
  matchLegendaryGift,
  WESSAL_GIFT_CATEGORIES,
  type GiftCategoryId,
  type WessalStorageItem,
} from '../services/wessalStorage';
import {
  approveMicRequestInFirestore,
  broadcastRoomGiftEvent,
  buildDmThreadId,
  cancelMicRequestInFirestore,
  formatCompactScore,
  formatHeartSupportScore,
  getFridayWeeklySupportWindow,
  kickAndBlacklistUserFromRoomInFirestore,
  leaveRoomSeatInFirestore,
  rejectMicRequestInFirestore,
  removeUserFromMicSeatInFirestore,
  requestMicSeatInFirestore,
  sendRoomMessageInFirestore,
  settleLuckyDrawInFirestore,
  submitUserReport,
  subscribeDmMessages,
  subscribeLuckyGiftConfigFirestore,
  subscribeLuckyWinners,
  subscribeRoomBannedUsers,
  subscribeRoomDoc,
  subscribeRoomGiftCredits,
  subscribeRoomGiftEvents,
  subscribeRoomMembers,
  subscribeRoomMessages,
  subscribeRoomMicRequests,
  ensurePersonalRoomInFirestore,
  subscribeRoomSeats,
  takeRoomSeatInFirestore,
  toggleRoomModeratorInFirestore,
  unbanUserFromRoomInFirestore,
  updateRoomSeatStateInFirestore,
  type FirestoreDmMessage,
  type GiftCreditLeaderboardRow,
  type LuckyWinnerDoc,
  type RoomBannedUserDoc,
  type RoomChatMessageDoc,
  type RoomMemberDoc,
  type RoomMicRequestDoc,
  type RoomSeatDoc,
  type SystemNotificationDoc,
  type VoiceRoomDoc,
} from '../lib/appFirestore';
import {
  mergeRealRoomViewers,
  RoomTrophyRankingModal,
  RoomViewersListModal,
} from '../components/RoomTrophyAndViewersModal';
import {
  LUCKY_GIFTS_CATALOG,
  createDefaultLuckyPrices,
  type LuckyGiftConfig,
  type LuckyGiftId,
  type LuckyRecipientSnapshot,
} from '../types/luckyGifts';
import { executeServerLuckyDraw, fetchLuckyConfig } from '../services/luckyGiftsApi';
import { LuckyGiftArtwork } from '../components/LuckyGiftArtwork';
import {
  LuckyGiftFlightOverlay,
  type LuckyFlightEvent,
  type LuckyWinBannerEvent,
} from '../components/LuckyGiftFlightOverlay';
import { ComboSendButton, triggerLightHaptic } from '../components/ComboSendButton';
import { SvgaPlayer } from '../components/SvgaPlayer';
import {
  AlphaVideoPlayer,
  preloadGiftMedia,
  unlockGiftAudioGesture,
} from '../components/AlphaVideoPlayer';
import { GiftVideoThumbnail } from '../components/GiftVideoThumbnail';
import {
  ALWAYS_CUSTOM_LEGENDARY_KEYS,
  getLegendaryGiftImageUrl,
  LegendaryGiftIcon,
} from '../components/LegendaryGiftIcon';
import { VoiceWaveRing } from '../components/VoiceWaveRing';
import { DirectChatScreen, SystemChatScreen } from './MessagesScreen';
import { isOwnedAssetActive, type OwnedStoreAsset } from '../utils/storeInventory';
import type {
  ChatThread,
  MicAppearance,
  MicLayoutCount,
  PkMode,
  RoomChatMessage,
  RoomSettingsState,
  SocialUser,
  UserProfile,
} from '../types/app';
import { AvatarCircle, RoyalImage } from '../components/AvatarWithFrame';
import {
  CharmMiniBadge,
  CountryFlag,
  GiftVectorIcon,
  HostGoldBadge,
  MicSeatIcon,
  ReactionVectorIcon,
  VipMiniBadge,
  WealthMiniBadge,
} from '../components/LuxuryAssets';

type PaidRoomBgPlanId = '24h' | '7d';

const PAID_ROOM_BG_PLANS: Record<
  PaidRoomBgPlanId,
  { id: PaidRoomBgPlanId; label: string; shortLabel: string; costCoins: number; durationMs: number }
> = {
  '24h': {
    id: '24h',
    label: '24 ساعة',
    shortLabel: 'يوم واحد (24 ساعة)',
    costCoins: 3000,
    durationMs: 24 * 60 * 60 * 1000,
  },
  '7d': {
    id: '7d',
    label: 'أسبوع كامل (7 أيام)',
    shortLabel: 'أسبوع (7 أيام)',
    costCoins: 20000,
    durationMs: 7 * 24 * 60 * 60 * 1000,
  },
};

function formatRemainingBgTime(expiresAt: number, nowMs: number): string {
  const diff = Math.max(0, expiresAt - nowMs);
  const totalMinutes = Math.floor(diff / 60000);
  const totalHours = Math.floor(totalMinutes / 60);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} يوم و ${hours} ساعة`;
  if (hours <= 0 && minutes <= 0) return 'أقل من دقيقة';
  if (hours <= 0) return `${minutes} دقيقة`;
  return `${hours} ساعة و ${minutes} دقيقة`;
}

interface SelectableGift {
  id: string;
  name: string;
  subtitle?: string;
  categoryLabel: string;
  unitPrice: number;
  kind: 'vector' | 'video' | 'svga' | 'image' | 'lucky';
  url?: string;
  previewUrl?: string;
  audioUrl?: string;
  luckyGiftId?: LuckyGiftId;
  legendaryKey?: string;
}

interface PlayingGiftItem {
  key: string;
  id: string;
  name: string;
  senderName: string;
  senderAvatar?: string;
  recipientName?: string;
  quantity: number;
  videoUrl?: string;
  svgaUrl?: string;
  imageUrl?: string;
  audioUrl?: string;
  isPreview?: boolean;
}

interface VoiceRoomProps {
  roomId?: string;
  profile: UserProfile;
  coins: number;
  isInfiniteCoins?: boolean;
  isOwnerEmail?: boolean;
  roomState: RoomSettingsState;
  users?: SocialUser[];
  dmThreads?: ChatThread[];
  unreadNotificationsCount?: number;
  notifications?: SystemNotificationDoc[];
  equippedFrame?: OwnedStoreAsset | null;
  equippedWave?: OwnedStoreAsset | null;
  equippedEntry?: OwnedStoreAsset | null;
  equippedBubble?: OwnedStoreAsset | null;
  equippedBanner?: OwnedStoreAsset | null;
  pricingConfig?: AppPricingConfig | null;
  onUpdateRoom: (patch: Partial<RoomSettingsState>) => void;
  onPurchaseCustomRoomBackground?: (
    costCoins: number,
    durationLabel: string,
  ) => Promise<boolean> | boolean;
  onAddLog: (action: string) => void;
  onSendGift: (
    giftId: string,
    giftName: string,
    price: number,
    options?: {
      quantity?: number;
      categoryLabel?: string;
      roomId?: string;
      unitPrice?: number;
      recipients?: { uid: string; name: string }[];
      optimisticDeducted?: boolean;
    },
  ) => boolean | Promise<boolean>;
  onCoinsSynced?: (newBalance: number) => void;
  onOpenWallet?: () => void;
  onOpenUserProfile?: (user: SocialUser) => void;
  onOpenChat?: (user: SocialUser) => void;
  onSendDirectMessage?: (thr: ChatThread, text: string) => Promise<void> | void;
  onSendDirectImage?: (thr: ChatThread, file: File) => Promise<void> | void;
  onSendDirectVoice?: (thr: ChatThread, blob: Blob, mimeType: string, durationSec: number) => Promise<void> | void;
  onMarkDmThreadRead?: (threadId: string) => void;
  onMarkNotificationRead?: (notifId: string) => void;
  onToggleFollow?: (userId: string) => void;
  onBlockUser?: (user: SocialUser) => void;
  onToast: (msg: string) => void;
  sharedLiveSeats?: Record<number, RoomSeatDoc>;
  sharedMyMuted?: boolean;
  onSharedMutedChange?: (muted: boolean) => void;
  sharedActiveSpeakerIds?: Set<string>;
  sharedUnlockAudio?: () => Promise<void>;
  sharedEnableMic?: () => Promise<boolean>;
  sharedRetryVoice?: () => void;
  sharedDisconnectVoice?: () => Promise<void>;
  sharedVoiceStatus?: string;
  sharedMicError?: 'denied' | 'not_found' | 'other' | null;
  sharedAudioBlocked?: boolean;
  onMinimize?: () => void;
  onExit: () => void;
}

const MIC_LAYOUTS: MicLayoutCount[] = [5, 9, 10, 15, 17, 20, 24, 30];
const PK_MODES: PkMode[] = ['1V1 PK', '4V4 PK', '6V6 PK', '9V9 PK'];
const REACTIONS = ['smile', 'heart', 'clap', 'fire', 'star', 'music'];

const toVisualKind = (k?: string): 'svga' | 'video' | 'image' | undefined =>
  k === 'svga' || k === 'video' || k === 'image' ? k : undefined;

export const VoiceRoomScreen: React.FC<VoiceRoomProps> = ({
  roomId = '__default__',
  profile,
  coins,
  isInfiniteCoins = false,
  isOwnerEmail = false,
  roomState,
  users = [],
  dmThreads = [],
  unreadNotificationsCount = 0,
  notifications = [],
  equippedFrame = null,
  equippedWave = null,
  equippedEntry = null,
  equippedBubble = null,
  equippedBanner = null,
  pricingConfig = null,
  onUpdateRoom,
  onPurchaseCustomRoomBackground,
  onAddLog,
  onSendGift,
  onCoinsSynced,
  onOpenWallet,
  onOpenUserProfile,
  onOpenChat,
  onSendDirectMessage,
  onSendDirectImage,
  onSendDirectVoice,
  onMarkDmThreadRead,
  onMarkNotificationRead,
  onToggleFollow,
  onBlockUser,
  onToast,
  sharedLiveSeats,
  sharedMyMuted,
  onSharedMutedChange,
  sharedActiveSpeakerIds,
  sharedUnlockAudio,
  sharedEnableMic,
  sharedRetryVoice,
  sharedDisconnectVoice,
  sharedVoiceStatus,
  sharedMicError,
  sharedAudioBlocked,
  onMinimize,
  onExit,
}) => {
  const activeFrame = isOwnedAssetActive(equippedFrame) ? equippedFrame : null;
  const activeWave = isOwnedAssetActive(equippedWave) ? equippedWave : null;
  const activeEntry = isOwnedAssetActive(equippedEntry) ? equippedEntry : null;
  const activeBubble = isOwnedAssetActive(equippedBubble) ? equippedBubble : null;
  const activeBanner = isOwnedAssetActive(equippedBanner) ? equippedBanner : null;

  // Play entry banner (1.0s in -> 2.6s hold -> 0.6s out = 4.2s, strictly synced with avatar) & animated room entry ONCE per room entry
  const playedEntryForRoomRef = useRef<string | null>(null);
  const [activeBannerDisplay, setActiveBannerDisplay] = useState<{
    key: string;
    banner: OwnedStoreAsset;
  } | null>(null);
  const [bannerMediaReady, setBannerMediaReady] = useState(false);
  const [activeEntryDisplay, setActiveEntryDisplay] = useState<{
    key: string;
    entry: OwnedStoreAsset;
  } | null>(null);

  useEffect(() => {
    if (playedEntryForRoomRef.current === roomId) return;
    playedEntryForRoomRef.current = roomId;

    const timers: number[] = [];

    if (activeBanner) {
      setBannerMediaReady(false);
      setActiveBannerDisplay({ key: `bnr-${roomId}-${Date.now()}`, banner: activeBanner });
      // Fallback safety so banner still glides in smoothly if asset load event is delayed
      timers.push(
        window.setTimeout(() => {
          setBannerMediaReady(true);
        }, 700),
      );
    } else {
      setActiveBannerDisplay(null);
      setBannerMediaReady(false);
    }

    if (activeEntry) {
      setActiveEntryDisplay({ key: `ent-${roomId}-${Date.now()}`, entry: activeEntry });
      const maxEntryMs =
        activeEntry.kind === 'video' ? 16000 : activeEntry.kind === 'svga' ? 10000 : 4500;
      timers.push(
        window.setTimeout(() => {
          setActiveEntryDisplay(null);
        }, maxEntryMs),
      );
    } else {
      setActiveEntryDisplay(null);
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
    // Intentionally keyed ONLY on roomId so state changes never replay entry inside the room
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  // Auto-dismiss entry banner strictly 4.3s AFTER both banner artwork & avatar start sliding together
  useEffect(() => {
    if (!activeBannerDisplay || !bannerMediaReady) return;
    const t = window.setTimeout(() => {
      setActiveBannerDisplay(null);
      setBannerMediaReady(false);
    }, 4350);
    return () => window.clearTimeout(t);
  }, [activeBannerDisplay?.key, bannerMediaReady]);
  const [miniProfileUser, setMiniProfileUser] = useState<SocialUser | null>(null);
  const [chatTab, setChatTab] = useState<'all' | 'chat' | 'gifts'>('all');
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<RoomChatMessage[]>([
    {
      id: 'rc-welcome',
      sender: 'النظام',
      kind: 'system',
      text: `مرحبًا بك في الغرفة ${roomState.roomName || ''}`.trim(),
    },
  ]);

  const openSenderMiniProfile = (senderName: string) => {
    if (senderName === profile.name) return;
    const match = users.find((u) => u.name === senderName || u.name.startsWith(senderName));
    if (match) setMiniProfileUser(match);
  };

  const [localMyMuted, setLocalMyMuted] = useState(false);
  const myMuted = sharedMyMuted !== undefined ? sharedMyMuted : localMyMuted;
  const setMyMuted = useCallback(
    (next: boolean) => {
      if (onSharedMutedChange) {
        onSharedMutedChange(next);
      } else {
        setLocalMyMuted(next);
      }
    },
    [onSharedMutedChange],
  );
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [showToolsDrawer, setShowToolsDrawer] = useState(false);
  const [showMicLayoutSheet, setShowMicLayoutSheet] = useState(false);
  const [pendingLayout, setPendingLayout] = useState<MicLayoutCount | null>(null);
  const [showMicAppearanceSheet, setShowMicAppearanceSheet] = useState(false);
  const [showPkSheet, setShowPkSheet] = useState(false);
  const [showLockModal, setShowLockModal] = useState(false);
  const [pinDraft, setPinDraft] = useState(roomState.lockPin || '');
  const [showGiftTray, setShowGiftTray] = useState(false);
  const [showReactionTray, setShowReactionTray] = useState(false);
  const [showMusicSheet, setShowMusicSheet] = useState(false);
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [showExitMenu, setShowExitMenu] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('محتوى غير لائق داخل الغرفة');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [roomSubPage, setRoomSubPage] = useState<'menu' | 'name' | 'topic' | 'admins' | 'logs' | 'banned' | null>(null);
  const [nameDraft, setNameDraft] = useState(roomState.roomName);
  const [topicDraft, setTopicDraft] = useState(roomState.roomTopic);
  const [topicDescDraft, setTopicDescDraft] = useState(roomState.roomTopicDesc);
  const [giftQueue, setGiftQueue] = useState<PlayingGiftItem[]>([]);
  const [activeGift, setActiveGift] = useState<PlayingGiftItem | null>(null);
  const giftTimerRef = useRef<number | null>(null);
  const localBroadcastIdsRef = useRef<Set<string>>(new Set());
  const [selectedGift, setSelectedGift] = useState<SelectableGift | null>(null);
  const [giftQty, setGiftQty] = useState<1 | 5 | 10>(1);
  const [sendingGift, setSendingGift] = useState(false);

  // Real-time Firestore mic seat occupants (zero fake occupants!)
  const [liveSeats, setLiveSeats] = useState<Record<number, RoomSeatDoc>>({});
  const [selectedRecipientSeats, setSelectedRecipientSeats] = useState<number[]>([]);
  const [allSeatsMode, setAllSeatsMode] = useState<boolean>(false);

  // In-room Messages overlay (read & reply to DMs without leaving the Voice Room!)
  const [inRoomMessagesView, setInRoomMessagesView] = useState<
    null | 'list' | { type: 'chat'; threadId: string; peerDraft?: SocialUser } | { type: 'system'; kind: 'system' | 'team' }
  >(null);
  const [inRoomDmMessages, setInRoomDmMessages] = useState<FirestoreDmMessage[]>([]);

  // Paid custom room background state (24h = 3,000 coins | 7 days = 20,000 coins)
  const [selectedPaidBgPlan, setSelectedPaidBgPlan] = useState<PaidRoomBgPlanId>('24h');
  const [uploadingPaidBg, setUploadingPaidBg] = useState(false);
  const [bgNowTick, setBgNowTick] = useState(() => Date.now());
  const paidRoomBgInputRef = useRef<HTMLInputElement>(null);

  const totalUnreadDmCount = dmThreads.reduce((sum, t) => sum + (t.unread || 0), 0);
  const totalInRoomMessagesBadge = totalUnreadDmCount + unreadNotificationsCount;

  // Live subscription to active DM thread opened inside the in-room Messages overlay
  const activeInRoomThreadId =
    inRoomMessagesView && typeof inRoomMessagesView === 'object' && inRoomMessagesView.type === 'chat'
      ? inRoomMessagesView.threadId
      : null;

  useEffect(() => {
    if (!activeInRoomThreadId) {
      setInRoomDmMessages([]);
      return;
    }
    onMarkDmThreadRead?.(activeInRoomThreadId);
    const unsub = subscribeDmMessages(activeInRoomThreadId, (msgs) => {
      setInRoomDmMessages(msgs);
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInRoomThreadId]);

  // Automatic expiration watcher for paid custom room background ONLY (reverts to default Lion background, never touches roomCover)
  useEffect(() => {
    const expiresAt = roomState.roomBackgroundExpiresAt;
    if (!expiresAt || expiresAt <= 0) return;

    const checkExpiry = () => {
      const now = Date.now();
      setBgNowTick(now);
      if (now >= expiresAt) {
        onUpdateRoom({ roomBackground: APP_IMAGES.lionRoomBg, roomBackgroundExpiresAt: 0 });
        onAddLog('انتهت مدة خلفية الروم المدفوعة وتمت العودة تلقائياً لخلفية الأسد الافتراضية');
        onToast('انتهت مدة خلفية الروم المدفوعة وعادت الغرفة تلقائياً إلى خلفية الأسد');
      }
    };

    checkExpiry();
    const timer = window.setInterval(checkExpiry, 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomState.roomBackgroundExpiresAt]);

  // Lucky Gifts config, real winners feed & interactive flight overlay
  const [luckyConfig, setLuckyConfig] = useState<LuckyGiftConfig>({
    enabled: true,
    winRatePercent: 25,
    prices: createDefaultLuckyPrices(),
    updatedAt: '',
  });
  const [luckyWinners, setLuckyWinners] = useState<LuckyWinnerDoc[]>([]);
  const [luckyFlights, setLuckyFlights] = useState<LuckyFlightEvent[]>([]);
  const [luckyWinBanner, setLuckyWinBanner] = useState<LuckyWinBannerEvent | null>(null);
  const winBannerTimerRef = useRef<number | null>(null);

  // Zero-lag COMBO state, haptic rapid-tap & optimistic FIFO send queue
  interface ComboSessionState {
    gift: SelectableGift;
    qty: 1 | 5 | 10;
    recipients: LuckyRecipientSnapshot[];
    recipientLabel: string;
    allOccupiedSelected: boolean;
    unitPrice: number;
    totalCoinsPerTap: number;
    count: number;
    tapTick: number;
  }
  interface ComboQueueJob {
    id: string;
    gift: SelectableGift;
    qty: 1 | 5 | 10;
    recipients: LuckyRecipientSnapshot[];
    recipientLabel: string;
    unitPrice: number;
    totalCoins: number;
    tapNumber: number;
  }
  const [comboSession, setComboSession] = useState<ComboSessionState | null>(null);
  const [showLowBalanceModal, setShowLowBalanceModal] = useState(false);
  const confirmedCoinsRef = useRef<number>(coins);
  const pendingCostRef = useRef<number>(0);
  const comboQueueRef = useRef<ComboQueueJob[]>([]);
  const queueRunningRef = useRef<boolean>(false);
  const comboAbortedRef = useRef<boolean>(false);
  const comboSeqRef = useRef<number>(0);
  const comboMetaRef = useRef<{ key: string; tapCount: number; giftTotal: number }>({
    key: '',
    tapCount: 0,
    giftTotal: 0,
  });

  useEffect(() => {
    if (!queueRunningRef.current && pendingCostRef.current === 0) {
      confirmedCoinsRef.current = coins;
    }
  }, [coins]);

  const pushLuckyFlight = useCallback((ev: LuckyFlightEvent) => {
    setLuckyFlights((prev) => [...prev.slice(-13), ev]);
  }, []);

  const removeLuckyFlight = useCallback((key: string) => {
    setLuckyFlights((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const showWinBannerPop = useCallback((banner: LuckyWinBannerEvent) => {
    if (winBannerTimerRef.current !== null) {
      window.clearTimeout(winBannerTimerRef.current);
    }
    setLuckyWinBanner(banner);
    winBannerTimerRef.current = window.setTimeout(() => {
      setLuckyWinBanner(null);
      winBannerTimerRef.current = null;
    }, 2200);
  }, []);

  const [showRoomBgSheet, setShowRoomBgSheet] = useState(false);
  const [roomBgItems, setRoomBgItems] = useState<WessalStorageItem[]>([]);
  const [roomBgStatus, setRoomBgStatus] = useState<'idle' | 'loading' | 'ok' | 'empty' | 'unauthorized' | 'error'>('idle');
  const [giftTrayTab, setGiftTrayTab] = useState<'default' | 'lucky_system' | GiftCategoryId>('default');
  const initialCachedGifts = getCachedWessalGiftsSync();
  const [storageLegendaryGifts, setStorageLegendaryGifts] = useState<WessalStorageItem[]>(
    () => initialCachedGifts?.legendaryItems ?? [],
  );
  const [storageGiftCategories, setStorageGiftCategories] = useState<Record<GiftCategoryId, WessalStorageItem[]>>(
    () =>
      initialCachedGifts?.categories ?? {
        legendary: [],
        countries: [],
        custom: [],
        girls: [],
        love: [],
        lucky: [],
        occasions: [],
        normal: [],
      },
  );
  const [storageGiftStatus, setStorageGiftStatus] = useState<'idle' | 'loading' | 'ok' | 'empty' | 'unauthorized' | 'error'>(
    () => (initialCachedGifts && initialCachedGifts.status === 'ok' ? 'ok' : 'idle'),
  );
  const [storageGiftError, setStorageGiftError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const roomCoverInputRef = useRef<HTMLInputElement>(null);

  const activeGiftRef = useRef<PlayingGiftItem | null>(null);
  activeGiftRef.current = activeGift;

  const enqueueGiftPlayback = useCallback((item: PlayingGiftItem) => {
    if (!activeGiftRef.current) {
      activeGiftRef.current = item;
      setActiveGift(item);
      return;
    }
    setGiftQueue((prev) => [...prev.slice(-10), item]);
  }, []);

  const finishActiveGift = () => {
    if (giftTimerRef.current !== null) {
      window.clearTimeout(giftTimerRef.current);
      giftTimerRef.current = null;
    }
    activeGiftRef.current = null;
    setActiveGift(null);
  };

  // Warm-preload selected gift video & companion audio while user browses the gift tray
  useEffect(() => {
    if (!showGiftTray || !selectedGift) return;
    if (selectedGift.kind === 'video' && selectedGift.url) {
      preloadGiftMedia(selectedGift.url, selectedGift.audioUrl);
    } else if (selectedGift.audioUrl) {
      preloadGiftMedia(undefined, selectedGift.audioUrl);
    }
  }, [showGiftTray, selectedGift]);

  useEffect(() => {
    if (activeGift || giftQueue.length === 0) return;
    const [next, ...rest] = giftQueue;
    setGiftQueue(rest);
    activeGiftRef.current = next;
    setActiveGift(next);
  }, [activeGift, giftQueue]);

  useEffect(() => {
    if (!activeGift) return;
    if (giftTimerRef.current !== null) {
      window.clearTimeout(giftTimerRef.current);
    }

    // For video gifts, AlphaVideoPlayer tightly locks companion audio to the exact video frame clock.
    // Only play standalone companion audio here for SVGA / image gifts that have no video element.
    let companionAudio: HTMLAudioElement | null = null;
    if (!activeGift.videoUrl && activeGift.audioUrl && roomState.giftSounds) {
      try {
        companionAudio = new Audio(activeGift.audioUrl);
        companionAudio.volume = 1;
        void companionAudio.play().catch(() => {});
      } catch {
        companionAudio = null;
      }
    }

    // Safety max duration so queued gifts never get stuck
    const maxMs = activeGift.videoUrl
      ? 25000
      : activeGift.svgaUrl
        ? 8000
        : activeGift.imageUrl
          ? 4500
          : 2800;
    giftTimerRef.current = window.setTimeout(() => {
      activeGiftRef.current = null;
      setActiveGift(null);
      giftTimerRef.current = null;
    }, maxMs);
    return () => {
      if (giftTimerRef.current !== null) {
        window.clearTimeout(giftTimerRef.current);
        giftTimerRef.current = null;
      }
      if (companionAudio) {
        try {
          companionAudio.pause();
          companionAudio.currentTime = 0;
        } catch {
          // ignore
        }
      }
    };
  }, [activeGift, roomState.giftSounds]);

  // Subscribe to real-time gift events sent by other participants in this room
  useEffect(() => {
    if (!roomId || roomId === '__default__') return;
    return subscribeRoomGiftEvents(roomId, (ev) => {
      if (localBroadcastIdsRef.current.has(ev.id)) return;
      if (ev.senderUid === profile.id) return;
      setMessages((prev) => [
        ...prev.slice(-100),
        {
          id: `rev-${ev.id}`,
          sender: ev.senderName,
          senderUid: ev.senderUid,
          senderAvatar: ev.senderAvatar,
          kind: 'gift',
          text: `أرسل ${ev.giftName}${ev.quantity > 1 ? ` ×${ev.quantity}` : ''}${ev.recipientName ? ` إلى ${ev.recipientName}` : ' إلى الغرفة'} (${ev.totalCoins.toLocaleString('en-US')} كونز)`,
          giftId: ev.giftId,
          createdAtMs: ev.createdAt?.toMillis?.() ?? Date.now(),
        },
      ]);
      if (roomState.giftEffects) {
        if (ev.isLucky && ev.luckyGiftId) {
          pushLuckyFlight({
            key: `rev-lky-${ev.id}`,
            giftId: ev.luckyGiftId,
            giftName: ev.giftName,
            senderName: ev.senderName,
            quantity: ev.quantity || 1,
            targetSeats: Array.isArray(ev.recipientSeats) ? ev.recipientSeats : [],
            isWin: Boolean(ev.isWin),
            multiplier: Number(ev.multiplier || 0),
            prizeCoins: Number(ev.prizeCoins || 0),
            mode: 'cinematic',
          });
        } else {
          enqueueGiftPlayback({
            key: `rev-${ev.id}`,
            id: ev.giftId,
            name: ev.giftName,
            senderName: ev.senderName,
            senderAvatar: ev.senderAvatar,
            recipientName: ev.recipientName,
            quantity: ev.quantity || 1,
            videoUrl: ev.videoUrl,
            svgaUrl: ev.svgaUrl,
            imageUrl: ev.imageUrl,
          });
        }
      }
    });
  }, [roomId, profile.id, roomState.giftEffects]);

  // Live subscription to real mic seat occupants in Firestore (reuse App-level listener when provided)
  const isFirestoreRoom = Boolean(roomId && roomId !== '__default__');
  const effectiveLiveSeats = sharedLiveSeats !== undefined ? sharedLiveSeats : liveSeats;
  useEffect(() => {
    if (!isFirestoreRoom) {
      setLiveSeats({});
      return;
    }
    if (profile.id && roomId === profile.id) {
      void ensurePersonalRoomInFirestore(roomId, {
        uid: profile.id,
        name: profile.name,
        accountId: profile.accountId,
        country: profile.country,
        title: roomState.roomName,
        coverUrl: roomState.roomCover,
      });
    }
    if (sharedLiveSeats !== undefined) return;
    return subscribeRoomSeats(roomId, setLiveSeats);
  }, [roomId, isFirestoreRoom, profile.id, sharedLiveSeats]);

  // Real-time room viewers (/rooms/{roomId}/members), synced doc, chat messages, mic requests, blacklist & per-room gift support credits
  const [liveRoomDoc, setLiveRoomDoc] = useState<VoiceRoomDoc | null>(null);
  const [roomMembers, setRoomMembers] = useState<RoomMemberDoc[]>([]);
  const [roomGiftCredits, setRoomGiftCredits] = useState<GiftCreditLeaderboardRow[]>([]);
  const [firestoreMessages, setFirestoreMessages] = useState<RoomChatMessageDoc[]>([]);
  const [micRequests, setMicRequests] = useState<RoomMicRequestDoc[]>([]);
  const [roomBannedUsers, setRoomBannedUsers] = useState<RoomBannedUserDoc[]>([]);
  const [showMicRequestsDrawer, setShowMicRequestsDrawer] = useState(false);
  const [supportClockMs, setSupportClockMs] = useState<number>(() => Date.now());
  const [showRoomTrophyModal, setShowRoomTrophyModal] = useState(false);
  const [showRoomViewersModal, setShowRoomViewersModal] = useState(false);
  const sentJoinForRoomRef = useRef<string | null>(null);
  const seenPendingReqIdsRef = useRef<Set<string>>(new Set());
  const handledMyReqStatusRef = useRef<string>('');
  const ejectedSelfRef = useRef<boolean>(false);
  const seatBusyRef = useRef<boolean>(false);
  const roomEnteredAtMsRef = useRef<number>(Date.now());
  const initialMsgSnapshotDoneRef = useRef<boolean>(false);
  const preExistingMsgIdsRef = useRef<Set<string>>(new Set());

  // Tick every 15s so disconnected viewers drop promptly & weekly mic support rolls over at Friday 00:00 AST
  useEffect(() => {
    const id = window.setInterval(() => setSupportClockMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const fridayWeekWindow = useMemo(
    () => getFridayWeeklySupportWindow(supportClockMs),
    [supportClockMs],
  );

  useEffect(() => {
    setLiveRoomDoc(null);
    setRoomMembers([]);
    setRoomGiftCredits([]);
    setFirestoreMessages([]);
    setMicRequests([]);
    setRoomBannedUsers([]);
    seenPendingReqIdsRef.current.clear();
    handledMyReqStatusRef.current = '';
    ejectedSelfRef.current = false;
    roomEnteredAtMsRef.current = Date.now();
    initialMsgSnapshotDoneRef.current = false;
    preExistingMsgIdsRef.current.clear();
    sentJoinForRoomRef.current = null;
    if (!isFirestoreRoom) {
      return;
    }
    const unsubRoom = subscribeRoomDoc(roomId, setLiveRoomDoc);
    const unsubMembers = subscribeRoomMembers(roomId, setRoomMembers);
    const unsubCredits = subscribeRoomGiftCredits(roomId, setRoomGiftCredits);
    const baselineTimer = window.setTimeout(() => {
      initialMsgSnapshotDoneRef.current = true;
    }, 4_000);
    const unsubMessages = subscribeRoomMessages(roomId, (incoming) => {
      if (!initialMsgSnapshotDoneRef.current) {
        const hasResolvedMsg = incoming.some((msg) => typeof msg.createdAt?.toMillis?.() === 'number');
        if (hasResolvedMsg) {
          for (const msg of incoming) {
            const tsMs = msg.createdAt?.toMillis?.();
            const isMyFreshJoin =
              msg.type === 'join' &&
              msg.senderUid === profile.id &&
              (typeof tsMs !== 'number' || tsMs >= roomEnteredAtMsRef.current - 5_000);
            if (!isMyFreshJoin && typeof tsMs === 'number') {
              preExistingMsgIdsRef.current.add(msg.id);
            }
          }
          initialMsgSnapshotDoneRef.current = true;
          window.clearTimeout(baselineTimer);
        }
      }
      setFirestoreMessages(incoming);
    });
    const unsubMicReqs = subscribeRoomMicRequests(roomId, setMicRequests);
    const unsubBanned = subscribeRoomBannedUsers(roomId, setRoomBannedUsers);
    return () => {
      window.clearTimeout(baselineTimer);
      unsubRoom();
      unsubMembers();
      unsubCredits();
      unsubMessages();
      unsubMicReqs();
      unsubBanned();
    };
  }, [roomId, isFirestoreRoom]);

  const roomHostId = liveRoomDoc?.hostId || roomState.hostId || (roomId === profile.id ? profile.id : '');
  const roomModerators = useMemo(() => liveRoomDoc?.moderators ?? [], [liveRoomDoc?.moderators]);
  const isHost = Boolean(profile.id && (roomHostId === profile.id || roomId === profile.id));
  const isModerator = Boolean(profile.id && roomModerators.includes(profile.id));
  const isHostOrMod = isHost || isModerator || Boolean(isOwnerEmail);
  const effectiveLockedSeats = liveRoomDoc?.lockedSeats ?? roomState.lockedSeats;
  const effectiveTextChatEnabled = liveRoomDoc?.textChatEnabled ?? roomState.textChatEnabled;
  const pendingMicRequests = useMemo(
    () => micRequests.filter((r) => r.status === 'pending'),
    [micRequests],
  );
  const myMicRequest = useMemo(
    () => micRequests.find((r) => r.uid === profile.id) ?? null,
    [micRequests, profile.id],
  );

  // Announce join once per room session in synced Firestore chat so everyone sees who entered
  useEffect(() => {
    if (!isFirestoreRoom || !profile.id || !profile.name?.trim() || sentJoinForRoomRef.current === roomId) return;
    sentJoinForRoomRef.current = roomId;
    void sendRoomMessageInFirestore({
      roomId,
      senderUid: profile.id,
      senderAccountId: profile.accountId,
      senderName: profile.name,
      senderAvatar: profile.avatar,
      senderVipTier: profile.vipTier,
      senderRole: isHost ? 'host' : isModerator ? 'mod' : 'guest',
      text: 'انضم إلى الغرفة الآن',
      type: 'join',
    });
  }, [isFirestoreRoom, roomId, profile.id, profile.accountId, profile.name, profile.avatar, profile.vipTier, isHost, isModerator]);

  // Notify host/mods immediately when a new guest requests a mic seat
  useEffect(() => {
    if (!isHostOrMod) return;
    pendingMicRequests.forEach((req) => {
      const key = `${req.uid}:${req.seatNum}:${req.updatedAt?.toMillis?.() ?? 0}`;
      if (!seenPendingReqIdsRef.current.has(key)) {
        seenPendingReqIdsRef.current.add(key);
        onToast(`طلب مايك جديد من ${req.name} على الميكروفون (${req.seatNum})`);
      }
    });
  }, [isHostOrMod, pendingMicRequests, onToast]);

  // Notify guest immediately when host/mod approves or rejects their mic request
  useEffect(() => {
    if (!isFirestoreRoom || !myMicRequest || myMicRequest.status === 'pending') return;
    const key = `${myMicRequest.status}:${myMicRequest.updatedAt?.toMillis?.() ?? 0}`;
    if (handledMyReqStatusRef.current === key) return;
    handledMyReqStatusRef.current = key;
    if (myMicRequest.status === 'approved') {
      onToast(`تم قبول طلبك! أنت الآن على الميكروفون (${myMicRequest.seatNum})`);
      void cancelMicRequestInFirestore(roomId, profile.id);
    } else if (myMicRequest.status === 'rejected') {
      onToast('تم رفض طلبك للصعود إلى الميكروفون');
      void cancelMicRequestInFirestore(roomId, profile.id);
    }
  }, [isFirestoreRoom, myMicRequest, roomId, profile.id, onToast]);

  // Live subscription to Lucky Gifts config & real winners log
  useEffect(() => {
    let active = true;
    fetchLuckyConfig()
      .then((res) => {
        if (!active) return;
        setLuckyConfig(res.config);
      })
      .catch(() => {});
    const unsubCfg = subscribeLuckyGiftConfigFirestore((cfg) => {
      if (cfg && active) setLuckyConfig(cfg);
    });
    const unsubWin = subscribeLuckyWinners((rows) => {
      if (active) setLuckyWinners(rows);
    });
    return () => {
      active = false;
      unsubCfg();
      unsubWin();
    };
  }, []);

  const loadStorageRoomBgs = async () => {
    setRoomBgStatus('loading');
    const res = await fetchWessalRoomBackgrounds();
    setRoomBgItems(res.items.filter((i) => i.kind === 'image'));
    setRoomBgStatus(res.status);
  };

  const loadStorageRoomGifts = async (force = false) => {
    setStorageGiftError(null);
    if (!force) {
      const cached = await loadCachedWessalGifts();
      if (cached && cached.status === 'ok') {
        setStorageLegendaryGifts(cached.legendaryItems);
        setStorageGiftCategories(cached.categories);
        setStorageGiftStatus('ok');
      } else {
        setStorageGiftStatus('loading');
      }
    } else {
      setStorageGiftStatus('loading');
    }
    const res = await fetchWessalGifts(force);
    if (res.status === 'ok' || storageLegendaryGifts.length === 0) {
      setStorageLegendaryGifts(res.legendaryItems);
      setStorageGiftCategories(res.categories);
      setStorageGiftError(res.errorMessage || null);
      setStorageGiftStatus(res.status);
    }
  };

  useEffect(() => {
    if (showRoomBgSheet && roomBgStatus === 'idle') {
      void loadStorageRoomBgs();
    }
  }, [showRoomBgSheet, roomBgStatus]);

  // Hydrate immediately from encrypted cache & silently sync fresh gifts on room mount
  useEffect(() => {
    void loadStorageRoomGifts(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRoomCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onToast('جارٍ رفع صورة الغرفة إلى Firebase...');
    try {
      const downloadUrl = await uploadUserImageToStorage(
        'rooms',
        roomId || profile.id || 'room',
        file,
        1280
      );
      // صورة الغرفة فقط — لا تغيّر خلفية المايكات أبداً
      onUpdateRoom({ roomCover: downloadUrl });
      onAddLog('تحديث صورة الغرفة وحفظها في Firebase');
      onToast('تم رفع وحفظ صورة الغرفة في Firebase بنجاح');
    } catch (err) {
      console.error('Room cover upload failed:', err);
      onToast('تعذر رفع صورة الغرفة إلى Firebase Storage — تأكد من السماح بالرفع داخل lamtna_uploads/');
    }
  };

  const handlePaidCustomRoomBgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingPaidBg) return;

    const plan = PAID_ROOM_BG_PLANS[selectedPaidBgPlan];
    if (!isInfiniteCoins && coins < plan.costCoins) {
      setShowLowBalanceModal(true);
      onToast(
        `رصيدك غير كافٍ — تحتاج إلى ${plan.costCoins.toLocaleString('en-US')} كوينز لخلفية ${plan.label}`,
      );
      return;
    }

    setUploadingPaidBg(true);
    try {
      const downloadUrl = await uploadUserImageToStorage(
        'rooms',
        `${roomId || profile.id || 'room'}_bg`,
        file,
        1280,
      );
      if (!isInfiniteCoins && onPurchaseCustomRoomBackground) {
        const paid = await onPurchaseCustomRoomBackground(plan.costCoins, plan.label);
        if (!paid) {
          setUploadingPaidBg(false);
          return;
        }
      }
      const expiresAt = Date.now() + plan.durationMs;
      setBgNowTick(Date.now());
      // خلفية المايكات فقط — لا تغيّر صورة الغرفة (roomCover) أبداً
      onUpdateRoom({ roomBackground: downloadUrl, roomBackgroundExpiresAt: expiresAt });
      onAddLog(
        isInfiniteCoins
          ? `تفعيل خلفية روم مخصصة للمالك (${plan.label})`
          : `تفعيل خلفية روم مخصصة لمدة ${plan.label} مقابل ${plan.costCoins.toLocaleString('en-US')} كوينز`,
      );
      setShowRoomBgSheet(false);
      onToast(
        isInfiniteCoins
          ? `تم تفعيل خلفية الروم خلف المايكات بنجاح (${plan.label})`
          : `تم تفعيل خلفية الروم الخاصة لمدة ${plan.label} (-${plan.costCoins.toLocaleString('en-US')} كوينز)`,
      );
    } catch (err) {
      console.error('Paid room background upload failed:', err);
      onToast('تعذر رفع خلفية الروم الخاصة — حاول مرة أخرى');
    } finally {
      setUploadingPaidBg(false);
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Effective mic occupants strictly reflect real Firebase accounts in Firestore rooms
  const effectiveSeats: Record<
    number,
    {
      uid?: string;
      accountId?: string;
      name: string;
      avatar: string;
      muted: boolean;
      reaction?: string;
      frameUrl?: string;
      frameKind?: 'svga' | 'video' | 'image';
      waveUrl?: string;
      waveKind?: 'svga' | 'video' | 'image';
    }
  > = isFirestoreRoom
    ? Object.fromEntries(
        Object.entries(effectiveLiveSeats).map(([k, seat]) => [
          Number(k),
          {
            uid: seat.uid,
            accountId: seat.accountId,
            name: seat.name,
            avatar: seat.avatar || '',
            muted: seat.muted,
            reaction: seat.reaction || undefined,
            frameUrl: seat.frameUrl || undefined,
            frameKind: seat.frameKind,
            waveUrl: seat.waveUrl || undefined,
            waveKind: seat.waveKind,
          },
        ]),
      )
    : roomState.seatOccupants;

  const realRoomViewers = useMemo(
    () =>
      mergeRealRoomViewers({
        members: roomMembers,
        seats: effectiveSeats,
        users,
        currentProfile: profile,
        nowMs: supportClockMs,
      }),
    [roomMembers, effectiveSeats, users, profile, supportClockMs],
  );

  const roomTotalSupportCoins = useMemo(
    () => roomGiftCredits.reduce((acc, row) => acc + row.diamondsAwarded, 0),
    [roomGiftCredits],
  );

  // Real weekly support coins per user INSIDE THIS ROOM ONLY (sent + received real coin gifts in this room since Friday 00:00 AST, no double-count on self-gifts)
  const weeklySupportByUid = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const row of roomGiftCredits) {
      if (row.roomId !== roomId) continue;
      if (row.createdAtMs < fridayWeekWindow.startMs || row.createdAtMs >= fridayWeekWindow.endMs) {
        continue;
      }
      const coins = Math.max(0, Math.floor(row.diamondsAwarded || 0));
      if (coins <= 0) continue;
      if (row.recipientUid) {
        totals[row.recipientUid] = (totals[row.recipientUid] || 0) + coins;
      }
      if (row.senderUid && row.senderUid !== row.recipientUid) {
        totals[row.senderUid] = (totals[row.senderUid] || 0) + coins;
      }
    }
    return totals;
  }, [roomGiftCredits, roomId, fridayWeekWindow.startMs, fridayWeekWindow.endMs]);

  const occupiedMicRecipients: LuckyRecipientSnapshot[] = Object.entries(effectiveSeats)
    .map(([seatKey, occ]) => ({
      seatNum: Number(seatKey),
      uid: occ.uid || '',
      accountId: occ.accountId,
      name: occ.name,
      avatar: occ.avatar || undefined,
    }))
    .filter((r) => Boolean(r.uid) && r.seatNum >= 1 && r.seatNum <= roomState.micLayout)
    .sort((a, b) => a.seatNum - b.seatNum);

  // Keep selected recipients strictly in sync with currently occupied real mic seats
  useEffect(() => {
    const validSet = new Set(occupiedMicRecipients.map((r) => r.seatNum));
    setSelectedRecipientSeats((prev) => {
      const pruned = prev.filter((s) => validSet.has(s));
      if (pruned.length === prev.length) return prev;
      return pruned;
    });
  }, [occupiedMicRecipients.map((r) => `${r.seatNum}:${r.uid}`).join('|')]);

  const mySeatNumber = Number(
    Object.entries(effectiveSeats).find(([, occ]) =>
      occ.uid ? occ.uid === profile.id : occ.name === profile.name,
    )?.[0] ?? 0,
  );

  // LiveKit real-time voice room connection (reuse App-level persistent session so minimizing never cuts audio!)
  const hasSharedVoice = sharedActiveSpeakerIds !== undefined;
  const localVoice = useLiveKitVoiceRoom({
    roomId,
    displayName: profile.name,
    enabled: !hasSharedVoice && Boolean(roomId && roomId !== '__default__' && profile.id),
    isOnMicSeat: mySeatNumber > 0,
    isMuted: myMuted,
    onNotify: onToast,
  });
  const activeSpeakerIds = hasSharedVoice ? sharedActiveSpeakerIds : localVoice.activeSpeakerIds;
  const unlockAudio = sharedUnlockAudio ?? localVoice.unlockAudio;
  const enableMic = sharedEnableMic ?? localVoice.enableMic;
  const retryVoice = sharedRetryVoice ?? localVoice.retryVoice;
  const disconnectVoice = sharedDisconnectVoice ?? localVoice.disconnectVoice;
  const effectiveVoiceStatus = hasSharedVoice ? sharedVoiceStatus : localVoice.voiceStatus;
  const effectiveMicError = hasSharedVoice ? (sharedMicError ?? null) : localVoice.micError;
  const effectiveAudioBlocked = Boolean(hasSharedVoice ? sharedAudioBlocked : localVoice.audioPlaybackBlocked);

  // Real-time Kick / Blacklist enforcement: eject user immediately if added to /rooms/{roomId}/banned
  useEffect(() => {
    if (!isFirestoreRoom || !profile.id || isHost || isOwnerEmail || ejectedSelfRef.current) return;
    const isMeBanned = roomBannedUsers.some((b) => b.uid === profile.id);
    if (isMeBanned) {
      ejectedSelfRef.current = true;
      void disconnectVoice();
      onToast('تم طردك من الغرفة وإضافتك إلى القائمة السوداء');
      onExit();
    }
  }, [isFirestoreRoom, profile.id, isHost, isOwnerEmail, roomBannedUsers, disconnectVoice, onToast, onExit]);

  // Keep live Firestore mic seat in sync when user equips/unequips Frame or Voice Wave (avoid overwriting with transient empty values)
  const seatVisualSyncedRef = useRef<string>('');
  useEffect(() => {
    if (!isFirestoreRoom || mySeatNumber <= 0) return;
    const currentSeat = effectiveSeats[mySeatNumber];
    if (!currentSeat || currentSeat.uid !== profile.id) return;
    const fUrl = activeFrame?.url || profile.frameUrl || '';
    const fKind = toVisualKind(activeFrame?.kind) || profile.frameKind;
    const wUrl = activeWave?.url || profile.waveUrl || '';
    const wKind = toVisualKind(activeWave?.kind) || profile.waveKind;
    // Skip redundant writes if the seat already has these exact URLs
    if ((currentSeat.frameUrl || '') === fUrl && (currentSeat.waveUrl || '') === wUrl) return;
    const sig = `${roomId}:${mySeatNumber}:${fUrl}:${wUrl}`;
    if (seatVisualSyncedRef.current === sig) return;
    seatVisualSyncedRef.current = sig;
    void updateRoomSeatStateInFirestore(roomId, mySeatNumber, {
      frameUrl: fUrl,
      ...(fKind ? { frameKind: fKind } : {}),
      waveUrl: wUrl,
      ...(wKind ? { waveKind: wKind } : {}),
    });
  }, [
    isFirestoreRoom,
    roomId,
    mySeatNumber,
    profile.id,
    profile.frameUrl,
    profile.frameKind,
    profile.waveUrl,
    profile.waveKind,
    activeFrame?.url,
    activeFrame?.kind,
    activeWave?.url,
    activeWave?.kind,
    effectiveSeats,
  ]);

  const selectedRecipientsList: LuckyRecipientSnapshot[] = occupiedMicRecipients.filter((r) =>
    selectedRecipientSeats.includes(r.seatNum),
  );
  // "كل المقاعد" ONLY activates when the user explicitly clicks the "كل المقاعد" button — never when manually tapping individual avatars!
  const allOccupiedSelected =
    allSeatsMode &&
    occupiedMicRecipients.length > 0 &&
    selectedRecipientsList.length === occupiedMicRecipients.length;

  useEffect(() => {
    if (occupiedMicRecipients.length === 0 && allSeatsMode) {
      setAllSeatsMode(false);
    }
  }, [occupiedMicRecipients.length, allSeatsMode]);

  const toggleRecipientSeat = (seatNum: number) => {
    setAllSeatsMode(false);
    setSelectedRecipientSeats((prev) =>
      prev.includes(seatNum) ? prev.filter((s) => s !== seatNum) : [...prev, seatNum],
    );
  };

  const toggleAllOccupiedSeats = () => {
    if (occupiedMicRecipients.length === 0) return;
    if (allOccupiedSelected) {
      setAllSeatsMode(false);
      setSelectedRecipientSeats([]);
    } else {
      setAllSeatsMode(true);
      setSelectedRecipientSeats(occupiedMicRecipients.map((r) => r.seatNum));
    }
  };

  // Merge real-time Firestore room chat strictly starting from the moment this user entered the room
  // (new entrants do NOT see old chat history; only new chat, gifts, and join/leave notices after entry).
  const mergedMessages: RoomChatMessage[] = useMemo(() => {
    if (!isFirestoreRoom) return messages;
    const synced: RoomChatMessage[] = firestoreMessages
      .filter((m) => {
        if (preExistingMsgIdsRef.current.has(m.id)) return false;
        const tsMs = m.createdAt?.toMillis?.();
        const isMyFreshJoin =
          m.type === 'join' &&
          m.senderUid === profile.id &&
          (typeof tsMs !== 'number' || tsMs >= roomEnteredAtMsRef.current - 5_000);
        // Hide historical resolved messages before the initial baseline snapshot finishes
        if (!initialMsgSnapshotDoneRef.current && !isMyFreshJoin && typeof tsMs === 'number') {
          return false;
        }
        return true;
      })
      .map((m) => {
        const matched = users.find((u) => u.id === m.senderUid);
        const isMe = m.senderUid === profile.id;
        return {
          id: m.id,
          sender: isMe ? profile.name : matched?.name || m.senderName,
          senderUid: m.senderUid,
          senderAvatar: isMe ? profile.avatar : matched?.avatarSrc || m.senderAvatar || '',
          senderFrameUrl: isMe
            ? activeFrame?.url || profile.frameUrl
            : matched?.frameUrl,
          senderFrameKind: isMe
            ? toVisualKind(activeFrame?.kind) || profile.frameKind
            : matched?.frameKind,
          bubbleUrl: isMe ? activeBubble?.url || profile.bubbleUrl : matched?.bubbleUrl,
          kind: m.type,
          text: m.text,
          vipTier: isMe ? profile.vipTier : matched?.vipTier ?? m.senderVipTier,
          wealthLevel: isMe ? profile.wealthLevel : matched?.wealthLevel,
          createdAtMs: m.createdAt?.toMillis?.() ?? Date.now(),
        };
      });
    const welcome = messages.filter((m) => m.id === 'rc-welcome');
    const syncedGiftSigs = new Set(
      synced
        .filter((s) => s.kind === 'gift')
        .map((s) => `${s.senderUid}|${s.text}`),
    );
    const localGifts = messages.filter(
      (m) => m.kind === 'gift' && !syncedGiftSigs.has(`${m.senderUid || ''}|${m.text}`),
    );
    const sorted = [...synced, ...localGifts].sort(
      (a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0),
    );
    // Keep strictly the SINGLE latest join notice per user so re-entering never spams "دخل دخل دخل"
    const latestJoinIndexByUser = new Map<string, number>();
    sorted.forEach((msg, idx) => {
      if (msg.kind === 'join') {
        const key = msg.senderUid || msg.sender;
        latestJoinIndexByUser.set(key, idx);
      }
    });
    const combined = sorted.filter((msg, idx) => {
      if (msg.kind !== 'join') return true;
      const key = msg.senderUid || msg.sender;
      return latestJoinIndexByUser.get(key) === idx;
    });
    return [...welcome, ...combined];
  }, [
    isFirestoreRoom,
    firestoreMessages,
    messages,
    users,
    profile.id,
    profile.name,
    profile.avatar,
    profile.frameUrl,
    profile.frameKind,
    profile.bubbleUrl,
    profile.vipTier,
    profile.wealthLevel,
    activeFrame?.url,
    activeFrame?.kind,
    activeBubble?.url,
  ]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mergedMessages.length]);

  const visibleMessages = mergedMessages.filter((m) => {
    if (chatTab === 'all') return true;
    if (chatTab === 'chat') return m.kind === 'chat' || m.kind === 'join';
    return m.kind === 'gift' || m.kind === 'system';
  });

  const handleSendMessage = async () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    if (!effectiveTextChatEnabled && !isHostOrMod) {
      onToast('الدردشة الكتابية مغلقة حاليًا من إعدادات الغرفة');
      return;
    }
    setInputText('');
    if (isFirestoreRoom && profile.id) {
      const ok = await sendRoomMessageInFirestore({
        roomId,
        senderUid: profile.id,
        senderAccountId: profile.accountId,
        senderName: profile.name,
        senderAvatar: profile.avatar,
        senderVipTier: profile.vipTier,
        senderRole: isHost ? 'host' : isModerator ? 'mod' : 'guest',
        text: trimmed,
        type: 'chat',
      });
      if (!ok) {
        onToast('تعذر إرسال الرسالة — تحقق من الاتصال أو الصلاحيات');
      }
      return;
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        sender: profile.name,
        senderUid: profile.id,
        senderAvatar: profile.avatar,
        senderFrameUrl: activeFrame?.url || profile.frameUrl,
        senderFrameKind: toVisualKind(activeFrame?.kind) || profile.frameKind,
        bubbleUrl: activeBubble?.url || profile.bubbleUrl,
        kind: 'chat',
        text: trimmed,
        vipTier: profile.vipTier,
        wealthLevel: profile.wealthLevel,
      },
    ]);
  };

  const handleRequestMicSeat = async (seat: number) => {
    if (effectiveLockedSeats.includes(seat)) {
      onToast('هذا الميكروفون مقفل حاليًا');
      setSelectedSeat(null);
      return;
    }
    const existing = effectiveSeats[seat];
    if (existing && existing.uid && existing.uid !== profile.id) {
      onToast(`هذا الميكروفون مشغول حالياً بواسطة ${existing.name}`);
      setSelectedSeat(null);
      return;
    }
    setSelectedSeat(null);
    if (!isFirestoreRoom || !profile.id) return;
    void unlockAudio();
    const res = await requestMicSeatInFirestore({
      roomId,
      uid: profile.id,
      accountId: profile.accountId,
      name: profile.name,
      avatar: profile.avatar,
      vipTier: profile.vipTier,
      frameUrl: activeFrame?.url || profile.frameUrl,
      frameKind: toVisualKind(activeFrame?.kind) || profile.frameKind,
      waveUrl: activeWave?.url || profile.waveUrl,
      waveKind: toVisualKind(activeWave?.kind) || profile.waveKind,
      seatNum: seat,
    });
    if (res.ok) {
      onToast(`تم إرسال طلب الصعود للميكروفون (${seat}) إلى صاحب الغرفة والمشرفين`);
    } else {
      onToast(res.message || 'تعذر إرسال طلب المايك');
    }
  };

  const handleTakeSeat = async (seat: number) => {
    if (effectiveLockedSeats.includes(seat) && !isHostOrMod) {
      onToast('هذا الميكروفون مقفل حاليًا');
      setSelectedSeat(null);
      return;
    }
    const existing = effectiveSeats[seat];
    if (existing && existing.uid && existing.uid !== profile.id) {
      onToast(`هذا الميكروفون مشغول حالياً بواسطة ${existing.name}`);
      setSelectedSeat(null);
      return;
    }
    if (mySeatNumber === seat) {
      setSelectedSeat(null);
      onToast(`أنت بالفعل على الميكروفون ${seat}`);
      return;
    }
    // Guests not already seated must request approval from room owner or moderators
    if (isFirestoreRoom && !isHostOrMod && mySeatNumber <= 0) {
      await handleRequestMicSeat(seat);
      return;
    }

    setSelectedSeat(null);
    void unlockAudio();
    const myFrameUrl = activeFrame?.url || profile.frameUrl;
    const myFrameKind = toVisualKind(activeFrame?.kind) || profile.frameKind;
    const myWaveUrl = activeWave?.url || profile.waveUrl;
    const myWaveKind = toVisualKind(activeWave?.kind) || profile.waveKind;

    if (isFirestoreRoom && profile.id) {
      if (seatBusyRef.current) return;
      seatBusyRef.current = true;
      try {
        const res = await takeRoomSeatInFirestore(roomId, {
          seatNum: seat,
          previousSeatNum:
            mySeatNumber > 0 && effectiveSeats[mySeatNumber]?.uid === profile.id
              ? mySeatNumber
              : undefined,
          uid: profile.id,
          accountId: profile.accountId,
          name: profile.name,
          avatar: profile.avatar,
          muted: myMuted,
          frameUrl: myFrameUrl,
          frameKind: myFrameKind,
          waveUrl: myWaveUrl,
          waveKind: myWaveKind,
          roomMeta: {
            title: roomState.roomName,
            country: profile.country,
          },
        });
        if (!res.ok) {
          onToast(res.message || 'تعذر الجلوس على الميكروفون — تحقق من الاتصال وصلاحيات الغرفة');
          return;
        }
      } finally {
        seatBusyRef.current = false;
      }
    } else {
      const nextOcc = { ...roomState.seatOccupants };
      if (mySeatNumber > 0) delete nextOcc[mySeatNumber];
      nextOcc[seat] = {
        uid: profile.id,
        accountId: profile.accountId,
        name: profile.name,
        avatar: profile.avatar,
        muted: myMuted,
        frameUrl: myFrameUrl,
        frameKind: myFrameKind,
        waveUrl: myWaveUrl,
        waveKind: myWaveKind,
      };
      onUpdateRoom({ seatOccupants: nextOcc });
    }
    onAddLog(`الانتقال إلى مقعد الميكروفون رقم ${seat}`);
    onToast(`أنت الآن على الميكروفون ${seat}`);
  };

  const handleLeaveMySeat = async () => {
    if (mySeatNumber <= 0) {
      setSelectedSeat(null);
      return;
    }
    const seatToLeave = mySeatNumber;
    setSelectedSeat(null);
    if (isFirestoreRoom) {
      await leaveRoomSeatInFirestore(roomId, seatToLeave);
    } else {
      const nextOcc = { ...roomState.seatOccupants };
      delete nextOcc[seatToLeave];
      onUpdateRoom({ seatOccupants: nextOcc });
    }
    onAddLog(`مغادرة مقعد الميكروفون رقم ${seatToLeave}`);
    onToast('تم النزول من الميكروفون');
  };

  const handleTakedownUserFromMic = async (targetSeat: number, targetUid: string, targetName: string) => {
    if (!isHostOrMod) {
      onToast('هذه الصلاحية لصاحب الغرفة أو المشرفين فقط');
      return;
    }
    setSelectedSeat(null);
    if (isFirestoreRoom) {
      const ok = await removeUserFromMicSeatInFirestore(roomId, targetUid, targetSeat);
      if (!ok) {
        onToast('تعذر تنزيل المستخدم من المايك');
        return;
      }
      void sendRoomMessageInFirestore({
        roomId,
        senderUid: profile.id,
        senderName: profile.name,
        text: `تم تنزيل ${targetName} من الميكروفون إلى المشاهدة`,
        type: 'system',
      });
    } else {
      const nextOcc = { ...roomState.seatOccupants };
      delete nextOcc[targetSeat];
      onUpdateRoom({ seatOccupants: nextOcc });
    }
    onAddLog(`تنزيل ${targetName} من الميكروفون رقم ${targetSeat}`);
    onToast(`تم تنزيل ${targetName} من المايك إلى المشاهدة`);
  };

  const handleKickUserFromRoom = async (target: {
    uid: string;
    name: string;
    accountId?: string;
    avatar?: string;
  }) => {
    if (!isHostOrMod) {
      onToast('صلاحية الطرد لصاحب الغرفة أو المشرفين فقط');
      return;
    }
    if (target.uid === roomHostId || target.uid === profile.id) {
      onToast('لا يمكن طرد صاحب الغرفة');
      return;
    }
    setSelectedSeat(null);
    setMiniProfileUser(null);
    if (isFirestoreRoom) {
      const res = await kickAndBlacklistUserFromRoomInFirestore({
        roomId,
        targetUid: target.uid,
        targetAccountId: target.accountId,
        targetName: target.name,
        targetAvatar: target.avatar,
        bannedByUid: profile.id,
        bannedByName: profile.name,
        reason: 'طرد من الغرفة إلى القائمة السوداء',
      });
      if (!res.ok) {
        onToast(res.message || 'تعذر طرد المستخدم من الغرفة');
        return;
      }
      void sendRoomMessageInFirestore({
        roomId,
        senderUid: profile.id,
        senderName: profile.name,
        text: `تم طرد ${target.name} من الغرفة وإضافته إلى القائمة السوداء`,
        type: 'system',
      });
    }
    const matchedUser = users.find((u) => u.id === target.uid);
    if (onBlockUser && matchedUser) {
      onBlockUser(matchedUser);
    }
    onAddLog(`طرد ${target.name} وإضافته إلى القائمة السوداء`);
    onToast(`تم طرد ${target.name} وإضافته إلى القائمة السوداء للغرفة`);
  };

  const handleToggleModerator = async (targetUid: string, targetName: string) => {
    if (!isHost && !isOwnerEmail) {
      onToast('تعيين المشرفين لصاحب الغرفة فقط');
      return;
    }
    if (!isFirestoreRoom || !targetUid || targetUid === roomHostId) return;
    const res = await toggleRoomModeratorInFirestore(roomId, targetUid, roomModerators);
    if (res.ok) {
      onToast(res.isNowMod ? `تم تعيين ${targetName} مشرفاً في الغرفة` : `تمت إزالة إشراف ${targetName}`);
      void sendRoomMessageInFirestore({
        roomId,
        senderUid: profile.id,
        senderName: profile.name,
        text: res.isNowMod
          ? `تم تعيين ${targetName} مشرفاً في الغرفة`
          : `تمت إزالة صلاحية الإشراف عن ${targetName}`,
        type: 'system',
      });
    } else {
      onToast('تعذر تحديث صلاحية الإشراف');
    }
  };

  const handleApproveMicRequest = async (req: RoomMicRequestDoc) => {
    if (!isHostOrMod || !isFirestoreRoom) return;
    // Find requested seat or first available unlocked seat
    let targetSeat = req.seatNum;
    if (effectiveSeats[targetSeat] && effectiveSeats[targetSeat].uid !== req.uid) {
      const freeSeat = Array.from({ length: roomState.micLayout }, (_, i) => i + 1).find(
        (s) => !effectiveSeats[s] && !effectiveLockedSeats.includes(s),
      );
      if (!freeSeat) {
        onToast('جميع الميكروفونات مشغولة حالياً');
        return;
      }
      targetSeat = freeSeat;
    }
    const res = await approveMicRequestInFirestore({
      roomId,
      request: req,
      reviewerUid: profile.id,
      reviewerName: profile.name,
      targetSeatNum: targetSeat,
    });
    if (res.ok) {
      onToast(`تم قبول ${req.name} على الميكروفون (${targetSeat})`);
      void sendRoomMessageInFirestore({
        roomId,
        senderUid: profile.id,
        senderName: profile.name,
        text: `تمت الموافقة على صعود ${req.name} إلى الميكروفون (${targetSeat})`,
        type: 'system',
      });
    } else {
      onToast(res.message || 'تعذر قبول الطلب');
    }
  };

  const handleRejectMicRequest = async (req: RoomMicRequestDoc) => {
    if (!isHostOrMod || !isFirestoreRoom) return;
    const ok = await rejectMicRequestInFirestore({
      roomId,
      requesterUid: req.uid,
      reviewerUid: profile.id,
      reviewerName: profile.name,
    });
    if (ok) {
      onToast(`تم رفض طلب ${req.name}`);
    }
  };

  const handleToggleSeatLock = (seat: number) => {
    if (!isHostOrMod) {
      onToast('قفل وفتح الميكروفون لصاحب الغرفة أو المشرفين فقط');
      setSelectedSeat(null);
      return;
    }
    const isLocked = effectiveLockedSeats.includes(seat);
    const nextLocked = isLocked
      ? effectiveLockedSeats.filter((s) => s !== seat)
      : [...effectiveLockedSeats, seat];
    onUpdateRoom({ lockedSeats: nextLocked });
    onAddLog(isLocked ? `فتح قفل الميكروفون رقم ${seat}` : `قفل الميكروفون رقم ${seat}`);
    setSelectedSeat(null);
    onToast(isLocked ? 'تم فتح الميكروفون' : 'تم قفل الميكروفون');
  };

  const handleConfirmLayout = () => {
    if (!pendingLayout) return;
    if (isFirestoreRoom) {
      // Only remove seats exceeding the new layout; real seats <= pendingLayout remain live
      Object.keys(liveSeats).forEach((k) => {
        const num = Number(k);
        if (num > pendingLayout && liveSeats[num]?.uid === profile.id) {
          void leaveRoomSeatInFirestore(roomId, num);
        }
      });
      onUpdateRoom({ micLayout: pendingLayout });
    } else {
      const nextOcc: RoomSettingsState['seatOccupants'] = {};
      if (roomState.seatOccupants[1]) nextOcc[1] = roomState.seatOccupants[1];
      onUpdateRoom({ micLayout: pendingLayout, seatOccupants: nextOcc });
    }
    onAddLog(`ضبط عدد مواقف الميكروفون على ${pendingLayout}`);
    setPendingLayout(null);
    setShowMicLayoutSheet(false);
    onToast(`تم تغيير وضع المايك إلى ${pendingLayout} Mic`);
  };

  const handleSelectAppearance = (appearance: MicAppearance) => {
    onUpdateRoom({ micAppearance: appearance });
    onAddLog(
      `تغيير مظهر الميكروفون إلى ${appearance === 'sofa' ? 'أريكة' : appearance === 'mic' ? 'مايك ذهبي' : 'تاج'}`
    );
    setShowMicAppearanceSheet(false);
    onToast('تم تحديث مظهر الميكروفونات');
  };

  const handleSavePin = () => {
    if (pinDraft.length === 4) {
      onUpdateRoom({ isLocked: true, lockPin: pinDraft });
      onAddLog('قفل الغرفة بكلمة مرور');
      setShowLockModal(false);
      onToast('تم قفل الغرفة بنجاح');
    } else {
      onUpdateRoom({ isLocked: false, lockPin: '' });
      onAddLog('فتح الغرفة للجميع');
      setShowLockModal(false);
      onToast('تم فتح قفل الغرفة');
    }
  };

  const syncDisplayedCoins = useCallback(() => {
    const next = Math.max(0, confirmedCoinsRef.current - pendingCostRef.current);
    onCoinsSynced?.(next);
  }, [onCoinsSynced]);

  const abortComboForInsufficientCoins = useCallback(
    (realBalance?: number) => {
      comboAbortedRef.current = true;
      comboQueueRef.current = [];
      pendingCostRef.current = 0;
      if (typeof realBalance === 'number' && Number.isFinite(realBalance)) {
        confirmedCoinsRef.current = Math.max(0, realBalance);
      }
      onCoinsSynced?.(Math.max(0, confirmedCoinsRef.current));
      comboMetaRef.current = { key: '', tapCount: 0, giftTotal: 0 };
      setComboSession(null);
      triggerLightHaptic([35, 35, 35]);
      setShowLowBalanceModal(true);
    },
    [onCoinsSynced],
  );

  const processComboQueue = useCallback(async () => {
    if (queueRunningRef.current) return;
    queueRunningRef.current = true;
    try {
      while (comboQueueRef.current.length > 0 && !comboAbortedRef.current) {
        const job = comboQueueRef.current.shift();
        if (!job) break;
        const recipientCount = job.recipients.length;
        const recipientNames = job.recipients.map((r) => r.name);
        const recipientUids = job.recipients.map((r) => r.uid);
        const recipientSeats = job.recipients.map((r) => r.seatNum);

        if (job.gift.kind === 'lucky' && job.gift.luckyGiftId) {
          const apiRes = await executeServerLuckyDraw({
            requestId: job.id,
            roomId: roomId || 'room_default',
            giftId: job.gift.luckyGiftId,
            quantity: job.qty,
            recipients: job.recipients,
            senderName: profile.name,
            senderAvatar: profile.avatar,
          });

          if (!apiRes.ok || !apiRes.draw) {
            if (apiRes.endpointMissing) {
              // Standalone LiveKit VPS has no /api/lucky/draw route — execute as a real atomic Firestore gift
              // so coins, recipient diamonds, Room Cup, Leaderboards, chat, and room animations ALL sync live!
              const ok = await Promise.resolve(
                onSendGift(job.gift.id, job.gift.name, job.unitPrice * recipientCount, {
                  quantity: job.qty,
                  categoryLabel: 'هدايا الحظ',
                  roomId: roomId || 'room_default',
                  unitPrice: job.unitPrice,
                  recipients: job.recipients.map((r) => ({ uid: r.uid, name: r.name })),
                  optimisticDeducted: true,
                }),
              );
              pendingCostRef.current = Math.max(0, pendingCostRef.current - job.totalCoins);
              if (!ok && !isInfiniteCoins) {
                syncDisplayedCoins();
                continue;
              }
              if (!isInfiniteCoins) {
                confirmedCoinsRef.current = Math.max(0, confirmedCoinsRef.current - job.totalCoins);
                syncDisplayedCoins();
              }
              if (job.tapNumber === 1) {
                setMessages((prev) => [
                  ...prev.slice(-100),
                  {
                    id: `g-lky-${job.id}`,
                    sender: profile.name,
                    senderUid: profile.id,
                    senderAvatar: profile.avatar,
                    kind: 'gift',
                    text: `أرسل ${job.gift.name}${job.qty > 1 ? ` ×${job.qty}` : ''} إلى ${job.recipientLabel} (-${job.totalCoins.toLocaleString('en-US')} كونز)`,
                    giftId: job.gift.id,
                    wealthLevel: profile.wealthLevel,
                    createdAtMs: Date.now(),
                  },
                ]);
                onToast(
                  `تم إرسال ${job.gift.name}${job.qty > 1 ? ` ×${job.qty}` : ''} (-${job.totalCoins.toLocaleString('en-US')} كونز)`,
                );
              }
              if (isFirestoreRoom && profile.id) {
                if (job.tapNumber === 1) {
                  void sendRoomMessageInFirestore({
                    roomId,
                    senderUid: profile.id,
                    senderAccountId: profile.accountId,
                    senderName: profile.name,
                    senderAvatar: profile.avatar,
                    senderVipTier: profile.vipTier,
                    senderRole: isHost ? 'host' : isModerator ? 'mod' : 'guest',
                    type: 'gift',
                    text: `أرسل ${job.gift.name}${job.qty > 1 ? ` ×${job.qty}` : ''} إلى ${job.recipientLabel}`,
                  });
                }
                void broadcastRoomGiftEvent(roomId, {
                  senderUid: profile.id,
                  senderName: profile.name,
                  senderAvatar: profile.avatar,
                  recipientName: job.recipientLabel,
                  recipientUids,
                  recipientNames,
                  recipientSeats,
                  giftId: job.gift.id,
                  giftName: job.gift.name,
                  categoryLabel: 'هدايا الحظ',
                  quantity: job.qty,
                  unitPrice: job.unitPrice,
                  totalCoins: job.totalCoins,
                  isLucky: true,
                  luckyGiftId: job.gift.luckyGiftId,
                  isWin: false,
                  multiplier: 0,
                  prizeCoins: 0,
                }).then((evId) => {
                  if (evId) {
                    localBroadcastIdsRef.current.add(evId);
                  } else {
                    onToast('تعذر بث عرض الهدية لباقي الغرفة — تأكد من الاتصال');
                  }
                });
              }
              continue;
            }
            pendingCostRef.current = Math.max(0, pendingCostRef.current - job.totalCoins);
            syncDisplayedCoins();
            onToast(apiRes.error || 'تعذر تنفيذ السحب على الخادم حالياً');
            continue;
          }

          const draw = apiRes.draw;
          const settlement = await settleLuckyDrawInFirestore(draw, {
            isOwnerInfinite: isInfiniteCoins,
          });
          if (!settlement.ok) {
            if (settlement.reason === 'insufficient' && !isInfiniteCoins) {
              abortComboForInsufficientCoins(settlement.balance);
              return;
            }
            pendingCostRef.current = Math.max(0, pendingCostRef.current - job.totalCoins);
            syncDisplayedCoins();
            onToast(settlement.message);
            continue;
          }

          // Release reserved cost and lock in authoritative confirmed balance
          pendingCostRef.current = Math.max(0, pendingCostRef.current - job.totalCoins);
          if (!isInfiniteCoins) {
            confirmedCoinsRef.current = settlement.newBalance;
            syncDisplayedCoins();
          }

          if (draw.isWin) {
            triggerLightHaptic([25, 30, 35], { sound: roomState.giftSounds, isWin: true });
            showWinBannerPop({
              key: `win-${draw.drawId}`,
              senderName: profile.name,
              giftName: draw.giftName,
              multiplier: draw.multiplier,
              prizeCoins: draw.prizeCoins,
            });
            setMessages((prev) => [
              ...prev.slice(-100),
              {
                id: `g-lky-${draw.drawId}`,
                sender: profile.name,
                senderUid: profile.id,
                senderAvatar: profile.avatar,
                kind: 'gift',
                text: `فاز بمضاعف ×${draw.multiplier} من ${draw.giftName} (+${draw.prizeCoins.toLocaleString('en-US')} كونز)!`,
                giftId: draw.giftId,
                wealthLevel: profile.wealthLevel,
                createdAtMs: Date.now(),
              },
            ]);
          } else if (job.tapNumber === 1) {
            setMessages((prev) => [
              ...prev.slice(-100),
              {
                id: `g-lky-${draw.drawId}`,
                sender: profile.name,
                senderUid: profile.id,
                senderAvatar: profile.avatar,
                kind: 'gift',
                text: `أرسل ${draw.giftName}${job.qty > 1 ? ` ×${job.qty}` : ''} إلى ${job.recipientLabel}`,
                giftId: draw.giftId,
                wealthLevel: profile.wealthLevel,
                createdAtMs: Date.now(),
              },
            ]);
          }

          if (isFirestoreRoom && profile.id) {
            if (draw.isWin || job.tapNumber === 1) {
              void sendRoomMessageInFirestore({
                roomId,
                senderUid: profile.id,
                senderAccountId: profile.accountId,
                senderName: profile.name,
                senderAvatar: profile.avatar,
                senderVipTier: profile.vipTier,
                senderRole: isHost ? 'host' : isModerator ? 'mod' : 'guest',
                type: 'gift',
                text: draw.isWin
                  ? `فاز بمضاعف ×${draw.multiplier} من ${draw.giftName} (+${draw.prizeCoins.toLocaleString('en-US')} كونز)!`
                  : `أرسل ${draw.giftName}${job.qty > 1 ? ` ×${job.qty}` : ''} إلى ${job.recipientLabel}`,
              });
            }
            void broadcastRoomGiftEvent(roomId, {
              senderUid: profile.id,
              senderName: profile.name,
              senderAvatar: profile.avatar,
              recipientName: job.recipientLabel,
              recipientUids,
              recipientNames,
              recipientSeats,
              giftId: draw.giftId,
              giftName: draw.giftName,
              categoryLabel: 'هدايا الحظ',
              quantity: job.qty,
              unitPrice: draw.unitPrice,
              totalCoins: draw.totalCost,
              isLucky: true,
              luckyGiftId: draw.giftId,
              isWin: draw.isWin,
              multiplier: draw.multiplier,
              prizeCoins: draw.prizeCoins,
              drawId: draw.drawId,
            }).then((evId) => {
              if (evId) {
                localBroadcastIdsRef.current.add(evId);
              } else {
                onToast('تعذر بث عرض الهدية لباقي الغرفة — تأكد من الاتصال');
              }
            });
          }
        } else {
          const ok = await Promise.resolve(
            onSendGift(job.gift.id, job.gift.name, job.unitPrice * recipientCount, {
              quantity: job.qty,
              categoryLabel: job.gift.categoryLabel,
              roomId: roomId || 'room_default',
              unitPrice: job.unitPrice,
              recipients: job.recipients.map((r) => ({ uid: r.uid, name: r.name })),
              optimisticDeducted: true,
            }),
          );
          if (!ok && !isInfiniteCoins) {
            pendingCostRef.current = Math.max(0, pendingCostRef.current - job.totalCoins);
            syncDisplayedCoins();
            continue;
          }
          pendingCostRef.current = Math.max(0, pendingCostRef.current - job.totalCoins);
          if (!isInfiniteCoins) {
            confirmedCoinsRef.current = Math.max(0, confirmedCoinsRef.current - job.totalCoins);
            syncDisplayedCoins();
          }

          const videoUrl = job.gift.kind === 'video' ? job.gift.url : undefined;
          const svgaUrl = job.gift.kind === 'svga' ? job.gift.url : undefined;
          const imageUrl = job.gift.kind === 'image' ? job.gift.url : undefined;

          if (isFirestoreRoom && profile.id) {
            if (job.tapNumber === 1) {
              void sendRoomMessageInFirestore({
                roomId,
                senderUid: profile.id,
                senderAccountId: profile.accountId,
                senderName: profile.name,
                senderAvatar: profile.avatar,
                senderVipTier: profile.vipTier,
                senderRole: isHost ? 'host' : isModerator ? 'mod' : 'guest',
                type: 'gift',
                text: `أرسل ${job.gift.name}${job.qty > 1 ? ` ×${job.qty}` : ''} إلى ${job.recipientLabel}`,
              });
            }
            void broadcastRoomGiftEvent(roomId, {
              senderUid: profile.id,
              senderName: profile.name,
              senderAvatar: profile.avatar,
              recipientName: job.recipientLabel,
              recipientUids,
              recipientNames,
              recipientSeats,
              giftId: job.gift.id,
              giftName: job.gift.name,
              categoryLabel: job.gift.categoryLabel,
              quantity: job.qty,
              unitPrice: job.unitPrice,
              totalCoins: job.totalCoins,
              videoUrl,
              svgaUrl,
              imageUrl,
            }).then((evId) => {
              if (evId) {
                localBroadcastIdsRef.current.add(evId);
              } else {
                onToast('تعذر بث عرض الهدية لباقي الغرفة — تأكد من الاتصال');
              }
            });
          }
        }
      }
    } finally {
      queueRunningRef.current = false;
      if (comboQueueRef.current.length > 0 && !comboAbortedRef.current) {
        void processComboQueue();
      } else {
        comboAbortedRef.current = false;
      }
    }
  }, [
    abortComboForInsufficientCoins,
    isFirestoreRoom,
    onSendGift,
    onToast,
    profile.avatar,
    profile.id,
    profile.name,
    profile.wealthLevel,
    roomId,
    roomState.giftSounds,
    showWinBannerPop,
    syncDisplayedCoins,
  ]);

  const enqueueInstantGiftTap = useCallback(
    (
      session: {
        gift: SelectableGift;
        qty: 1 | 5 | 10;
        recipients: LuckyRecipientSnapshot[];
        recipientLabel: string;
        allOccupiedSelected: boolean;
        unitPrice: number;
        totalCoinsPerTap: number;
      },
      origin?: { x: number; y: number },
      skipHaptic = false,
    ) => {
      // Check optimistic balance immediately (owners with infinite coins bypass balance limit)
      if (!isInfiniteCoins) {
        const available = confirmedCoinsRef.current - pendingCostRef.current;
        if (available < session.totalCoinsPerTap) {
          abortComboForInsufficientCoins(available > 0 ? confirmedCoinsRef.current : undefined);
          return;
        }
      }

      // Unlock mobile Safari audio synchronously inside the user tap gesture!
      if (roomState.giftSounds && session.gift.kind !== 'lucky') {
        unlockGiftAudioGesture(session.gift.audioUrl);
      }

      // 0ms haptic feedback + 0ms optimistic balance deduction + 0ms counter update
      if (!skipHaptic) {
        triggerLightHaptic(25, { sound: roomState.giftSounds });
      }
      comboAbortedRef.current = false;
      if (!isInfiniteCoins) {
        pendingCostRef.current += session.totalCoinsPerTap;
        syncDisplayedCoins();
      }

      const seq = ++comboSeqRef.current;
      const reqId = `lkycmb-${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 7)}`;

      const comboKey = `${session.gift.id}|${session.qty}|${session.recipients
        .map((r) => `${r.seatNum}:${r.uid}`)
        .join('|')}`;
      const sameCombo = comboMetaRef.current.key === comboKey;
      const nextTapCount = sameCombo ? comboMetaRef.current.tapCount + 1 : 1;
      // 1 -> 1,2,3... | 5 -> 5,10,15... | 10 -> 10,20,30...
      const nextCount = sameCombo ? comboMetaRef.current.giftTotal + session.qty : session.qty;
      comboMetaRef.current = { key: comboKey, tapCount: nextTapCount, giftTotal: nextCount };
      const nextTapNumber = nextTapCount;

      setComboSession((prev) => ({
        ...session,
        count: nextCount,
        tapTick: (prev?.tapTick ?? 0) + 1,
      }));

      // 0ms instant animation & chat feedback (never waits for Firestore round-trip!)
      if (session.gift.kind === 'lucky') {
        if (roomState.giftEffects) {
          pushLuckyFlight({
            key: `cmb-fly-${reqId}`,
            giftId: session.gift.id,
            giftName: session.gift.name,
            senderName: profile.name,
            quantity: session.qty,
            targetSeats: session.recipients.map((r) => r.seatNum),
            isWin: false,
            multiplier: 0,
            prizeCoins: 0,
            mode: 'fast_combo',
            startX: origin?.x,
            startY: origin?.y,
            hideWinBanner: true,
          });
        }
      } else if (nextTapNumber === 1 || !activeGiftRef.current) {
        const videoUrl = session.gift.kind === 'video' ? session.gift.url : undefined;
        const svgaUrl = session.gift.kind === 'svga' ? session.gift.url : undefined;
        // Never attach the static card thumbnail as imageUrl for video/SVGA gifts
        const imageUrl = session.gift.kind === 'image' ? session.gift.url : undefined;

        setMessages((prev) => [
          ...prev.slice(-100),
          {
            id: `g-${reqId}`,
            sender: profile.name,
            senderUid: profile.id,
            senderAvatar: profile.avatar,
            kind: 'gift',
            text: `أرسل ${session.gift.name}${session.qty > 1 ? ` ×${session.qty}` : ''} إلى ${session.recipientLabel} (-${session.totalCoinsPerTap.toLocaleString('en-US')} كونز)`,
            giftId: session.gift.id,
            wealthLevel: profile.wealthLevel,
            createdAtMs: Date.now(),
          },
        ]);

        onToast(
          session.qty > 1
            ? `تم إرسال ${session.gift.name} ×${session.qty} (-${session.totalCoinsPerTap.toLocaleString('en-US')} كونز)`
            : `تم إرسال ${session.gift.name} (-${session.totalCoinsPerTap.toLocaleString('en-US')} كونز)`,
        );

        if (roomState.giftEffects) {
          enqueueGiftPlayback({
            key: `loc-${reqId}`,
            id: session.gift.id,
            name: session.gift.name,
            senderName: profile.name,
            senderAvatar: profile.avatar,
            recipientName: session.recipientLabel,
            quantity: session.qty,
            videoUrl,
            svgaUrl,
            imageUrl,
            audioUrl: session.gift.audioUrl,
          });
        }
      }

      // Push into non-blocking background queue (Firestore transaction & room broadcast)
      comboQueueRef.current.push({
        id: reqId,
        gift: session.gift,
        qty: session.qty,
        recipients: session.recipients,
        recipientLabel: session.recipientLabel,
        unitPrice: session.unitPrice,
        totalCoins: session.totalCoinsPerTap,
        tapNumber: nextTapNumber,
      });
      void processComboQueue();
    },
    [
      abortComboForInsufficientCoins,
      enqueueGiftPlayback,
      onToast,
      processComboQueue,
      profile.avatar,
      profile.name,
      profile.wealthLevel,
      pushLuckyFlight,
      roomState.giftEffects,
      roomState.giftSounds,
      syncDisplayedCoins,
    ],
  );

  const handleComboTap = useCallback(
    (origin: { x: number; y: number }) => {
      if (!comboSession) return;
      if (comboSession.gift.kind === 'lucky' && !luckyConfig.enabled) {
        onToast('نظام هدايا الحظ متوقف مؤقتاً من قبل الإدارة');
        setComboSession(null);
        return;
      }
      const liveUnitPrice =
        comboSession.gift.kind === 'lucky' && comboSession.gift.luckyGiftId
          ? luckyConfig.prices[comboSession.gift.luckyGiftId] || comboSession.unitPrice
          : comboSession.unitPrice;
      const totalCoinsPerTap = liveUnitPrice * comboSession.qty * comboSession.recipients.length;
      enqueueInstantGiftTap(
        {
          gift: comboSession.gift,
          qty: comboSession.qty,
          recipients: comboSession.recipients,
          recipientLabel: comboSession.recipientLabel,
          allOccupiedSelected: comboSession.allOccupiedSelected,
          unitPrice: liveUnitPrice,
          totalCoinsPerTap,
        },
        origin,
        true,
      );
    },
    [comboSession, enqueueInstantGiftTap, luckyConfig.enabled, luckyConfig.prices, onToast],
  );

  const handleComboExpire = useCallback(() => {
    comboMetaRef.current = { key: '', tapCount: 0, giftTotal: 0 };
    setComboSession(null);
  }, []);

  const executeSendSelectedGift = (giftToSend: SelectableGift, qty: 1 | 5 | 10 = giftQty) => {
    if (sendingGift) return;

    // Require real selected mic occupants (zero fake targets!)
    if (selectedRecipientsList.length === 0) {
      onToast(
        occupiedMicRecipients.length === 0
          ? 'لا يوجد مستخدمون على المايكات حالياً لإرسال الهدية إليهم'
          : 'اختر مستلماً واحداً على الأقل من صور أصحاب المايكات بالأعلى',
      );
      return;
    }

    if (giftToSend.kind === 'lucky' && !luckyConfig.enabled) {
      onToast('نظام هدايا الحظ متوقف مؤقتاً من قبل الإدارة');
      return;
    }

    const recipientCount = selectedRecipientsList.length;
    const recipientNames = selectedRecipientsList.map((r) => r.name);
    const recipientLabel = allOccupiedSelected
      ? `كل المقاعد (${recipientCount})`
      : recipientNames.join('، ');
    const effectiveUnitPrice =
      giftToSend.kind === 'lucky' && giftToSend.luckyGiftId
        ? luckyConfig.prices[giftToSend.luckyGiftId] || giftToSend.unitPrice
        : giftToSend.unitPrice;
    const totalCoins = effectiveUnitPrice * qty * recipientCount;

    const available = confirmedCoinsRef.current - pendingCostRef.current;
    if (available < totalCoins) {
      triggerLightHaptic([35, 35, 35]);
      setShowLowBalanceModal(true);
      return;
    }

    // Close gift tray IMMEDIATELY and pop up luxury COMBO button for rapid tapping!
    setShowGiftTray(false);
    setSendingGift(false);

    enqueueInstantGiftTap({
      gift: giftToSend,
      qty,
      recipients: [...selectedRecipientsList],
      recipientLabel,
      allOccupiedSelected,
      unitPrice: effectiveUnitPrice,
      totalCoinsPerTap: totalCoins,
    });
  };

  const handlePreviewGiftInRoom = (gift: SelectableGift) => {
    if (roomState.giftSounds) {
      unlockGiftAudioGesture(gift.audioUrl);
    }
    setShowGiftTray(false);
    enqueueGiftPlayback({
      key: `prev-${Date.now()}`,
      id: gift.id,
      name: gift.name,
      senderName: profile.name,
      senderAvatar: profile.avatar,
      quantity: 1,
      videoUrl: gift.kind === 'video' ? gift.url : undefined,
      svgaUrl: gift.kind === 'svga' ? gift.url : undefined,
      imageUrl: gift.kind === 'image' ? gift.url : gift.previewUrl,
      audioUrl: gift.audioUrl,
      isPreview: true,
    });
  };

  const handleTriggerReaction = (kind: string) => {
    const targetSeat = mySeatNumber;
    if (targetSeat <= 0) {
      setShowReactionTray(false);
      onToast('اجلس على أحد المايكات أولاً لاستخدام التفاعلات');
      return;
    }
    if (isFirestoreRoom) {
      void updateRoomSeatStateInFirestore(roomId, targetSeat, { reaction: kind });
      window.setTimeout(() => {
        void updateRoomSeatStateInFirestore(roomId, targetSeat, { reaction: null });
      }, 2200);
    } else {
      const occ = roomState.seatOccupants[targetSeat];
      if (occ) {
        const nextOcc = { ...roomState.seatOccupants, [targetSeat]: { ...occ, reaction: kind } };
        onUpdateRoom({ seatOccupants: nextOcc });
        window.setTimeout(() => {
          onUpdateRoom({
            seatOccupants: {
              ...nextOcc,
              [targetSeat]: { ...occ, reaction: undefined },
            },
          });
        }, 2200);
      }
    }
    setShowReactionTray(false);
  };

  const seatsCount = roomState.micLayout;
  const gridColsClass =
    seatsCount <= 5
      ? 'grid-cols-5'
      : seatsCount <= 10
      ? 'grid-cols-5'
      : seatsCount <= 15
      ? 'grid-cols-5'
      : seatsCount <= 20
      ? 'grid-cols-5'
      : 'grid-cols-6';

  const activeRoomBackground =
    !roomState.roomBackground || roomState.roomBackground === LEGACY_PLAIN_ROOM_BG
      ? APP_IMAGES.lionRoomBg
      : roomState.roomBackground;
  const hasCustomRoomBackground = Boolean(
    activeRoomBackground && activeRoomBackground !== APP_IMAGES.lionRoomBg,
  );
  const hasActivePaidBg = Boolean(
    roomState.roomBackgroundExpiresAt && roomState.roomBackgroundExpiresAt > bgNowTick,
  );

  return (
    <div className="fixed inset-0 sm:relative sm:h-full max-h-[100dvh] w-full max-w-full overflow-hidden flex flex-col bg-[#120624]">
      <input
        ref={roomCoverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleRoomCoverFile}
      />
      <input
        ref={paidRoomBgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePaidCustomRoomBgFile}
      />
      {/* Theater Stage Backdrop — uses roomBackground ONLY (completely separate from roomCover photo) */}
      <div className="fixed inset-0 z-0 pointer-events-none bg-[#120624]">
        <RoyalImage
          key={activeRoomBackground}
          src={activeRoomBackground}
          alt="خلفية الغرفة الصوتية تحت المايكات"
          className="w-full h-full object-cover object-center"
        />
        {/* Transparent across the entire mic stage so roomBackground shows vividly under every mic */}
        <div
          className={`absolute inset-0 bg-gradient-to-b ${
            hasCustomRoomBackground
              ? 'from-black/20 via-transparent to-black/50'
              : 'from-[#140729]/25 via-transparent to-[#0D051C]/60'
          }`}
        />
      </div>

      {/* Equipped Entry Banner: Avatar + Banner locked together (1.0s Right->Center, 2.6s Hold, 0.6s Left Exit) */}
      {activeBannerDisplay && (
        <div
          key={activeBannerDisplay.key}
          className="fixed inset-x-0 top-16 sm:top-20 z-[60] pointer-events-none flex justify-center px-2 overflow-hidden"
        >
          <div
            dir="ltr"
            className={
              bannerMediaReady
                ? 'animate-entry-banner-rtl relative inline-block select-none'
                : 'relative inline-block select-none opacity-0 translate-x-[115vw]'
            }
          >
            {activeBannerDisplay.banner.kind === 'svga' ? (
              <div className="w-[310px] sm:w-[360px] h-[78px] sm:h-[88px]">
                <SvgaPlayer
                  url={activeBannerDisplay.banner.url}
                  alt={activeBannerDisplay.banner.name}
                  hideLoader
                  onReady={() => setBannerMediaReady(true)}
                  className="w-full h-full"
                />
              </div>
            ) : (
              <img
                src={activeBannerDisplay.banner.url}
                alt={activeBannerDisplay.banner.name}
                referrerPolicy="no-referrer"
                onLoad={() => setBannerMediaReady(true)}
                onError={() => setBannerMediaReady(true)}
                className="block h-[78px] sm:h-[88px] w-auto max-w-[92vw] object-contain drop-shadow-[0_6px_22px_rgba(255,215,0,0.45)]"
              />
            )}

            {/* User Profile Photo seated strictly inside the banner's circular medallion */}
            <div
              className="absolute z-10 rounded-full overflow-hidden border border-[#FFE066]/75 bg-gradient-to-br from-purple-700 to-indigo-950 flex items-center justify-center shadow-[0_0_10px_rgba(255,215,0,0.45)]"
              style={{
                left: '15.5%',
                top: '50%',
                height: '58%',
                aspectRatio: '1 / 1',
                transform: 'translate(-50%, -50%)',
              }}
            >
              {profile.avatar ? (
                <RoyalImage
                  src={profile.avatar}
                  alt={profile.name}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <span className="text-xs sm:text-sm font-extrabold text-white">
                  {(profile.name[0] || 'م').toUpperCase()}
                </span>
              )}
            </div>

            {/* User Name & Entry Message seated strictly inside the banner's ribbon bar */}
            <div
              dir="rtl"
              className="absolute z-20 flex flex-col items-center justify-center text-center px-2 overflow-hidden"
              style={{
                left: '30%',
                right: '10%',
                top: '50%',
                transform: 'translateY(-50%)',
              }}
            >
              <p className="w-full text-xs sm:text-sm font-extrabold text-[#FFF7CC] truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] leading-tight">
                {profile.name}
              </p>
              <p className="w-full text-[10px] sm:text-[11px] font-bold text-amber-100/95 truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] leading-tight mt-0.5">
                دخل إلى الغرفة الآن
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Equipped Play-Once Full-Stage Animated Room Entry (SVGA / Alpha MP4 Video) */}
      {activeEntryDisplay && (
        <div
          key={activeEntryDisplay.key}
          className="fixed inset-0 z-[52] pointer-events-none flex items-center justify-center overflow-hidden"
        >
          {activeEntryDisplay.entry.kind === 'video' ? (
            <div className="w-screen h-screen animate-room-entry-stage">
              <AlphaVideoPlayer
                url={activeEntryDisplay.entry.url}
                alt={activeEntryDisplay.entry.name}
                loop={false}
                muted={!roomState.giftSounds}
                fullScreen
                hideLoader
                maxWidth={720}
                onEnded={() => setActiveEntryDisplay(null)}
                className="w-full h-full"
              />
            </div>
          ) : activeEntryDisplay.entry.kind === 'svga' ? (
            <div className="w-[94vw] max-w-[460px] h-[74vh] animate-room-entry-stage flex items-center justify-center">
              <SvgaPlayer
                url={activeEntryDisplay.entry.url}
                alt={activeEntryDisplay.entry.name}
                loops={1}
                fullResolution
                hideLoader
                onFinished={() => setActiveEntryDisplay(null)}
                className="w-full h-full"
              />
            </div>
          ) : (
            <div className="w-72 h-72 sm:w-80 sm:h-80 animate-room-entry-stage flex items-center justify-center">
              <img
                src={activeEntryDisplay.entry.url}
                alt={activeEntryDisplay.entry.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain drop-shadow-[0_0_28px_rgba(255,215,0,0.55)]"
              />
            </div>
          )}

          {!activeBannerDisplay && (
            <div className="fixed bottom-24 inset-x-0 flex justify-center px-4">
              <span className="px-4 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-[#FFD700]/60 text-xs font-extrabold text-[#FFE066] shadow-[0_0_20px_rgba(255,215,0,0.35)]">
                دخل {profile.name} إلى الغرفة
              </span>
            </div>
          )}
        </div>
      )}

      {/* True Full-Screen Edge-to-Edge Live Gift Playback (MP4 Video with Sound / Transparent Alpha / SVGA) */}
      {activeGift && (
        <div
          key={activeGift.key}
          className="absolute inset-0 w-full h-full z-[70] pointer-events-none flex items-center justify-center overflow-hidden"
        >
          {activeGift.videoUrl ? (
            <div className="absolute inset-0 w-full h-full overflow-hidden">
              <AlphaVideoPlayer
                url={activeGift.videoUrl}
                companionAudioUrl={roomState.giftSounds ? activeGift.audioUrl : undefined}
                alt={activeGift.name}
                loop={false}
                muted={!roomState.giftSounds}
                fullScreen
                hideLoader
                maxWidth={720}
                onEnded={finishActiveGift}
                className="w-full h-full"
              />
            </div>
          ) : activeGift.svgaUrl ? (
            <div className="absolute inset-0 w-full h-full flex items-center justify-center">
              <SvgaPlayer
                url={activeGift.svgaUrl}
                alt={activeGift.name}
                loops={1}
                hideLoader
                onFinished={finishActiveGift}
                className="w-full h-full"
              />
            </div>
          ) : activeGift.imageUrl ? (
            <div className="absolute inset-0 w-full h-full flex items-center justify-center bg-black/30">
              <img
                src={activeGift.imageUrl}
                alt={activeGift.name}
                referrerPolicy="no-referrer"
                className="w-full h-full max-w-[92vw] max-h-[82vh] object-contain drop-shadow-[0_0_32px_rgba(255,215,0,0.5)]"
              />
            </div>
          ) : (
            <div className="animate-gift-rise flex flex-col items-center justify-center">
              <GiftVectorIcon giftId={activeGift.id} className="w-40 h-40 sm:w-48 sm:h-48 drop-shadow-[0_0_35px_rgba(255,215,0,0.65)]" />
            </div>
          )}

          {/* Top-right subtle close button */}
          <button
            type="button"
            onClick={finishActiveGift}
            aria-label="إغلاق العرض"
            className="pointer-events-auto fixed top-5 right-5 z-[80] w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 border border-white/25 backdrop-blur-md flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Compact bottom banner floating cleanly over the lower edge without colliding with COMBO */}
          <div className="pointer-events-auto fixed bottom-3 inset-x-0 z-[80] flex justify-center px-3">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-[#FFD700]/65 shadow-[0_0_24px_rgba(255,215,0,0.35)] max-w-[92vw]">
              {activeGift.senderAvatar && (
                <AvatarCircle
                  src={activeGift.senderAvatar}
                  alt={activeGift.senderName}
                  sizeClass="w-7 h-7"
                  ringClass="border border-[#FFD700]/85"
                />
              )}
              <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                <span className="text-[#FFE066] ml-1">{activeGift.senderName}</span>
                <span className="text-white/90">
                  {activeGift.isPreview ? 'يعاين' : 'أرسل'} {activeGift.name}
                </span>
                {activeGift.recipientName && !activeGift.isPreview && (
                  <span className="text-purple-200 mr-1">← {activeGift.recipientName}</span>
                )}
                {activeGift.quantity > 1 && (
                  <span className="mr-1.5 text-amber-300 font-black tabular-nums">×{activeGift.quantity}</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Multi-Flight Overlapping Lucky Gift Animation */}
      <LuckyGiftFlightOverlay
        events={luckyFlights}
        onRemove={removeLuckyFlight}
        winBanner={luckyWinBanner}
      />

      {/* Luxury Winged Rapid-Tap COMBO Button */}
      <ComboSendButton
        visible={Boolean(comboSession) && !showGiftTray}
        count={comboSession?.count ?? 1}
        tapTick={comboSession?.tapTick ?? 0}
        giftId={comboSession?.gift.id ?? ''}
        giftName={comboSession?.gift.name ?? ''}
        giftKind={comboSession?.gift.kind ?? 'lucky'}
        giftPreviewUrl={
          comboSession?.gift.previewUrl ||
          (comboSession?.gift.kind === 'image' ? comboSession.gift.url : undefined)
        }
        legendaryKey={comboSession?.gift.legendaryKey}
        senderName={profile.name}
        costPerTap={comboSession?.totalCoinsPerTap ?? 0}
        soundEnabled={roomState.giftSounds}
        onTap={handleComboTap}
        onExpire={handleComboExpire}
      />

      {/* Sleek Insufficient Balance Alert Modal (matches reference video) */}
      {showLowBalanceModal && (
        <div
          className="fixed inset-0 z-[85] bg-black/65 backdrop-blur-sm flex items-center justify-center p-6"
          onClick={() => setShowLowBalanceModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-gradient-to-b from-[#23103A] to-[#120620] border border-[#FFD700]/45 p-6 text-center space-y-4 shadow-[0_0_40px_rgba(0,0,0,0.65)]"
          >
            <h3 className="text-base font-extrabold text-[#FFE066]">تذكير</h3>
            <p className="text-sm font-bold text-white/95 leading-relaxed">
              رصيد الحساب غير كافٍ، يرجى إعادة الشحن
            </p>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowLowBalanceModal(false)}
                className="flex-1 h-10 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white/85 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLowBalanceModal(false);
                  if (onOpenWallet) {
                    onOpenWallet();
                  } else {
                    onToast('قم بشحن رصيدك من صفحة المحفظة');
                  }
                }}
                className="flex-1 h-10 rounded-full bg-gradient-to-l from-[#A855F7] to-[#7C3AED] hover:brightness-110 text-xs font-extrabold text-white shadow-[0_0_16px_rgba(168,85,247,0.45)] cursor-pointer"
              >
                إعادة الشحن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Room Top Bar */}
      <header className="relative z-20 max-w-4xl w-full mx-auto px-2.5 sm:px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <AvatarCircle
            src={roomState.roomCover || APP_IMAGES.roomFriends}
            alt={roomState.roomName}
            sizeClass="w-10 h-10"
            ringClass="border border-[#FFD700]/75"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm sm:text-base font-extrabold text-white truncate">
                {roomState.roomName}
              </h1>
              {roomState.isLocked && <Lock className="w-3.5 h-3.5 text-[#FFD700] shrink-0" />}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const copyVal = roomState.roomNumber || roomId;
                  if (!copyVal || copyVal === '__default__') return;
                  navigator.clipboard?.writeText(copyVal).catch(() => {});
                  onToast(`تم نسخ آي دي الغرفة: ${copyVal}`);
                }}
                title="نسخ آي دي الغرفة"
                className="inline-flex items-center gap-1 text-[11px] text-purple-100/90 hover:text-[#FFE066] bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap cursor-pointer transition-colors"
              >
                <span>{roomState.roomTag} · ID:{roomState.roomNumber || '—'}</span>
                <Copy className="w-3 h-3 text-[#FFE066] shrink-0" />
              </button>
              <ClanLevelCard
                level={Math.min(9, Math.max(1, Math.ceil((profile.wealthLevel || 1) / 10)))}
                agencyName={profile.agencyName || 'وكالة لمتنا الرسمية'}
                agencyId={profile.agencyId || 'LMT-001'}
                compact
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowRoomViewersModal(true)}
            aria-label="المتواجدون في الغرفة"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 text-xs font-extrabold text-white tabular-nums cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#FFE066]" />
            <span>{realRoomViewers.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowShareSheet(true)}
            aria-label="مشاركة الغرفة"
            className="w-9 h-9 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-white cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowExitMenu(true)}
            aria-label="خيارات المغادرة أو الحفظ"
            className="w-9 h-9 rounded-full bg-black/45 hover:bg-purple-600/80 flex items-center justify-center text-white cursor-pointer"
          >
            <Power className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Room Support Trophy Bar & Live Mic Requests Queue */}
      <div className="relative z-20 max-w-4xl w-full mx-auto px-4 pb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isHostOrMod && pendingMicRequests.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMicRequestsDrawer(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-l from-amber-500 to-orange-500 hover:brightness-110 border border-amber-200/70 shadow-[0_0_18px_rgba(245,158,11,0.45)] text-xs font-extrabold text-[#1A0C2B] cursor-pointer animate-pulse"
            >
              <Hand className="w-3.5 h-3.5 shrink-0" />
              <span>طلبات المايك ({pendingMicRequests.length})</span>
            </button>
          )}
          {!isHostOrMod && myMicRequest?.status === 'pending' && (
            <button
              type="button"
              onClick={() => {
                void cancelMicRequestInFirestore(roomId, profile.id);
                onToast('تم إلغاء طلب الصعود للمايك');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-700/85 border border-purple-300/50 text-[11px] font-bold text-white cursor-pointer"
            >
              <Hand className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>بانتظار قبول مايك ({myMicRequest.seatNum})</span>
              <X className="w-3 h-3 text-white/75" />
            </button>
          )}
          {effectiveAudioBlocked && (
            <button
              type="button"
              onClick={() => {
                void unlockAudio();
                onToast('تم تفعيل الصوت داخل الغرفة');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/90 hover:bg-amber-400 border border-[#FEF08A] text-[11px] font-extrabold text-[#1A0C2B] shadow-[0_0_16px_rgba(245,158,11,0.55)] cursor-pointer animate-pulse"
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span>اضغط لتفعيل الصوت</span>
            </button>
          )}
          {!effectiveAudioBlocked && effectiveVoiceStatus === 'connected' && effectiveMicError === 'denied' && mySeatNumber > 0 && !myMuted && (
            <button
              type="button"
              onClick={() => {
                void enableMic().then((ok) => {
                  if (ok) onToast('تم تفعيل الميكروفون بنجاح');
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/95 hover:bg-amber-400 border border-[#FEF08A] text-[11px] font-extrabold text-[#1A0C2B] shadow-[0_0_16px_rgba(245,158,11,0.55)] cursor-pointer animate-pulse"
            >
              <Mic className="w-3.5 h-3.5 shrink-0" />
              <span>اضغط لتفعيل المايك</span>
            </button>
          )}
          {!effectiveAudioBlocked && effectiveVoiceStatus === 'error' && (
            <button
              type="button"
              onClick={() => {
                retryVoice();
                onToast('جاري إعادة محاولة الاتصال بالصوت...');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600/85 hover:bg-rose-500 border border-rose-300/60 text-[10.5px] font-extrabold text-white cursor-pointer"
            >
              <MicOff className="w-3 h-3 shrink-0" />
              <span>إعادة اتصال الصوت</span>
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowRoomTrophyModal(true)}
          aria-label="كأس دعم الغرفة وأعلى الداعمين"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-l from-[#3D1766]/90 via-[#250E44]/90 to-[#1A0830]/90 hover:brightness-115 border border-[#FFD700]/55 shadow-[0_0_16px_rgba(255,215,0,0.22)] text-xs font-extrabold text-[#FFE885] tabular-nums cursor-pointer transition-all"
        >
          <Trophy className="w-3.5 h-3.5 text-[#FFD700] shrink-0" />
          <span>{formatCompactScore(roomTotalSupportCoins)}</span>
        </button>
      </div>

      {/* Active PK Banner if Enabled */}
      {roomState.pkMode && (
        <div className="relative z-10 max-w-md w-full mx-auto px-4 my-1">
          <div className="rounded-xl bg-gradient-to-r from-rose-700/85 via-purple-900/90 to-blue-700/85 border border-[#FFD700]/50 px-4 py-1.5 flex items-center justify-between text-xs font-extrabold text-white shadow-lg">
            <span>الفريق الأحمر: 0</span>
            <span className="gold-gradient-text font-luxury-serif">{roomState.pkMode}</span>
            <span>الفريق الأزرق: 0</span>
          </div>
        </div>
      )}

      {/* Mic Seat Grid */}
      <div className="relative z-10 max-w-2xl w-full mx-auto px-3 sm:px-6 pt-1.5 pb-2 shrink-0">
        <div className={`grid ${gridColsClass} gap-x-2 gap-y-2 sm:gap-y-3.5 place-items-center`}>
          {Array.from({ length: seatsCount }, (_, idx) => {
            const seatNum = idx + 1;
            const occ = effectiveSeats[seatNum];
            const isLocked = effectiveLockedSeats.includes(seatNum);
            const isCompact = seatsCount >= 24;
            const isMeOnSeat = Boolean(
              occ && (occ.uid ? occ.uid === profile.id : occ.name === profile.name),
            );
            const matchedUser =
              occ && !isMeOnSeat && occ.uid ? users.find((u) => u.id === occ.uid) : undefined;
            const seatDisplayName = isMeOnSeat
              ? profile.name
              : matchedUser?.name || occ?.name || '';
            const seatAvatarSrc = isMeOnSeat
              ? profile.avatar
              : matchedUser?.avatarSrc || occ?.avatar;
            const seatUid = occ?.uid || (isMeOnSeat ? profile.id : matchedUser?.id || '');
            const seatWeeklySupportCoins = seatUid ? weeklySupportByUid[seatUid] || 0 : 0;
            const seatFrameUrl = isMeOnSeat
              ? activeFrame?.url || profile.frameUrl || undefined
              : matchedUser?.frameUrl || occ?.frameUrl;
            const seatFrameKind = isMeOnSeat
              ? toVisualKind(activeFrame?.kind) || profile.frameKind
              : matchedUser?.frameKind || occ?.frameKind;
            const seatWaveUrl = isMeOnSeat
              ? activeWave?.url || profile.waveUrl || undefined
              : matchedUser?.waveUrl || occ?.waveUrl;
            const seatWaveKind = isMeOnSeat
              ? activeWave?.kind || profile.waveKind || 'image'
              : matchedUser?.waveKind || occ?.waveKind || 'image';
            const isSpeakingNow = Boolean(
              occ && !occ.muted && occ.uid && activeSpeakerIds.has(occ.uid),
            );

            return (
              <button
                key={seatNum}
                type="button"
                data-mic-seat={seatNum}
                onClick={() => setSelectedSeat(seatNum)}
                className="group relative flex flex-col items-center gap-1 focus:outline-none cursor-pointer"
              >
                <div
                  className={`relative rounded-full flex items-center justify-center transition-all ${
                    isCompact ? 'w-11 h-11 sm:w-13 sm:h-13' : 'w-13 h-13 sm:w-16 sm:h-16'
                  } ${
                    occ
                      ? seatFrameUrl
                        ? ''
                        : isSpeakingNow
                          ? 'ring-2 ring-emerald-400 shadow-[0_0_22px_rgba(52,211,153,0.75)]'
                          : 'ring-2 ring-[#FFD700] shadow-[0_0_16px_rgba(255,215,0,0.45)]'
                      : isLocked
                      ? 'bg-transparent border border-rose-300/75 text-rose-300'
                      : 'bg-transparent border border-white/50 hover:border-[#FFD700]/80 text-white/90'
                  }`}
                >
                  {occ ? (
                    <>
                      {/* LiveKit real-time speaking pulse ring */}
                      {isSpeakingNow && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-emerald-400/85 animate-ping z-0"
                        />
                      )}
                      {/* Equipped Animated Voice Wave pulsing smoothly around exact Mic Edge & Avatar */}
                      {seatWaveUrl && (
                        <div
                          className={`pointer-events-none absolute -inset-[44%] z-[5] transition-all duration-300 ${
                            occ.muted
                              ? 'opacity-50'
                              : isSpeakingNow
                                ? 'opacity-100 scale-110'
                                : 'opacity-95'
                          }`}
                        >
                          <VoiceWaveRing
                            url={seatWaveUrl}
                            kind={seatWaveKind}
                            alt={`موجة صوت ${seatDisplayName}`}
                            className="w-full h-full"
                          />
                        </div>
                      )}
                      {/* Avatar + Live Animated Equipped Frame locked 1:1 to this exact Mic Seat */}
                      <AvatarCircle
                        src={seatAvatarSrc}
                        alt={seatDisplayName}
                        initials={(seatDisplayName[0] || 'م').toUpperCase()}
                        frameUrl={seatFrameUrl}
                        frameKind={seatFrameKind}
                        animateFrame
                        sizeClass="w-full h-full"
                        className="relative z-10"
                        ringClass="border-0"
                      />
                      {occ.muted && (
                        <span className="absolute -bottom-0.5 -left-0.5 z-30 w-4 h-4 rounded-full bg-rose-600 flex items-center justify-center text-white shadow">
                          <MicOff className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {occ.reaction && (
                        <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-30 animate-bounce">
                          <ReactionVectorIcon kind={occ.reaction} className="w-7 h-7" />
                        </div>
                      )}
                    </>
                  ) : isLocked ? (
                    <Lock className="w-4 h-4 sm:w-5 sm:h-5" />
                  ) : (
                    <MicSeatIcon variant={roomState.micAppearance} className="w-5 h-5 sm:w-6 sm:h-6" />
                  )}
                </div>
                {occ ? (
                  <div className="flex flex-col items-center justify-center max-w-[82px] leading-tight">
                    <span className="text-[11px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] truncate max-w-[78px]">
                      {seatDisplayName}
                    </span>
                    <div
                      dir="ltr"
                      title="دعم الأسبوع الحقيقي (يتجدد كل يوم جمعة)"
                      className="inline-flex items-center justify-center gap-0.5 mt-0.5 leading-none"
                    >
                      <span
                        className={`${
                          isCompact ? 'text-[9.5px]' : 'text-[10.5px]'
                        } font-bold text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] tabular-nums`}
                      >
                        {formatHeartSupportScore(seatWeeklySupportCoins)}
                      </span>
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className={`${
                          isCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'
                        } shrink-0 drop-shadow-[0_1px_4px_rgba(244,63,94,0.85)]`}
                      >
                        <defs>
                          <linearGradient id={`seatHeartGrad-${seatNum}`} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#FF758F" />
                            <stop offset="55%" stopColor="#FF2E51" />
                            <stop offset="100%" stopColor="#D90429" />
                          </linearGradient>
                        </defs>
                        <path
                          fill={`url(#seatHeartGrad-${seatNum})`}
                          d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                        />
                      </svg>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-center max-w-[82px]">
                    <span className="text-[11px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] tabular-nums truncate">
                      {seatNum}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Chat Feed & Side Widget */}
      <div className="relative z-10 flex-1 flex flex-col max-w-2xl w-full mx-auto px-4 pb-2 min-h-[120px] overflow-hidden">
        <div className="flex items-center gap-5 mb-2 text-xs sm:text-sm font-bold">
          {[
            { id: 'all' as const, label: 'الجميع' },
            { id: 'chat' as const, label: 'الدردشة' },
            { id: 'gifts' as const, label: 'هدايا' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setChatTab(t.id)}
              className={`cursor-pointer pb-1 transition-colors ${
                chatTab === t.id
                  ? 'text-white border-b-2 border-purple-300'
                  : 'text-white/50 hover:text-white/80'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 max-h-56 overflow-y-auto royal-scroll space-y-2 pr-1">
          {visibleMessages.map((msg) => (
            <div key={msg.id} className="flex items-start">
              {msg.kind === 'system' ? (
                <div className="rounded-xl bg-[#2A1454]/85 border border-purple-300/20 px-3 py-2 text-xs sm:text-sm text-purple-100 leading-relaxed max-w-[92%]">
                  <span className="font-bold text-amber-300 ml-1">إشعار:</span>
                  {msg.text}
                </div>
              ) : msg.kind === 'gift' ? (
                <div className="rounded-2xl bg-gradient-to-l from-amber-900/80 via-[#38133D]/85 to-purple-950/80 border border-[#FFD700]/50 px-3 py-2 text-xs sm:text-sm text-amber-100 flex items-center gap-2.5 max-w-[95%] shadow-lg">
                  <AvatarCircle
                    src={msg.senderAvatar || profile.avatar}
                    alt={msg.sender}
                    sizeClass="w-8 h-8"
                    ringClass="border border-[#FFD700]/80"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="font-extrabold text-[#FFE066] ml-1.5">{msg.sender}</span>
                    <span className="text-amber-50">{msg.text}</span>
                  </div>
                  {msg.giftId && <GiftVectorIcon giftId={msg.giftId} className="w-7 h-7 shrink-0" />}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => openSenderMiniProfile(msg.sender)}
                  className={`text-right text-xs sm:text-sm text-white flex items-start gap-2.5 max-w-[94%] cursor-pointer transition-colors ${
                    msg.bubbleUrl
                      ? 'py-1 px-1'
                      : 'rounded-2xl bg-black/50 hover:bg-black/65 backdrop-blur-md border border-white/12 px-3 py-2 shadow-md'
                  }`}
                >
                  <AvatarCircle
                    src={msg.senderAvatar || APP_IMAGES.roomFriends}
                    alt={msg.sender}
                    frameUrl={msg.senderFrameUrl}
                    frameKind={msg.senderFrameKind}
                    sizeClass="w-8 h-8 mt-0.5 shrink-0"
                    ringClass={
                      msg.kind === 'join'
                        ? 'border border-purple-300/75'
                        : 'border border-[#FFD700]/60'
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                      <span className="font-extrabold text-[#FFE066] drop-shadow">{msg.sender}</span>
                      {msg.vipTier && (
                        <VipMiniBadge tier={msg.vipTier} className="scale-75 origin-right -ml-2" />
                      )}
                      {msg.wealthLevel && (
                        <WealthMiniBadge level={msg.wealthLevel} className="scale-80 origin-right" />
                      )}
                    </div>
                    {msg.bubbleUrl ? (
                      <div className="relative inline-block max-w-full min-w-[84px] px-5 py-2.5 mt-0.5">
                        <img
                          src={msg.bubbleUrl}
                          alt="فقاعة دردشة"
                          referrerPolicy="no-referrer"
                          className="pointer-events-none absolute inset-0 w-full h-full object-fill select-none"
                        />
                        <p className="relative z-10 leading-snug text-white font-bold whitespace-pre-wrap break-words drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                          {msg.text}
                        </p>
                      </div>
                    ) : (
                      <p className={`leading-snug whitespace-pre-wrap break-words ${msg.kind === 'join' ? 'text-purple-200/90 font-semibold' : 'text-white/95'}`}>
                        {msg.text}
                      </p>
                    )}
                  </div>
                </button>
              )}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>
      </div>

      {/* Bottom Controls Bar (fitted cleanly for all Android screen widths with safe-area inset) */}
      <div className="relative z-20 max-w-2xl w-full mx-auto px-2.5 sm:px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 w-full min-w-0">
          <div className="flex-1 min-w-0 h-10 sm:h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center px-2.5 sm:px-3 gap-1.5 sm:gap-2 overflow-hidden">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
              placeholder="فلنقل مرحبا..."
              className="flex-1 w-full min-w-0 bg-transparent text-xs sm:text-sm text-white placeholder:text-white/50 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSendMessage}
              aria-label="إرسال"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-purple-600 hover:bg-purple-500 flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              // If user is already seated & unmuted but mic permission was blocked, retry mic activation directly inside the tap gesture
              if (mySeatNumber > 0 && !myMuted && effectiveMicError === 'denied') {
                void enableMic().then((ok) => {
                  if (ok) onToast('تم تفعيل الميكروفون بنجاح');
                });
                return;
              }
              const nextMuted = !myMuted;
              setMyMuted(nextMuted);
              if (!nextMuted && mySeatNumber > 0) {
                void enableMic();
              } else {
                void unlockAudio();
              }
              if (isFirestoreRoom && mySeatNumber > 0) {
                void updateRoomSeatStateInFirestore(roomId, mySeatNumber, { muted: nextMuted });
              }
              onToast(nextMuted ? 'تم كتم الميكروفون' : 'تم تشغيل الميكروفون');
            }}
            aria-label="التحكم بالمايك"
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center border cursor-pointer shrink-0 ${
              myMuted
                ? 'bg-rose-600/80 border-rose-300/60 text-white'
                : effectiveMicError === 'denied' && mySeatNumber > 0
                  ? 'bg-amber-500/85 border-[#FEF08A] text-[#1A0C2B] animate-pulse'
                  : 'bg-black/45 border-white/20 text-white hover:bg-black/65'
            }`}
          >
            {myMuted ? <MicOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Mic className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowReactionTray(true)}
            aria-label="تفاعلات"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 hover:bg-black/65 border border-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <Smile className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowGiftTray(true)}
            aria-label="إرسال هدية"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-[#F59E0B] via-[#D97706] to-[#92400E] border border-[#FEF08A]/70 flex items-center justify-center text-white shadow-[0_0_16px_rgba(245,158,11,0.5)] cursor-pointer shrink-0"
          >
            <Gift className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowToolsDrawer(true)}
            aria-label="إعدادات الغرفة"
            className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 hover:bg-black/65 border border-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <LayoutGrid className="w-4 h-4 sm:w-5 sm:h-5" />
            {totalInRoomMessagesBadge > 0 && (
              <span className="absolute -top-0.5 -left-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums shadow">
                {totalInRoomMessagesBadge > 99 ? '99+' : totalInRoomMessagesBadge}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Seat Action Sheet (with Host/Mod Takedown, Kick->Blacklist, Moderator & Guest Mic Request) */}
      {selectedSeat !== null && (() => {
        const seatOcc = effectiveSeats[selectedSeat];
        const seatLocked = effectiveLockedSeats.includes(selectedSeat);
        const isMeOnSelected = mySeatNumber === selectedSeat;
        const isOtherOnSelected = Boolean(seatOcc && seatOcc.uid && seatOcc.uid !== profile.id);
        const otherMatchedUser = isOtherOnSelected
          ? users.find((u) => u.id === seatOcc?.uid)
          : undefined;
        const otherDisplayName = otherMatchedUser?.name || seatOcc?.name || 'مستخدم';
        const otherAvatarSrc = otherMatchedUser?.avatarSrc || seatOcc?.avatar || '';
        const otherIsHost = Boolean(seatOcc?.uid && seatOcc.uid === roomHostId);
        const otherIsMod = Boolean(seatOcc?.uid && roomModerators.includes(seatOcc.uid));
        const hasPendingOnThisSeat =
          myMicRequest?.status === 'pending' && myMicRequest.seatNum === selectedSeat;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedSeat(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-white text-slate-900 overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {isOtherOnSelected && seatOcc?.uid ? (
                <>
                  {/* Occupied Seat Header */}
                  <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarCircle
                        src={otherAvatarSrc}
                        alt={otherDisplayName}
                        initials={(otherDisplayName[0] || 'م').toUpperCase()}
                        sizeClass="w-10 h-10 shrink-0"
                        ringClass="border border-purple-300"
                      />
                      <div className="min-w-0 text-right">
                        <p className="text-sm font-extrabold text-slate-900 truncate">
                          {otherDisplayName}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">
                          على الميكروفون ({selectedSeat})
                          {otherIsHost ? ' · مالك الغرفة' : otherIsMod ? ' · مشرف الغرفة' : ''}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Open User Mini Profile */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSeat(null);
                      const target: SocialUser = otherMatchedUser ?? {
                        id: seatOcc.uid || `u-${selectedSeat}`,
                        accountId: seatOcc.accountId,
                        name: otherDisplayName,
                        initials: (otherDisplayName[0] || 'م').toUpperCase(),
                        hue: 'from-purple-500 to-indigo-700',
                        avatarSrc: otherAvatarSrc || undefined,
                        gender: 'male',
                        age: 22,
                        country: 'DZ',
                        bio: '',
                        charmLevel: 1,
                        wealthLevel: 1,
                        isFollowing: false,
                        isHost: otherIsHost,
                      };
                      setMiniProfileUser(target);
                    }}
                    className="w-full py-4 text-base font-bold border-b border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    عرض الملف الشخصي وإرسال هدية
                  </button>

                  {isHostOrMod && (
                    <>
                      {/* Takedown from Mic (تنزيل من المايك) */}
                      <button
                        type="button"
                        onClick={() =>
                          void handleTakedownUserFromMic(selectedSeat, seatOcc.uid!, otherDisplayName)
                        }
                        className="w-full py-4 text-base font-extrabold text-amber-600 border-b border-slate-200 hover:bg-amber-50 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ArrowDownCircle className="w-5 h-5" />
                        <span>تنزيل من المايك</span>
                      </button>

                      {/* Lock / Unlock Mic */}
                      <button
                        type="button"
                        onClick={() => handleToggleSeatLock(selectedSeat)}
                        className="w-full py-4 text-base font-bold border-b border-slate-200 hover:bg-slate-50 cursor-pointer"
                      >
                        {seatLocked ? 'فتح الميكروفون' : 'قفل الميكروفون'}
                      </button>

                      {/* Assign / Remove Room Moderator (Host only) */}
                      {(isHost || isOwnerEmail) && !otherIsHost && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSeat(null);
                            void handleToggleModerator(seatOcc.uid!, otherDisplayName);
                          }}
                          className="w-full py-4 text-base font-bold text-purple-700 border-b border-slate-200 hover:bg-purple-50 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Shield className="w-4 h-4" />
                          <span>{otherIsMod ? 'إزالة صلاحية المشرف' : 'تعيين كمشرف في الغرفة'}</span>
                        </button>
                      )}

                      {/* Kick from Room -> Blacklist (طرد من الغرفة) */}
                      {!otherIsHost && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleKickUserFromRoom({
                              uid: seatOcc.uid!,
                              name: otherDisplayName,
                              accountId: seatOcc.accountId,
                              avatar: otherAvatarSrc || undefined,
                            })
                          }
                          className="w-full py-4 text-base font-extrabold text-rose-600 border-b-4 border-slate-100 hover:bg-rose-50 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Ban className="w-5 h-5" />
                          <span>طرد من الغرفة (القائمة السوداء)</span>
                        </button>
                      )}
                    </>
                  )}
                </>
              ) : isMeOnSelected ? (
                <>
                  <div className="w-full py-3.5 text-center text-sm font-bold text-slate-500 border-b border-slate-200">
                    أنت على الميكروفون ({selectedSeat})
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLeaveMySeat()}
                    className="w-full py-4 text-base font-extrabold text-rose-600 border-b border-slate-200 hover:bg-rose-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>النزول من الميكروفون</span>
                  </button>
                  {isHostOrMod && (
                    <button
                      type="button"
                      onClick={() => handleToggleSeatLock(selectedSeat)}
                      className="w-full py-4 text-base font-bold border-b-4 border-slate-100 hover:bg-slate-50 cursor-pointer"
                    >
                      {seatLocked ? 'فتح الميكروفون' : 'قفل الميكروفون'}
                    </button>
                  )}
                </>
              ) : (
                <>
                  {isHostOrMod ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleTakeSeat(selectedSeat)}
                        className="w-full py-4 text-base font-bold border-b border-slate-200 hover:bg-slate-50 cursor-pointer"
                      >
                        احصل على هذا الميكروفون ({selectedSeat})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSeatLock(selectedSeat)}
                        className="w-full py-4 text-base font-bold border-b border-slate-200 hover:bg-slate-50 cursor-pointer"
                      >
                        {seatLocked ? 'فتح الميكروفون' : 'قفل الميكروفون'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTakeSeat(selectedSeat)}
                        className="w-full py-4 text-base font-bold border-b-4 border-slate-100 hover:bg-slate-50 cursor-pointer"
                      >
                        انتقل إلى هنا
                      </button>
                    </>
                  ) : seatLocked ? (
                    <div className="w-full py-4 text-center text-base font-bold text-rose-500 border-b-4 border-slate-100">
                      هذا الميكروفون مقفل حالياً
                    </div>
                  ) : mySeatNumber > 0 ? (
                    <button
                      type="button"
                      onClick={() => void handleTakeSeat(selectedSeat)}
                      className="w-full py-4 text-base font-bold border-b-4 border-slate-100 hover:bg-slate-50 cursor-pointer"
                    >
                      انتقل إلى هذا الميكروفون ({selectedSeat})
                    </button>
                  ) : hasPendingOnThisSeat ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSeat(null);
                        void cancelMicRequestInFirestore(roomId, profile.id);
                        onToast('تم إلغاء طلب الصعود للمايك');
                      }}
                      className="w-full py-4 text-base font-bold text-rose-600 border-b-4 border-slate-100 hover:bg-rose-50 cursor-pointer"
                    >
                      إلغاء طلب الصعود للميكروفون ({selectedSeat})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRequestMicSeat(selectedSeat)}
                      className="w-full py-4 text-base font-extrabold text-purple-700 border-b-4 border-slate-100 hover:bg-purple-50 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Hand className="w-5 h-5" />
                      <span>طلب الصعود إلى هذا الميكروفون ({selectedSeat})</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setSelectedSeat(null)}
                className="w-full py-4 text-base font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        );
      })()}

      {/* Host & Moderator Incoming Mic Requests Approval Drawer */}
      {showMicRequestsDrawer && isHostOrMod && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMicRequestsDrawer(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#1A0D30] border border-amber-400/35 p-5 shadow-2xl max-h-[75vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Hand className="w-5 h-5 text-amber-300" />
                <h3 className="text-base font-extrabold text-white">
                  طلبات الصعود إلى المايك ({pendingMicRequests.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMicRequestsDrawer(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingMicRequests.length === 0 ? (
              <p className="py-10 text-center text-sm text-white/55">
                لا توجد طلبات مايك معلقة حالياً
              </p>
            ) : (
              <div className="space-y-2.5 overflow-y-auto royal-scroll pr-1">
                {pendingMicRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarCircle
                        src={req.avatar}
                        alt={req.name}
                        initials={(req.name[0] || 'م').toUpperCase()}
                        sizeClass="w-11 h-11 shrink-0"
                        ringClass="border border-amber-300/60"
                      />
                      <div className="min-w-0 text-right">
                        <p className="text-sm font-extrabold text-white truncate">{req.name}</p>
                        <p className="text-[11px] font-semibold text-amber-300">
                          يطلب الميكروفون رقم ({req.seatNum})
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleApproveMicRequest(req)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-extrabold text-[#071B12] flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>قبول</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRejectMicRequest(req)}
                        className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-xs font-extrabold text-rose-200 cursor-pointer"
                      >
                        رفض
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Room Tools Drawer */}
      {showToolsDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowToolsDrawer(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#1A1033] border border-purple-300/25 p-5 shadow-2xl max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-extrabold text-white mb-4">اعدادات الغرفة</h2>
            <div className="grid grid-cols-4 gap-3 mb-5">
              {[
                {
                  label: 'دردشة كتابي',
                  icon: <MessageSquare className="w-5 h-5" />,
                  active: roomState.textChatEnabled,
                  onClick: () => {
                    onUpdateRoom({ textChatEnabled: !roomState.textChatEnabled });
                    onToast(!roomState.textChatEnabled ? 'تم تفعيل الدردشة الكتابية' : 'تم إيقاف الدردشة الكتابية');
                  },
                },
                {
                  label: roomState.isLocked ? 'فتح الغرفة' : 'قفل الغرفة',
                  icon: roomState.isLocked ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />,
                  active: roomState.isLocked,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setShowLockModal(true);
                  },
                },
                {
                  label: 'وضع المايك',
                  icon: <LayoutGrid className="w-5 h-5" />,
                  active: false,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setShowMicLayoutSheet(true);
                  },
                },
                {
                  label: 'مظهر المايك',
                  icon: <Crown className="w-5 h-5" />,
                  active: false,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setShowMicAppearanceSheet(true);
                  },
                },
                {
                  label: 'PK',
                  icon: <Swords className="w-5 h-5 text-rose-400" />,
                  active: !!roomState.pkMode,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setShowPkSheet(true);
                  },
                },
                {
                  label: 'إعدادات الغرفة',
                  icon: <Sliders className="w-5 h-5" />,
                  active: false,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setRoomSubPage('menu');
                  },
                },
                {
                  label: 'خلفية الروم',
                  icon: <ImageIcon className="w-5 h-5 text-[#FFD700]" />,
                  active: showRoomBgSheet,
                  badge: 0,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setShowRoomBgSheet(true);
                  },
                },
                {
                  label: 'الرسائل',
                  icon: <MessageCircle className="w-5 h-5 text-sky-300" />,
                  active: Boolean(inRoomMessagesView),
                  badge: totalInRoomMessagesBadge,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setInRoomMessagesView('list');
                  },
                },
              ].map((tool) => (
                <button
                  key={tool.label}
                  type="button"
                  onClick={tool.onClick}
                  className="flex flex-col items-center gap-2 p-2 rounded-2xl hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <div
                    className={`relative w-12 h-12 rounded-2xl flex items-center justify-center border ${
                      tool.active
                        ? 'bg-purple-600 border-purple-300 text-white'
                        : 'bg-white/10 border-white/10 text-purple-100'
                    }`}
                  >
                    {tool.icon}
                    {'badge' in tool && (tool.badge ?? 0) > 0 && (
                      <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-4.5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow">
                        {(tool.badge ?? 0) > 99 ? '99+' : tool.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-white/90 text-center leading-tight">
                    {tool.label}
                  </span>
                </button>
              ))}
            </div>

            <h3 className="text-sm font-bold text-purple-200/85 mb-3">كويك سويتش</h3>
            <div className="grid grid-cols-4 gap-3">
              {[
                {
                  label: 'تأثير الهدية',
                  icon: <Gift className="w-5 h-5" />,
                  active: roomState.giftEffects,
                  onClick: () => onUpdateRoom({ giftEffects: !roomState.giftEffects }),
                },
                {
                  label: 'تشغيل الموسيقى',
                  icon: <Music className="w-5 h-5" />,
                  active: false,
                  onClick: () => {
                    setShowToolsDrawer(false);
                    setShowMusicSheet(true);
                  },
                },
                {
                  label: 'صوت الهدايا',
                  icon: roomState.giftSounds ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />,
                  active: roomState.giftSounds,
                  onClick: () => onUpdateRoom({ giftSounds: !roomState.giftSounds }),
                },
                {
                  label: 'شاشة عائمة',
                  icon: <ShieldCheck className="w-5 h-5" />,
                  active: roomState.publicScreenFloating,
                  onClick: () => onUpdateRoom({ publicScreenFloating: !roomState.publicScreenFloating }),
                },
              ].map((sw) => (
                <button
                  key={sw.label}
                  type="button"
                  onClick={sw.onClick}
                  className="flex flex-col items-center gap-2 p-2 rounded-2xl hover:bg-white/10 cursor-pointer"
                >
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center border ${
                      sw.active
                        ? 'bg-purple-600/80 border-purple-300 text-white'
                        : 'bg-white/10 border-white/10 text-white/60'
                    }`}
                  >
                    {sw.icon}
                  </div>
                  <span className="text-[11px] font-medium text-white/85 text-center leading-tight">
                    {sw.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mic Layout Selector Sheet */}
      {showMicLayoutSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMicLayoutSheet(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#191130] border border-purple-300/25 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-extrabold text-white mb-4">وضع المايك</h2>
            <div className="grid grid-cols-4 gap-2.5">
              {MIC_LAYOUTS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setPendingLayout(cnt)}
                  className={`h-12 rounded-xl text-sm font-bold border transition-colors cursor-pointer tabular-nums ${
                    roomState.micLayout === cnt
                      ? 'bg-purple-600 border-purple-300 text-white'
                      : 'bg-white/10 border-white/10 text-white/85 hover:bg-white/15'
                  }`}
                >
                  {cnt} Mic
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Layout Switch Modal */}
      {pendingLayout && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-white text-slate-900 p-6 text-center shadow-2xl">
            <h3 className="text-lg font-extrabold mb-2">تذكير</h3>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              سيتم إخراج جميع المستخدمين في الغرفة من الميكروفون. هل أنت متأكد من تبديل عدد مقاعد الميكروفون إلى {pendingLayout}؟
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPendingLayout(null)}
                className="h-11 rounded-full bg-slate-100 text-slate-700 font-bold text-sm cursor-pointer hover:bg-slate-200"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmLayout}
                className="h-11 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white font-bold text-sm cursor-pointer hover:brightness-110"
              >
                تحقق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mic Appearance Sheet */}
      {showMicAppearanceSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMicAppearanceSheet(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#191130] border border-purple-300/25 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-extrabold text-white mb-5">مظهر الميكروفون</h2>
            <div className="grid grid-cols-3 gap-4 pb-3">
              {[
                { id: 'sofa' as const, label: 'أريكة ملكية', icon: <Armchair className="w-7 h-7" /> },
                { id: 'mic' as const, label: 'مايك ذهبي', icon: <Mic className="w-7 h-7 text-amber-300" /> },
                { id: 'crown' as const, label: 'تاج VIP', icon: <Crown className="w-7 h-7 text-purple-300" /> },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectAppearance(opt.id)}
                  className={`py-4 rounded-2xl border flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                    roomState.micAppearance === opt.id
                      ? 'bg-purple-600/40 border-[#FFD700] text-white'
                      : 'bg-white/5 border-white/15 text-white/80 hover:bg-white/10'
                  }`}
                >
                  {opt.icon}
                  <span className="text-xs font-bold">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PK Mode Sheet */}
      {showPkSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPkSheet(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#191130] border border-purple-300/25 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-extrabold text-white mb-1">اختر وضع PK</h2>
            <p className="text-xs text-white/60 mb-4">سيتم تحديد الفائز بناءً على قيمة الهدايا خلال الجولة</p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              {PK_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    onUpdateRoom({ pkMode: mode });
                    setShowPkSheet(false);
                    onToast(`تم تفعيل وضع ${mode}`);
                  }}
                  className={`h-12 rounded-xl font-extrabold text-sm border cursor-pointer ${
                    roomState.pkMode === mode
                      ? 'bg-rose-600 border-amber-300 text-white'
                      : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            {roomState.pkMode && (
              <button
                type="button"
                onClick={() => {
                  onUpdateRoom({ pkMode: null });
                  setShowPkSheet(false);
                  onToast('تم إنهاء وضع PK');
                }}
                className="w-full h-11 rounded-full bg-white/10 hover:bg-white/15 text-sm font-bold text-white cursor-pointer"
              >
                إيقاف PK
              </button>
            )}
          </div>
        </div>
      )}

      {/* Room Lock PIN Modal */}
      {showLockModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowLockModal(false)}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-[#1C1238] border border-purple-300/35 p-6 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-extrabold text-white mb-2">قفل الغرفة</h3>
            <p className="text-xs text-purple-200/80 mb-5">تعيين كلمة مرور (4 أرقام) لغرفتك</p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              className="w-full h-13 rounded-xl bg-black/45 border border-purple-400/50 text-center text-2xl font-extrabold tracking-[0.5em] text-white mb-5 focus:outline-none focus:border-[#FFD700] tabular-nums"
            />
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setShowLockModal(false)}
                className="h-11 rounded-full bg-white/10 text-white text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSavePin}
                className="h-11 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white text-sm font-bold cursor-pointer"
              >
                تحقق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gift Tray (Combined lamtnad + wisallive Storage gifts + Select & Send Bar) */}
      {showGiftTray && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end justify-center"
          onClick={() => setShowGiftTray(false)}
        >
          <div
            className="w-full max-w-lg max-h-[84vh] flex flex-col rounded-t-3xl bg-[#160E2A] border-t border-[#FFD700]/45 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header + Real Mic Occupants Recipient Bar + Tabs */}
            <div className="px-5 pt-4 pb-2 shrink-0 border-b border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-base font-extrabold text-white truncate">صندوق الهدايا الملكية</h2>
                  <span className="px-2 py-0.5 rounded-full bg-purple-600/35 border border-purple-400/35 text-[10px] font-bold text-purple-100 truncate max-w-[140px]">
                    {selectedRecipientsList.length === 0
                      ? 'اختر مستلماً'
                      : allOccupiedSelected
                        ? `كل المقاعد (${selectedRecipientsList.length})`
                        : selectedRecipientsList.length === 1
                          ? `إلى: ${selectedRecipientsList[0].name}`
                          : `${selectedRecipientsList.length} مستلمين`}
                  </span>
                </div>
                <span className="text-sm font-extrabold text-amber-300 tabular-nums shrink-0">
                  {isInfiniteCoins ? '∞ كونز' : `${coins.toLocaleString('en-US')} كونز`}
                </span>
              </div>

              {/* REAL MIC-OCCUPANTS RECIPIENT PICKER (ZERO MOCK USERS / ZERO VIEWERS) */}
              <div className="rounded-2xl bg-black/35 border border-white/10 px-2.5 py-2">
                <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar">
                  <button
                    type="button"
                    disabled={occupiedMicRecipients.length === 0}
                    onClick={toggleAllOccupiedSeats}
                    className={`shrink-0 h-10 px-3 rounded-xl text-[11px] font-extrabold border flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      allOccupiedSelected
                        ? 'bg-gradient-to-l from-[#FFD700] to-[#D97706] border-[#FEF08A] text-[#1A0826]'
                        : 'bg-white/10 border-white/15 text-amber-200 hover:bg-white/15'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>كل المقاعد</span>
                  </button>

                  {occupiedMicRecipients.length === 0 ? (
                    <span className="text-[11px] text-purple-200/75 whitespace-nowrap px-2">
                      لا يوجد مستخدمون على المايكات — اجلس على مايك أولاً
                    </span>
                  ) : (
                    occupiedMicRecipients.map((occ) => {
                      const isPicked = selectedRecipientSeats.includes(occ.seatNum);
                      return (
                        <button
                          key={`${occ.seatNum}-${occ.uid}`}
                          type="button"
                          onClick={() => toggleRecipientSeat(occ.seatNum)}
                          title={`${occ.name} — مايك ${occ.seatNum}`}
                          className="relative shrink-0 flex flex-col items-center gap-0.5 cursor-pointer group"
                        >
                          <div
                            className={`relative w-10 h-10 rounded-full transition-all ${
                              isPicked
                                ? 'ring-2 ring-[#FFD700] scale-105 shadow-[0_0_12px_rgba(255,215,0,0.55)]'
                                : 'ring-1 ring-white/25 opacity-75 group-hover:opacity-100'
                            }`}
                          >
                            <AvatarCircle
                              src={occ.avatar}
                              alt={occ.name}
                              initials={(occ.name[0] || 'م').toUpperCase()}
                              sizeClass="w-full h-full"
                              ringClass="border-0"
                            />
                            <span className="absolute -bottom-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#160E2A] border border-[#FFD700]/70 text-[9px] font-black text-[#FFE066] flex items-center justify-center tabular-nums">
                              {occ.seatNum}
                            </span>
                            {isPicked && (
                              <span className="absolute -top-0.5 -left-0.5 w-4 h-4 rounded-full bg-[#FFD700] text-[#1A0826] flex items-center justify-center shadow">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-[9px] font-bold max-w-[44px] truncate ${
                              isPicked ? 'text-[#FFE066]' : 'text-white/70'
                            }`}
                          >
                            {occ.name}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setGiftTrayTab('default')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer border ${
                    giftTrayTab === 'default'
                      ? 'bg-[#D97706] border-[#FFD700] text-white'
                      : 'bg-white/5 border-white/10 text-purple-100/80'
                  }`}
                >
                  الأساسية
                </button>
                <button
                  type="button"
                  onClick={() => setGiftTrayTab('lucky_system')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold shrink-0 whitespace-nowrap cursor-pointer border flex items-center gap-1 ${
                    giftTrayTab === 'lucky_system'
                      ? 'bg-gradient-to-l from-[#FFD700] via-[#F59E0B] to-[#D97706] border-[#FEF08A] text-[#1A0826] shadow-[0_0_12px_rgba(255,215,0,0.4)]'
                      : 'bg-amber-500/15 border-[#FFD700]/45 text-[#FFE066]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    هدايا الحظ ({LUCKY_GIFTS_CATALOG.length + (storageGiftCategories.lucky?.length || 0)})
                  </span>
                </button>
                {WESSAL_GIFT_CATEGORIES.filter((cat) => cat.id !== 'lucky').map((cat) => {
                  const count =
                    cat.id === 'legendary'
                      ? storageLegendaryGifts.length
                      : storageGiftCategories[cat.id]?.length || 0;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setGiftTrayTab(cat.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer border ${
                        giftTrayTab === cat.id
                          ? 'bg-[#D97706] border-[#FFD700] text-white'
                          : 'bg-white/5 border-white/10 text-purple-100/80'
                      }`}
                    >
                      {count > 0 ? `${cat.label} (${count})` : cat.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => void loadStorageRoomGifts()}
                  aria-label="تحديث الهدايا"
                  className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-amber-300 shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${storageGiftStatus === 'loading' ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Scrollable Gift Grid */}
            <div className="flex-1 overflow-y-auto royal-scroll px-4 py-3">
              {giftTrayTab === 'default' && (
                <div className="grid grid-cols-4 gap-2.5">
                  {GIFTS_CATALOG.map((gift) => {
                    const liveUnitPrice = pricingConfig?.defaultGifts?.[gift.id] ?? gift.price;
                    const isSelected = selectedGift?.id === gift.id;
                    const payload: SelectableGift = {
                      id: gift.id,
                      name: gift.name,
                      categoryLabel: 'الأساسية',
                      unitPrice: liveUnitPrice,
                      kind: 'vector',
                    };
                    return (
                      <button
                        key={gift.id}
                        type="button"
                        onClick={() => setSelectedGift(payload)}
                        className={`rounded-2xl p-2.5 flex flex-col items-center gap-1.5 transition-all cursor-pointer border ${
                          isSelected
                            ? 'bg-amber-500/20 border-[#FFD700] ring-1 ring-[#FFD700]/60 shadow-[0_0_16px_rgba(255,215,0,0.3)]'
                            : 'bg-white/[0.06] hover:bg-purple-600/25 border-white/10'
                        }`}
                      >
                        <GiftVectorIcon giftId={gift.id} className="w-10 h-10" />
                        <span className="text-[11px] font-bold text-white truncate w-full text-center">
                          {gift.name}
                        </span>
                        <span className="text-[10px] font-bold text-amber-300 tabular-nums">
                          {liveUnitPrice.toLocaleString('en-US')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {(giftTrayTab === 'lucky_system' || giftTrayTab === 'lucky') && (
                <div className="space-y-3">
                  {!luckyConfig.enabled && (
                    <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-xs font-bold text-rose-200 text-center">
                      نظام هدايا الحظ متوقف مؤقتاً من قبل الإدارة
                    </div>
                  )}

                  {/* 8 Luxury Transparent Lucky Gift Icons (Zero White Box!) */}
                  <div className="grid grid-cols-4 gap-2.5">
                    {LUCKY_GIFTS_CATALOG.map((item) => {
                      const unitPrice = luckyConfig.prices[item.id] || item.defaultPrice;
                      const isSelected = selectedGift?.id === item.id;
                      const payload: SelectableGift = {
                        id: item.id,
                        name: item.nameAr,
                        categoryLabel: 'هدايا الحظ',
                        unitPrice,
                        kind: 'lucky',
                        luckyGiftId: item.id,
                      };
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedGift(payload)}
                          className={`rounded-2xl p-2 flex flex-col items-center gap-1 cursor-pointer transition-all border ${
                            isSelected
                              ? 'bg-amber-500/20 border-[#FFD700] ring-1 ring-[#FFD700]/70 shadow-[0_0_18px_rgba(255,215,0,0.38)] scale-[1.03]'
                              : 'bg-white/[0.04] hover:bg-purple-600/20 border-white/10 hover:border-[#FFD700]/45'
                          }`}
                        >
                          <div className="w-14 h-14 flex items-center justify-center">
                            <LuckyGiftArtwork giftId={item.id} className="w-13 h-13" alt={item.nameAr} />
                          </div>
                          <span className="text-[10px] font-bold text-white truncate w-full text-center">
                            {item.nameAr}
                          </span>
                          <span className="text-[10px] font-black text-[#FFE066] tabular-nums">
                            {unitPrice.toLocaleString('en-US')}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Any additional real Lucky Gifts uploaded in Firebase Storage */}
                  {(storageGiftCategories.lucky?.length || 0) > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-bold text-amber-200/80">هدايا حظ إضافية من المكتبة</p>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                        {(storageGiftCategories.lucky || []).map((item) => {
                          const label = item.displayNameAr || item.folderName || item.name.replace(/\.[^/.]+$/, '');
                          const payload: SelectableGift = {
                            id: item.fullPath,
                            name: label,
                            categoryLabel: 'هدايا الحظ',
                            unitPrice: 500,
                            kind: item.kind === 'video' ? 'video' : item.kind === 'svga' ? 'svga' : 'image',
                            url: item.url,
                            previewUrl: item.previewUrl,
                            audioUrl: item.audioUrl,
                          };
                          const isSelected = selectedGift?.id === payload.id;
                          return (
                            <button
                              key={item.fullPath}
                              type="button"
                              onClick={() => setSelectedGift(payload)}
                              className={`rounded-2xl p-2 flex flex-col items-center gap-1 cursor-pointer border transition-all ${
                                isSelected
                                  ? 'bg-amber-500/20 border-[#FFD700] ring-1 ring-[#FFD700]/60'
                                  : 'bg-white/[0.06] hover:bg-purple-600/25 border-white/10'
                              }`}
                            >
                              {item.previewUrl ? (
                                <img src={item.previewUrl} alt={label} referrerPolicy="no-referrer" className="w-12 h-12 object-contain rounded-xl" />
                              ) : item.kind === 'image' ? (
                                <img src={item.url} alt={label} referrerPolicy="no-referrer" className="w-12 h-12 object-contain rounded-xl" />
                              ) : item.kind === 'video' ? (
                                <GiftVideoThumbnail videoUrl={item.url} alt={label} className="w-12 h-12 object-contain rounded-xl" />
                              ) : (
                                <div className="w-12 h-12 flex items-center justify-center">
                                  <SvgaPlayer url={item.url} alt={label} className="w-full h-full" />
                                </div>
                              )}
                              <span className="text-[10px] font-bold text-white truncate w-full text-center">{label}</span>
                              <span className="text-[10px] text-amber-300 tabular-nums font-bold">500</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Real Winners Log from Firestore (Zero Fake Winners) */}
                  <div className="rounded-2xl bg-black/35 border border-[#FFD700]/25 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#FFE066] flex items-center gap-1.5">
                        <Trophy className="w-3.5 h-3.5" />
                        <span>أحدث الفائزين الحقيقيين</span>
                      </span>
                      <span className="text-[10px] text-white/55 tabular-nums">
                        {luckyWinners.length} فوز
                      </span>
                    </div>
                    {luckyWinners.length === 0 ? (
                      <p className="text-[11px] text-white/55 text-center py-2">
                        لا توجد عمليات فوز مسجلة بعد — كن أول من يفوز بهدايا الحظ!
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-28 overflow-y-auto royal-scroll">
                        {luckyWinners.slice(0, 8).map((w) => (
                          <div
                            key={w.drawId}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <AvatarCircle
                                src={w.senderAvatar}
                                alt={w.senderName}
                                initials={(w.senderName[0] || 'م').toUpperCase()}
                                sizeClass="w-6 h-6"
                                ringClass="border border-[#FFD700]/60"
                              />
                              <span className="font-bold text-white truncate">{w.senderName}</span>
                              <span className="text-purple-200/80 truncate">{w.giftName}</span>
                            </div>
                            <span className="font-black text-[#FFE066] tabular-nums shrink-0">
                              ×{w.multiplier} (+{w.prizeCoins.toLocaleString('en-US')})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {giftTrayTab === 'legendary' && (() => {
                if (storageGiftStatus === 'loading' && storageLegendaryGifts.length === 0) {
                  return (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 py-2">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="h-24 rounded-2xl bg-white/5 animate-pulse" />
                      ))}
                    </div>
                  );
                }
                if (storageLegendaryGifts.length === 0) {
                  return (
                    <div className="text-center py-8 px-3 space-y-2.5">
                      <p className="text-xs text-purple-200/80">
                        {storageGiftStatus === 'unauthorized'
                          ? storageGiftError || 'يلزم تفعيل صلاحية القراءة لمجلد gifts/Légendaire في Firebase Storage لعرض الهدايا.'
                          : 'لا توجد هدايا أسطورية محمّلة حالياً من Firebase Storage.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void loadStorageRoomGifts()}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-amber-200 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        إعادة تحميل الهدايا
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {storageLegendaryGifts.map((item) => {
                      const matchedSpec =
                        item.legendarySpec ||
                        matchLegendaryGift(item.folderName || '') ||
                        matchLegendaryGift(item.name) ||
                        matchLegendaryGift(item.fullPath);
                      const label =
                        item.displayNameAr ||
                        matchedSpec?.arabicLabel ||
                        item.folderName ||
                        item.name.replace(/\.[^/.]+$/, '');
                      const unitPrice =
                        (matchedSpec?.key && pricingConfig?.legendaryGifts?.[matchedSpec.key]) ||
                        matchedSpec?.defaultCoins ||
                        35000;
                      const forceCustomIcon = Boolean(
                        matchedSpec?.key && ALWAYS_CUSTOM_LEGENDARY_KEYS.has(matchedSpec.key),
                      );
                      const useStaticPreview = Boolean(item.previewUrl) && !forceCustomIcon;
                      const payload: SelectableGift = {
                        id: item.fullPath,
                        name: label,
                        categoryLabel: 'الأسطورية',
                        unitPrice,
                        kind: item.kind === 'video' ? 'video' : item.kind === 'svga' ? 'svga' : 'image',
                        url: item.url,
                        previewUrl: forceCustomIcon
                          ? getLegendaryGiftImageUrl(matchedSpec?.key)
                          : item.previewUrl,
                        audioUrl: item.audioUrl,
                        legendaryKey: matchedSpec?.key,
                      };
                      const isSelected = selectedGift?.id === payload.id;
                      return (
                        <button
                          key={item.fullPath}
                          type="button"
                          onClick={() => {
                            setSelectedGift(payload);
                            if (payload.kind === 'video' && payload.url) {
                              preloadGiftMedia(payload.url, payload.audioUrl);
                            }
                          }}
                          className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 cursor-pointer border transition-all ${
                            isSelected
                              ? 'bg-amber-500/20 border-[#FFD700] ring-1 ring-[#FFD700]/60 shadow-[0_0_16px_rgba(255,215,0,0.3)]'
                              : 'bg-white/[0.06] hover:bg-purple-600/25 border-[#FFD700]/25'
                          }`}
                        >
                          {useStaticPreview ? (
                            <img
                              src={item.previewUrl}
                              alt={label}
                              referrerPolicy="no-referrer"
                              className="w-14 h-14 object-cover rounded-xl border border-[#FFD700]/30"
                            />
                          ) : matchedSpec?.key || item.kind === 'video' ? (
                            <LegendaryGiftIcon
                              giftKey={matchedSpec?.key}
                              alt={label}
                              className="w-14 h-14 rounded-xl"
                            />
                          ) : item.kind === 'image' ? (
                            <img
                              src={item.url}
                              alt={label}
                              referrerPolicy="no-referrer"
                              className="w-14 h-14 object-cover rounded-xl border border-[#FFD700]/30"
                            />
                          ) : (
                            <div className="w-14 h-14 flex items-center justify-center">
                              <SvgaPlayer url={item.url} alt={label} className="w-full h-full" />
                            </div>
                          )}
                          <span className="text-[10px] font-bold text-white truncate w-full text-center">
                            {label}
                          </span>
                          <span className="text-[10px] text-amber-300 tabular-nums font-bold">
                            {unitPrice.toLocaleString('en-US')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {giftTrayTab !== 'default' && giftTrayTab !== 'lucky_system' && giftTrayTab !== 'lucky' && giftTrayTab !== 'legendary' && (() => {
                const items = storageGiftCategories[giftTrayTab] || [];
                const catMeta = WESSAL_GIFT_CATEGORIES.find((c) => c.id === giftTrayTab);
                if (storageGiftStatus === 'loading' && items.length === 0) {
                  return (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 py-2">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="h-24 rounded-2xl bg-white/5 animate-pulse" />
                      ))}
                    </div>
                  );
                }
                if (items.length === 0) {
                  return (
                    <div className="text-center py-8 px-3 space-y-2.5">
                      <p className="text-xs text-purple-200/80">
                        {storageGiftStatus === 'unauthorized'
                          ? storageGiftError ||
                            `قراءة هدايا قسم «${catMeta?.label || ''}» تتطلب صلاحية القراءة في قواعد Storage.`
                          : `لا توجد هدايا مرفوعة في قسم «${catMeta?.label || ''}» حالياً.`}
                      </p>
                      <button
                        type="button"
                        onClick={() => void loadStorageRoomGifts()}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-amber-200 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        إعادة تحميل الهدايا
                      </button>
                    </div>
                  );
                }
                const fallbackPrice = giftTrayTab === 'countries' ? 1000 : giftTrayTab === 'girls' || giftTrayTab === 'love' ? 1500 : 500;
                const defaultPrice =
                  (pricingConfig?.categoryDefaults as Record<string, number> | undefined)?.[giftTrayTab] ??
                  fallbackPrice;
                return (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {items.map((item) => {
                      const label = item.displayNameAr || item.folderName || item.name.replace(/\.[^/.]+$/, '');
                      const payload: SelectableGift = {
                        id: item.fullPath,
                        name: label,
                        categoryLabel: catMeta?.label || '',
                        unitPrice: defaultPrice,
                        kind: item.kind === 'video' ? 'video' : item.kind === 'svga' ? 'svga' : 'image',
                        url: item.url,
                        previewUrl: item.previewUrl,
                        audioUrl: item.audioUrl,
                      };
                      const isSelected = selectedGift?.id === payload.id;
                      return (
                        <button
                          key={item.fullPath}
                          type="button"
                          onClick={() => {
                            setSelectedGift(payload);
                            if (payload.kind === 'video' && payload.url) {
                              preloadGiftMedia(payload.url, payload.audioUrl);
                            }
                          }}
                          className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 cursor-pointer border transition-all ${
                            isSelected
                              ? 'bg-amber-500/20 border-[#FFD700] ring-1 ring-[#FFD700]/60 shadow-[0_0_16px_rgba(255,215,0,0.3)]'
                              : 'bg-white/[0.06] border-white/10 hover:border-[#FFD700]/50'
                          }`}
                        >
                          {item.kind === 'video' ? (
                            <GiftVideoThumbnail
                              videoUrl={item.url}
                              previewImageUrl={item.previewUrl}
                              alt={label}
                              className="w-13 h-13 object-contain rounded-xl"
                            />
                          ) : item.previewUrl ? (
                            <img src={item.previewUrl} alt={label} referrerPolicy="no-referrer" className="w-13 h-13 object-contain rounded-xl" />
                          ) : item.kind === 'image' ? (
                            <img src={item.url} alt={label} referrerPolicy="no-referrer" className="w-13 h-13 object-contain rounded-xl" />
                          ) : (
                            <div className="w-13 h-13 flex items-center justify-center">
                              <SvgaPlayer url={item.url} alt={label} className="w-full h-full" />
                            </div>
                          )}
                          <span className="text-[10px] font-bold text-white truncate w-full text-center">
                            {label}
                          </span>
                          <span className="text-[9px] text-amber-300 tabular-nums font-bold">
                            {defaultPrice.toLocaleString('en-US')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Sticky Send Bar inside Gift Tray */}
            <div className="shrink-0 px-4 py-3 bg-[#100921] border-t border-[#FFD700]/30">
              {selectedGift ? (
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {selectedGift.kind === 'lucky' ? (
                      <div className="w-10 h-10 flex items-center justify-center shrink-0">
                        <LuckyGiftArtwork giftId={selectedGift.id} className="w-10 h-10" alt={selectedGift.name} />
                      </div>
                    ) : selectedGift.legendaryKey &&
                      (ALWAYS_CUSTOM_LEGENDARY_KEYS.has(selectedGift.legendaryKey) || !selectedGift.previewUrl) ? (
                      <LegendaryGiftIcon
                        giftKey={selectedGift.legendaryKey}
                        alt={selectedGift.name}
                        className="w-10 h-10 rounded-lg shrink-0"
                      />
                    ) : selectedGift.previewUrl ? (
                      <img
                        src={selectedGift.previewUrl}
                        alt={selectedGift.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 object-cover rounded-lg bg-white/5 shrink-0"
                      />
                    ) : selectedGift.kind === 'video' && selectedGift.url ? (
                      <GiftVideoThumbnail
                        videoUrl={selectedGift.url}
                        alt={selectedGift.name}
                        fallbackImageUrl={selectedGift.previewUrl}
                        className="w-10 h-10 object-contain rounded-lg bg-white/5 p-0.5 shrink-0"
                      />
                    ) : selectedGift.kind === 'image' && selectedGift.url ? (
                      <img src={selectedGift.url} alt={selectedGift.name} referrerPolicy="no-referrer" className="w-10 h-10 object-contain rounded-lg bg-white/5 p-0.5 shrink-0" />
                    ) : selectedGift.kind === 'svga' && selectedGift.url ? (
                      <div className="w-10 h-10 shrink-0 rounded-lg bg-white/5 p-0.5">
                        <SvgaPlayer url={selectedGift.url} alt={selectedGift.name} className="w-full h-full" />
                      </div>
                    ) : (
                      <GiftVectorIcon giftId={selectedGift.id} className="w-9 h-9 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">{selectedGift.name}</p>
                      {(() => {
                        const mult = Math.max(1, selectedRecipientsList.length);
                        const liveUnitPrice =
                          selectedGift.kind === 'lucky' && selectedGift.luckyGiftId
                            ? luckyConfig.prices[selectedGift.luckyGiftId] || selectedGift.unitPrice
                            : selectedGift.unitPrice;
                        const total = liveUnitPrice * giftQty * mult;
                        return (
                          <p
                            className={`text-[11px] font-bold tabular-nums ${
                              !isInfiniteCoins && coins < total ? 'text-rose-400' : 'text-amber-300'
                            }`}
                          >
                            {total.toLocaleString('en-US')} كونز
                            {selectedRecipientsList.length > 1 && (
                              <span className="text-white/55 mr-1">({selectedRecipientsList.length} مقاعد)</span>
                            )}
                          </p>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Quantity Pills */}
                  <div className="flex items-center gap-1 shrink-0">
                    {([1, 5, 10] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setGiftQty(q)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-extrabold tabular-nums border cursor-pointer ${
                          giftQty === q
                            ? 'bg-purple-600 border-purple-300 text-white'
                            : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                      >
                        ×{q}
                      </button>
                    ))}
                  </div>

                  {/* Optional Inline Preview */}
                  {selectedGift.url && selectedGift.kind !== 'vector' && selectedGift.kind !== 'lucky' && (
                    <button
                      type="button"
                      onClick={() => handlePreviewGiftInRoom(selectedGift)}
                      title="معاينة في الغرفة"
                      aria-label="معاينة الهدية"
                      className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-purple-100 shrink-0 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  )}

                  {/* Primary SEND Button */}
                  {(() => {
                    const liveUnitPrice =
                      selectedGift.kind === 'lucky' && selectedGift.luckyGiftId
                        ? luckyConfig.prices[selectedGift.luckyGiftId] || selectedGift.unitPrice
                        : selectedGift.unitPrice;
                    const total =
                      liveUnitPrice * giftQty * Math.max(1, selectedRecipientsList.length);
                    const noTarget = selectedRecipientsList.length === 0;
                    return (
                      <button
                        type="button"
                        disabled={sendingGift || noTarget}
                        onClick={() => void executeSendSelectedGift(selectedGift, giftQty)}
                        className={`h-9 px-4 rounded-full text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
                          sendingGift
                            ? 'bg-amber-600/60 text-white/80 cursor-wait'
                            : !isInfiniteCoins && coins < total
                              ? 'bg-rose-600/80 hover:bg-rose-600 text-white'
                              : 'bg-gradient-to-l from-[#F59E0B] via-[#D97706] to-[#B45309] border border-[#FEF08A]/70 text-white shadow-[0_0_16px_rgba(245,158,11,0.45)] hover:brightness-110'
                        }`}
                      >
                        {sendingGift ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        <span>إرسال</span>
                      </button>
                    );
                  })()}
                </div>
              ) : (
                <p className="text-center text-xs text-purple-200/75 py-1">
                  اختر مستلم المايك والهدية بالأعلى ثم اضغط <span className="text-[#FFE066] font-extrabold">إرسال</span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Room Background Sheet (Lion Primary Default + Permanent Gallery + Paid 24h/3,000 & 7d/20,000 Custom Upload) */}
      {showRoomBgSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowRoomBgSheet(false)}
        >
          <div
            className="w-full max-w-md max-h-[84vh] overflow-y-auto rounded-3xl bg-[#191130] border border-[#FFD700]/40 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-white">خلفية الروم (خلف المايكات)</h2>
                <p className="text-[11px] text-purple-200/75">
                  تظهر خلف المايكات فقط وتبقى ثابتة ما لم تنزعها — مستقلة تماماً عن صورة الغرفة العلوية
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadStorageRoomBgs()}
                className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-amber-300 cursor-pointer"
                aria-label="تحديث الخلفيات"
              >
                <RefreshCw className={`w-4 h-4 ${roomBgStatus === 'loading' ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Paid Custom Room Background Card (24h = 3,000 coins | 7 days = 20,000 coins) */}
            <div className="rounded-2xl bg-gradient-to-l from-[#3D1D66]/85 via-[#29134A]/95 to-[#1E0F38] border border-[#FFD700]/50 p-4 space-y-3 shadow-[0_8px_24px_rgba(255,215,0,0.12)]">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#FFE066]" />
                    <h3 className="text-sm font-extrabold text-[#FFF7CC]">خلفية خاصة من جهازك (خلف المايكات)</h3>
                  </div>
                  <p className="text-[11px] text-purple-100/80 leading-relaxed">
                    اختر المدة وارفع أي صورة من جهازك كخلفية خلف المايكات فقط. بعد انتهاء المدة تعود الغرفة تلقائياً إلى <strong className="text-[#FFE066]">خلفية الأسد</strong>.
                  </p>
                </div>
                {isInfiniteCoins && (
                  <span className="shrink-0 px-2.5 py-1 rounded-full bg-[#FFD700]/20 border border-[#FFD700]/60 text-[10px] font-black text-[#FFE066]">
                    ∞ المالك
                  </span>
                )}
              </div>

              {/* 2 Paid Tiers: 24h (3,000 coins) & 1 Week (20,000 coins) */}
              <div className="grid grid-cols-2 gap-2.5">
                {(['24h', '7d'] as const).map((planId) => {
                  const plan = PAID_ROOM_BG_PLANS[planId];
                  const active = selectedPaidBgPlan === planId;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPaidBgPlan(plan.id)}
                      className={`rounded-2xl p-3 text-center border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#FFD700]/18 border-[#FFD700] shadow-[0_0_16px_rgba(255,215,0,0.25)]'
                          : 'bg-black/35 border-white/15 hover:border-white/35'
                      }`}
                    >
                      <p className="text-xs font-extrabold text-white">{plan.shortLabel}</p>
                      <p className="text-sm font-black text-[#FFE066] tabular-nums mt-0.5">
                        {plan.costCoins.toLocaleString('en-US')} كوينز
                      </p>
                    </button>
                  );
                })}
              </div>

              {hasActivePaidBg && roomState.roomBackgroundExpiresAt && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2 text-[11px] font-bold text-emerald-200">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-300" />
                    <span>خلفيتك المدفوعة مفعّلة حالياً</span>
                  </span>
                  <span className="tabular-nums text-white">
                    متبقي {formatRemainingBgTime(roomState.roomBackgroundExpiresAt, bgNowTick)}
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={uploadingPaidBg}
                onClick={() => {
                  const plan = PAID_ROOM_BG_PLANS[selectedPaidBgPlan];
                  if (!isInfiniteCoins && coins < plan.costCoins) {
                    setShowLowBalanceModal(true);
                    onToast(
                      `رصيدك غير كافٍ — تحتاج إلى ${plan.costCoins.toLocaleString('en-US')} كوينز لخلفية ${plan.label}`,
                    );
                    return;
                  }
                  paidRoomBgInputRef.current?.click();
                }}
                className="w-full h-11 rounded-full bg-gradient-to-l from-[#F59E0B] via-[#D97706] to-[#B45309] border border-[#FEF08A]/70 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(245,158,11,0.35)] hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
              >
                {uploadingPaidBg ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جارٍ رفع وتفعيل الخلفية...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>
                      تحميل خلفية من جهازك ({PAID_ROOM_BG_PLANS[selectedPaidBgPlan].costCoins.toLocaleString('en-US')} كوينز / {PAID_ROOM_BG_PLANS[selectedPaidBgPlan].label})
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Restore Default Lion Background Button when a non-Lion background is active */}
            {hasCustomRoomBackground && (
              <button
                type="button"
                onClick={() => {
                  onUpdateRoom({ roomBackground: APP_IMAGES.lionRoomBg, roomBackgroundExpiresAt: 0 });
                  setShowRoomBgSheet(false);
                  onToast('تمت إزالة الخلفية والعودة إلى خلفية الأسد الافتراضية');
                }}
                className="w-full h-10 rounded-2xl bg-white/10 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/40 text-xs font-extrabold text-amber-200 flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
                <span>نزع الخلفية الحالية والعودة لخلفية الأسد الافتراضية</span>
              </button>
            )}

            {roomBgStatus === 'unauthorized' && (
              <p className="text-xs text-amber-200">
                يلزم تسجيل الدخول لقراءة الخلفيات الإضافية من السحابة.
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { name: 'خلفية الأسد (الأساسية)', url: APP_IMAGES.lionRoomBg, id: 'default-lion' },
                { name: 'غرفة الأصدقاء', url: APP_IMAGES.roomFriends, id: 'default-friends' },
                { name: 'مجلس النسر', url: APP_IMAGES.eaglePurpleBg, id: 'default-eagle' },
                ...roomBgItems.map((i) => ({ name: i.name, url: i.url, id: i.fullPath })),
              ].map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => {
                    onUpdateRoom({ roomBackground: bg.url, roomBackgroundExpiresAt: 0 });
                    setShowRoomBgSheet(false);
                    onToast(`تم تثبيت خلفية الروم: ${bg.name}`);
                  }}
                  className={`overflow-hidden rounded-xl border text-right cursor-pointer transition-colors ${
                    activeRoomBackground === bg.url
                      ? 'border-[#FFD700] ring-1 ring-[#FFD700]/60'
                      : 'border-white/15 hover:border-[#FFD700]'
                  }`}
                >
                  <div className="aspect-video bg-black/40">
                    <img
                      src={bg.url}
                      alt={bg.name}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover ${
                        bg.id === 'default-lion' ? 'object-[50%_62%]' : 'object-center'
                      }`}
                    />
                  </div>
                  <p className="p-2 text-[11px] font-bold text-white truncate">{bg.name}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Reactions Picker (No Emojis!) */}
      {showReactionTray && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setShowReactionTray(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#1A1033] border border-purple-300/25 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-white mb-4">تفاعلات فورية على المايك</h3>
            <div className="grid grid-cols-6 gap-3 place-items-center">
              {REACTIONS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => handleTriggerReaction(kind)}
                  className="p-2 rounded-2xl hover:bg-white/10 transition-transform hover:scale-110 cursor-pointer"
                >
                  <ReactionVectorIcon kind={kind} className="w-11 h-11" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Music Sheet */}
      {showMusicSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMusicSheet(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#121126] border border-white/15 p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Music className="w-12 h-12 text-purple-300 mx-auto mb-3" />
            <h3 className="text-lg font-extrabold text-white mb-1">الموسيقى</h3>
            <p className="text-sm text-white/55 mb-6">لا توجد بيانات صوتية مضافة حاليًا</p>
            <button
              type="button"
              onClick={() => {
                setShowMusicSheet(false);
                onToast('سيتم تفعيل مكتبة الموسيقى عند رفع الملفات');
              }}
              className="w-full h-11 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white text-sm font-bold cursor-pointer"
            >
              إضافة موسيقى
            </button>
          </div>
        </div>
      )}

      {/* Share Sheet */}
      {showShareSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowShareSheet(false)}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-white text-slate-900 p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold mb-2">مشاركة الغرفة</h3>
            {roomState.roomNumber && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(roomState.roomNumber!).catch(() => {});
                  onToast(`تم نسخ آي دي الغرفة: ${roomState.roomNumber}`);
                }}
                className="mb-4 mx-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 hover:bg-purple-100 border border-purple-200 text-xs font-extrabold text-purple-800 tabular-nums cursor-pointer"
              >
                <span>آي دي الغرفة: {roomState.roomNumber}</span>
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setShowShareSheet(false);
                  onToast('تم إرسال دعوة الغرفة إلى أصدقائك');
                }}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-slate-100 cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-600">
                  <Share2 className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold">أصدقائي</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const idVal = roomState.roomNumber || roomId;
                  navigator.clipboard?.writeText(`لمتنا — غرفة ${roomState.roomName} · ID الغرفة: ${idVal}`).catch(() => {});
                  setShowShareSheet(false);
                  onToast('تم نسخ دعوة وآي دي الغرفة');
                }}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-slate-100 cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-700">
                  <LayoutGrid className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold">نسخ الدعوة</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Room Settings Sub-Pages */}
      {roomSubPage && (
        <div className="fixed inset-0 z-50 bg-[#0A0A1A] flex flex-col">
          <header className="max-w-2xl w-full mx-auto px-4 h-16 flex items-center justify-between border-b border-white/10">
            <button
              type="button"
              onClick={() => setRoomSubPage(roomSubPage === 'menu' ? null : 'menu')}
              className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
            <h2 className="text-lg font-extrabold text-white">
              {roomSubPage === 'menu'
                ? 'اعدادات الغرفة'
                : roomSubPage === 'name'
                ? 'اسم الغرفة'
                : roomSubPage === 'topic'
                ? 'موضوع الغرفة'
                : roomSubPage === 'admins'
                ? 'الإدارة'
                : roomSubPage === 'logs'
                ? 'سجل عمليات الغرفة'
                : 'المستخدمون المحظورون'}
            </h2>
            <button
              type="button"
              onClick={() => setRoomSubPage(null)}
              className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white/70 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto max-w-2xl w-full mx-auto px-4 py-6">
            {roomSubPage === 'menu' && (
              <div className="divide-y divide-white/[0.08]">
                <button
                  type="button"
                  onClick={() => roomCoverInputRef.current?.click()}
                  className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] cursor-pointer"
                >
                  <div className="text-right">
                    <span className="block text-base font-semibold text-white">صورة الغرفة (العلوية والرئيسية)</span>
                    <span className="block text-[11px] text-white/55">الصورة العادية للغرفة — تظهر أعلى الروم وعلى بطاقة الشاشة الرئيسية فقط</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-white/60 text-sm">
                    <AvatarCircle
                      src={roomState.roomCover || APP_IMAGES.roomFriends}
                      alt={roomState.roomName}
                      sizeClass="w-10 h-10"
                      ringClass="border border-[#FFD700]/60"
                    />
                    <span className="text-xs text-[#FDE68A]/85 hidden sm:inline">تغيير مجاني</span>
                    <Camera className="w-4 h-4 text-[#FFD700]" />
                    <ChevronLeft className="w-4 h-4" />
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoomSubPage(null);
                    setShowRoomBgSheet(true);
                  }}
                  className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] cursor-pointer"
                >
                  <div className="text-right">
                    <span className="block text-base font-semibold text-white">خلفية الروم (خلف المايكات)</span>
                    <span className="block text-[11px] text-white/55">خلفية الأسد أو خلفيات المايكات المستقلة — لا تغيّر صورة الغرفة</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-white/60 text-sm">
                    <RoyalImage
                      src={activeRoomBackground}
                      alt="خلفية المايكات"
                      className="w-12 h-8 rounded-lg object-cover border border-[#FFD700]/45"
                    />
                    <ImageIcon className="w-4 h-4 text-purple-300" />
                    <ChevronLeft className="w-4 h-4" />
                  </div>
                </button>
                {[
                  { label: 'اسم الغرفة', val: roomState.roomName, action: () => setRoomSubPage('name') },
                  { label: 'العلامات / الوسم', val: roomState.roomTag, action: () => onUpdateRoom({ roomTag: roomState.roomTag === 'Party' ? 'Chat' : 'Party' }) },
                  { label: 'الموضوع', val: roomState.roomTopic, action: () => setRoomSubPage('topic') },
                  { label: 'الإدارة', val: `${roomState.admins.length}`, action: () => setRoomSubPage('admins') },
                  { label: 'سجل عمليات الغرفة', val: '', action: () => setRoomSubPage('logs') },
                  { label: 'المستخدمون المحظورون في الغرفة', val: `${roomState.bannedUsers.length}`, action: () => setRoomSubPage('banned') },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.action}
                    className="w-full py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] cursor-pointer"
                  >
                    <span className="text-base font-semibold text-white">{item.label}</span>
                    <div className="flex items-center gap-2 text-white/60 text-sm">
                      <span className="truncate max-w-[140px]">{item.val}</span>
                      <ChevronLeft className="w-4 h-4" />
                    </div>
                  </button>
                ))}
                <div className="py-4 flex items-center justify-between">
                  <span className="text-base font-semibold text-white">تأثير هدية الغرفة</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={roomState.giftEffects}
                    onClick={() => onUpdateRoom({ giftEffects: !roomState.giftEffects })}
                    className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer ${
                      roomState.giftEffects ? 'bg-[#9333EA]' : 'bg-white/20'
                    }`}
                  >
                    <span className={`absolute top-1 w-5 h-5 rounded-full bg-white ${roomState.giftEffects ? 'left-1' : 'right-1'}`} />
                  </button>
                </div>
              </div>
            )}

            {roomSubPage === 'name' && (
              <div className="space-y-4">
                <input
                  type="text"
                  maxLength={32}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="w-full h-12 rounded-xl bg-white/10 border border-white/15 px-4 text-white focus:outline-none focus:border-purple-400"
                />
                <p className="text-xs text-white/50">لا يزيد عن 32 حرفًا</p>
                <button
                  type="button"
                  onClick={() => {
                    if (nameDraft.trim()) {
                      onUpdateRoom({ roomName: nameDraft.trim() });
                      onAddLog(`تعديل اسم الغرفة إلى ${nameDraft.trim()}`);
                      setRoomSubPage('menu');
                      onToast('تم حفظ اسم الغرفة');
                    }
                  }}
                  className="w-full h-12 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#9333EA] font-bold text-white cursor-pointer"
                >
                  حفظ
                </button>
              </div>
            )}

            {roomSubPage === 'topic' && (
              <div className="space-y-4">
                <input
                  type="text"
                  maxLength={15}
                  value={topicDraft}
                  onChange={(e) => setTopicDraft(e.target.value)}
                  placeholder="يرجى تعيين موضوع الغرفة"
                  className="w-full h-12 rounded-xl bg-white/10 border border-white/15 px-4 text-white focus:outline-none focus:border-purple-400"
                />
                <textarea
                  rows={4}
                  maxLength={300}
                  value={topicDescDraft}
                  onChange={(e) => setTopicDescDraft(e.target.value)}
                  placeholder="يرجى ملء وصف الموضوع"
                  className="w-full rounded-xl bg-white/10 border border-white/15 p-4 text-white focus:outline-none focus:border-purple-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdateRoom({ roomTopic: topicDraft.trim(), roomTopicDesc: topicDescDraft.trim() });
                    onAddLog('تحديث موضوع الغرفة');
                    setRoomSubPage('menu');
                    onToast('تم حفظ الموضوع');
                  }}
                  className="w-full h-12 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#9333EA] font-bold text-white cursor-pointer"
                >
                  حفظ
                </button>
              </div>
            )}

            {roomSubPage === 'admins' && (
              <div className="space-y-3">
                {roomModerators.length === 0 ? (
                  <p className="py-12 text-center text-sm text-white/55">
                    لا يوجد مشرفون معينون حالياً. اضغط على أي مستخدم في الغرفة لتعيينه كمشرف.
                  </p>
                ) : (
                  roomModerators.map((modUid) => {
                    const modUser = users.find((u) => u.id === modUid);
                    const modName = modUser?.name || 'مشرف الغرفة';
                    return (
                      <div key={modUid} className="rounded-2xl bg-white/[0.05] p-4 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <AvatarCircle
                            src={modUser?.avatarSrc}
                            alt={modName}
                            initials={(modName[0] || 'م').toUpperCase()}
                            sizeClass="w-12 h-12"
                          />
                          <div>
                            <p className="font-bold text-white">{modName}</p>
                            <p className="text-xs text-white/55 tabular-nums">
                              ID:{modUser?.accountId || modUid.slice(0, 8)} · مشرف الغرفة
                            </p>
                          </div>
                        </div>
                        {(isHost || isOwnerEmail) && (
                          <button
                            type="button"
                            onClick={() => void handleToggleModerator(modUid, modName)}
                            className="px-4 py-1.5 rounded-full bg-rose-600/85 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                          >
                            إزالة
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {roomSubPage === 'logs' && (
              <div className="space-y-3">
                {roomState.logs.map((log) => (
                  <div key={log.id} className="rounded-2xl bg-white/[0.05] p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <History className="w-5 h-5 text-purple-300 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{log.user}</p>
                        <p className="text-xs text-white/70">{log.action}</p>
                      </div>
                    </div>
                    <span className="text-[11px] text-white/50 tabular-nums shrink-0">{log.time}</span>
                  </div>
                ))}
              </div>
            )}

            {roomSubPage === 'banned' && (
              <div className="space-y-3">
                {roomBannedUsers.length === 0 ? (
                  <p className="py-12 text-center text-white/50">لا يوجد مستخدمون في القائمة السوداء للغرفة</p>
                ) : (
                  roomBannedUsers.map((u) => (
                    <div key={u.uid} className="rounded-2xl bg-white/[0.05] p-4 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <AvatarCircle
                          src={u.avatar}
                          alt={u.displayName}
                          initials={(u.displayName[0] || 'م').toUpperCase()}
                          sizeClass="w-11 h-11"
                          ringClass="border border-rose-400/50"
                        />
                        <div>
                          <p className="font-bold text-white">{u.displayName}</p>
                          <p className="text-xs text-white/50 tabular-nums">
                            ID:{u.accountId || u.uid.slice(0, 8)} · {u.reason || 'محظور من الغرفة'}
                          </p>
                        </div>
                      </div>
                      {isHostOrMod && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await unbanUserFromRoomInFirestore(roomId, u.uid);
                            if (ok) {
                              onToast(`تمت إزالة ${u.displayName} من القائمة السوداء`);
                            }
                          }}
                          className="px-4 py-1.5 rounded-full bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer"
                        >
                          إزالة الحظر
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {/* Mini User Profile Bottom Sheet (Exact Video 4 Overlay Card!) */}
      {miniProfileUser && (() => {
        const latestUser = users.find((u) => u.id === miniProfileUser.id) ?? miniProfileUser;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setMiniProfileUser(null)}
          >
            <div
              className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#2A0E4D] via-[#1B0833] to-[#120424] border border-purple-300/40 overflow-hidden shadow-2xl pb-6"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Eagle decorative header backdrop */}
              <div className="relative h-16 overflow-hidden">
                <RoyalImage
                  src={APP_IMAGES.eaglePurpleBg}
                  alt="خلفية بطاقة المستخدم"
                  className="w-full h-full object-cover opacity-55"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/25 to-[#2A0E4D]" />
                <button
                  type="button"
                  onClick={() => {
                    setMiniProfileUser(null);
                    onOpenUserProfile?.(latestUser);
                  }}
                  aria-label="خيارات المستخدم"
                  className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/40 flex items-center justify-center text-white/85 cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Avatar & Identity (Tap to expand to Full Profile) */}
              <div className="px-5 -mt-10 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMiniProfileUser(null);
                    onOpenUserProfile?.(latestUser);
                  }}
                  className="group mx-auto block cursor-pointer"
                >
                  <div className="p-1 rounded-full bg-gradient-to-b from-[#FFF3B0] via-[#FFD700] to-[#9333EA] shadow-[0_0_24px_rgba(168,85,247,0.65)] inline-block">
                    <AvatarCircle
                      src={latestUser.avatarSrc}
                      alt={latestUser.name}
                      initials={latestUser.initials}
                      hue={latestUser.hue}
                      sizeClass="w-20 h-20"
                      ringClass="border-2 border-white/80"
                    />
                  </div>
                  <div className="flex items-center justify-center gap-2 mt-2.5">
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold text-white ${
                        latestUser.gender === 'female' ? 'bg-pink-500' : 'bg-blue-600'
                      }`}
                    >
                      {latestUser.gender === 'female' ? '♀' : '♂'} {latestUser.age}
                    </span>
                    <CountryFlag code={latestUser.country} className="w-5 h-3.5" />
                    <span className="text-lg font-extrabold text-white group-hover:text-[#FFE066] transition-colors">
                      {latestUser.name}
                    </span>
                  </div>
                </button>

                <div className="flex items-center justify-center gap-2 mt-2 flex-wrap">
                  <CharmMiniBadge level={latestUser.charmLevel} />
                  <WealthMiniBadge level={latestUser.wealthLevel} />
                  <button
                    type="button"
                    onClick={() => {
                      const shownId = latestUser.accountId || '';
                      if (!shownId) return;
                      navigator.clipboard?.writeText(shownId).catch(() => {});
                      onToast(`تم نسخ ID:${shownId}`);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-white/80 hover:text-[#FFD700] tabular-nums cursor-pointer"
                  >
                    <span dir="ltr">ID:{latestUser.accountId || '—'}</span>
                    <Copy className="w-3 h-3" />
                  </button>
                </div>

                {latestUser.isHost && (
                  <div className="flex justify-center mt-2">
                    <HostGoldBadge />
                  </div>
                )}

                {/* Send Gift CTA */}
                <button
                  type="button"
                  onClick={() => {
                    const userSeat = occupiedMicRecipients.find((r) => r.uid === latestUser.id);
                    if (userSeat) {
                      setSelectedRecipientSeats([userSeat.seatNum]);
                    }
                    setMiniProfileUser(null);
                    setShowGiftTray(true);
                  }}
                  className="w-full h-11 mt-5 rounded-full bg-gradient-to-l from-[#A855F7] via-[#7E22CE] to-[#6D28D9] border border-purple-200/40 text-white font-extrabold text-sm shadow-lg hover:brightness-110 cursor-pointer"
                >
                  أرسل هديتك الآن
                </button>

                {/* Host / Moderator Room Moderation Actions */}
                {isHostOrMod && latestUser.id !== profile.id && latestUser.id !== roomHostId && (() => {
                  const targetSeatEntry = occupiedMicRecipients.find((r) => r.uid === latestUser.id);
                  const targetIsMod = roomModerators.includes(latestUser.id);
                  return (
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      {targetSeatEntry && (
                        <button
                          type="button"
                          onClick={() => {
                            setMiniProfileUser(null);
                            void handleTakedownUserFromMic(
                              targetSeatEntry.seatNum,
                              latestUser.id,
                              latestUser.name,
                            );
                          }}
                          className="h-10 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ArrowDownCircle className="w-4 h-4" />
                          <span>تنزيل من المايك</span>
                        </button>
                      )}
                      {(isHost || isOwnerEmail) && (
                        <button
                          type="button"
                          onClick={() => void handleToggleModerator(latestUser.id, latestUser.name)}
                          className="h-10 rounded-2xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-300/40 text-purple-100 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Shield className="w-4 h-4" />
                          <span>{targetIsMod ? 'إزالة الإشراف' : 'تعيين مشرف'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleKickUserFromRoom({
                            uid: latestUser.id,
                            name: latestUser.name,
                            accountId: latestUser.accountId,
                            avatar: latestUser.avatarSrc,
                          })
                        }
                        className={`h-10 rounded-2xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/50 text-rose-200 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                          !targetSeatEntry && !(isHost || isOwnerEmail) ? 'col-span-2' : ''
                        }`}
                      >
                        <Ban className="w-4 h-4" />
                        <span>طرد (القائمة السوداء)</span>
                      </button>
                    </div>
                  );
                })()}

                {/* Bottom 3 Action Icons */}
                <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setMiniProfileUser(null);
                      if (onSendDirectMessage && profile.id && latestUser.id) {
                        const threadId = buildDmThreadId(profile.id, latestUser.id);
                        setInRoomMessagesView({ type: 'chat', threadId, peerDraft: latestUser });
                      } else {
                        onOpenChat?.(latestUser);
                      }
                    }}
                    className="flex flex-col items-center gap-1.5 text-white/90 hover:text-sky-300 cursor-pointer"
                  >
                    <MessageCircle className="w-5 h-5" />
                    <span className="text-xs font-bold">رسالة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleFollow?.(latestUser.id)}
                    className="flex flex-col items-center gap-1.5 text-white/90 hover:text-rose-300 cursor-pointer"
                  >
                    <Heart
                      className={`w-5 h-5 ${
                        latestUser.isFollowing ? 'text-rose-500 fill-rose-500' : ''
                      }`}
                    />
                    <span className="text-xs font-bold">
                      {latestUser.isFollowing ? 'التتبع' : 'متابعة'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setInputText((prev) => `${prev ? `${prev} ` : ''}@${latestUser.name} `);
                      setMiniProfileUser(null);
                    }}
                    className="flex flex-col items-center gap-1.5 text-white/90 hover:text-amber-300 cursor-pointer"
                  >
                    <AtSign className="w-5 h-5" />
                    <span className="text-xs font-bold">علامات</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Top 3-Circle Purple Exit / Minimize (Save) / Report Menu matching IMG_2171_044e78bc.png */}
      {showExitMenu && (
        <div
          className="fixed inset-0 z-50 bg-black/72 backdrop-blur-[3px] flex flex-col items-center pt-14 sm:pt-20 px-6"
          onClick={() => setShowExitMenu(false)}
        >
          <div
            className="w-full max-w-sm flex items-start justify-around gap-4"
            onClick={(e) => e.stopPropagation()}
            dir="ltr"
          >
            {/* Left Circle: Minimize / Save */}
            <button
              type="button"
              onClick={() => {
                setShowExitMenu(false);
                if (onMinimize) {
                  onMinimize();
                } else {
                  onExit();
                }
              }}
              aria-label="حفظ وتصغير الغرفة"
              className="flex flex-col items-center gap-2.5 group cursor-pointer active:scale-95 transition-transform"
            >
              <span className="w-20 h-20 rounded-full bg-gradient-to-b from-[#9333EA] to-[#7C3AED] shadow-[0_10px_28px_rgba(124,58,237,0.55)] border border-white/20 flex items-center justify-center text-white group-hover:brightness-110">
                <Shrink className="w-9 h-9 stroke-[2.4]" />
              </span>
              <span className="text-xs font-extrabold text-white/95 drop-shadow">حفظ</span>
            </button>

            {/* Center Circle: Leave Room */}
            <button
              type="button"
              onClick={() => {
                setShowExitMenu(false);
                void disconnectVoice();
                onExit();
              }}
              aria-label="مغادرة الغرفة"
              className="flex flex-col items-center gap-2.5 group cursor-pointer active:scale-95 transition-transform"
            >
              <span className="w-20 h-20 rounded-full bg-gradient-to-b from-[#9333EA] to-[#7C3AED] shadow-[0_10px_28px_rgba(124,58,237,0.55)] border border-white/20 flex items-center justify-center text-white group-hover:from-rose-600 group-hover:to-rose-700 transition-colors">
                <Power className="w-9 h-9 stroke-[2.4]" />
              </span>
              <span className="text-xs font-extrabold text-white/95 drop-shadow">مغادرة</span>
            </button>

            {/* Right Circle: Report Room */}
            <button
              type="button"
              onClick={() => {
                setShowExitMenu(false);
                setShowReportModal(true);
              }}
              aria-label="الإبلاغ عن الغرفة"
              className="flex flex-col items-center gap-2.5 group cursor-pointer active:scale-95 transition-transform"
            >
              <span className="w-20 h-20 rounded-full bg-gradient-to-b from-[#9333EA] to-[#7C3AED] shadow-[0_10px_28px_rgba(124,58,237,0.55)] border border-white/20 flex items-center justify-center text-white group-hover:brightness-110">
                <AlertTriangle className="w-9 h-9 stroke-[2.3]" />
              </span>
              <span className="text-xs font-extrabold text-white/95 drop-shadow">إبلاغ</span>
            </button>
          </div>
          <p className="mt-8 text-xs font-semibold text-white/60">اضغط في أي مكان للإغلاق</p>
        </div>
      )}

      {/* Room Report Modal (Real Firestore /reports write) */}
      {showReportModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !reportSubmitting && setShowReportModal(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (reportSubmitting) return;
              setReportSubmitting(true);
              try {
                await submitUserReport({
                  reporterUid: profile.id,
                  reporterName: profile.name,
                  targetType: 'room',
                  targetId: roomId,
                  targetName: roomState.roomName,
                  reason: reportReason,
                  details: reportDetails.trim() || undefined,
                });
                onToast('تم إرسال البلاغ للإدارة بنجاح.');
                setReportDetails('');
                setShowReportModal(false);
              } catch {
                onToast('تعذر إرسال البلاغ — تحقق من الاتصال.');
              } finally {
                setReportSubmitting(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#1A0926] border border-purple-400/40 p-6 shadow-2xl space-y-4 text-right"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300" />
                <span>الإبلاغ عن الغرفة</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-white/75">سبب البلاغ</span>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-11 rounded-xl bg-black/45 border border-white/15 px-3 text-sm text-white focus:outline-none focus:border-purple-400"
              >
                <option value="محتوى غير لائق داخل الغرفة" className="bg-[#1A0926]">محتوى غير لائق داخل الغرفة</option>
                <option value="إزعاج أو سب وقذف" className="bg-[#1A0926]">إزعاج أو سب وقذف</option>
                <option value="احتيال أو تلاعب بالشحن" className="bg-[#1A0926]">احتيال أو تلاعب بالشحن</option>
                <option value="انتحال شخصية" className="bg-[#1A0926]">انتحال شخصية</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-white/75">تفاصيل إضافية (اختياري)</span>
              <textarea
                rows={3}
                maxLength={500}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="اكتب ملاحظتك لمراجعة الإدارة..."
                className="w-full rounded-xl bg-black/45 border border-white/15 p-3 text-xs text-white focus:outline-none focus:border-purple-400"
              />
            </label>

            <button
              type="submit"
              disabled={reportSubmitting}
              className="w-full h-11 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] text-white text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              {reportSubmitting ? 'جارٍ الإرسال...' : 'إرسال البلاغ للإدارة'}
            </button>
          </form>
        </div>
      )}

      {/* In-Room Messages & Direct Chat Overlay (Reply without ever leaving the Voice Room!) */}
      {inRoomMessagesView && (
        <div
          className="fixed inset-0 z-[65] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center"
          onClick={() => setInRoomMessagesView(null)}
        >
          {inRoomMessagesView === 'list' && (
            <div
              className="w-full max-w-lg h-[82vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#140A1E] border-t sm:border border-[#FFD700]/35 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-5 h-5 text-sky-300" />
                  <h2 className="text-base font-extrabold text-white">الرسائل</h2>
                  <span className="text-[11px] text-purple-200/70">داخل الغرفة</span>
                </div>
                <button
                  type="button"
                  onClick={() => setInRoomMessagesView(null)}
                  aria-label="إغلاق الرسائل"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto royal-scroll p-4 space-y-4">
                {/* System & Team Shortcuts */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setInRoomMessagesView({ type: 'system', kind: 'system' })}
                    className="h-14 rounded-2xl bg-[#1F1230] hover:bg-[#2A1840] border border-[#FFD700]/25 px-3.5 flex items-center justify-between cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[#FFF3B0] shrink-0">
                        <Bell className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-bold text-white truncate">رسالة النظام</span>
                    </div>
                    {unreadNotificationsCount > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                        {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setInRoomMessagesView({ type: 'system', kind: 'team' })}
                    className="h-14 rounded-2xl bg-[#1F1230] hover:bg-[#2A1840] border border-[#FFD700]/25 px-3.5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[#FFF3B0] shrink-0">
                      <Volume2 className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-bold text-white truncate">رسالة الفريق</span>
                  </button>
                </div>

                {/* Private DM Threads */}
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 divide-y divide-white/[0.07] overflow-hidden">
                  {dmThreads.length === 0 ? (
                    <div className="py-12 px-4 text-center text-xs text-white/55">
                      لا توجد محادثات خاصة بعد
                    </div>
                  ) : (
                    dmThreads.map((thr) => (
                      <button
                        key={thr.id}
                        type="button"
                        onClick={() => setInRoomMessagesView({ type: 'chat', threadId: thr.id })}
                        className="w-full px-3.5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.05] transition-colors text-right cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <AvatarCircle
                            src={thr.avatarSrc}
                            alt={thr.name}
                            initials={thr.initials}
                            hue={thr.hue}
                            frameUrl={thr.peerFrameUrl}
                            frameKind={thr.peerFrameKind}
                            sizeClass="w-11 h-11"
                            ringClass="border border-[#FFD700]/40"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span className="text-sm font-bold text-white truncate">{thr.name}</span>
                              {(thr.vipTier ?? 0) > 0 && (
                                <VipMiniBadge tier={thr.vipTier!} className="scale-90 origin-right" />
                              )}
                            </div>
                            <p className="text-xs text-white/65 truncate">{thr.preview}</p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-[10px] text-white/50 tabular-nums whitespace-nowrap">
                            {thr.time}
                          </span>
                          {thr.unread > 0 && (
                            <span className="min-w-[18px] h-4.5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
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
          )}

          {typeof inRoomMessagesView === 'object' && inRoomMessagesView.type === 'system' && (
            <div
              className="w-full max-w-lg h-[86vh] rounded-t-3xl sm:rounded-3xl overflow-y-auto bg-[#070B18] border-t sm:border border-white/15 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <SystemChatScreen
                kind={inRoomMessagesView.kind}
                notifications={notifications}
                onOpenUser={(uid) => {
                  const found = users.find((u) => u.id === uid);
                  if (found) {
                    setInRoomMessagesView(null);
                    onOpenUserProfile?.(found);
                  }
                }}
                onMarkRead={(notifId) => onMarkNotificationRead?.(notifId)}
                onBack={() => setInRoomMessagesView('list')}
              />
            </div>
          )}

          {typeof inRoomMessagesView === 'object' && inRoomMessagesView.type === 'chat' && (() => {
            const existingThr = dmThreads.find((t) => t.id === inRoomMessagesView.threadId);
            const peerDraft = inRoomMessagesView.peerDraft;
            const thr: ChatThread | null =
              existingThr ||
              (peerDraft
                ? {
                    id: inRoomMessagesView.threadId,
                    peerUid: peerDraft.id,
                    peerFrameUrl: peerDraft.frameUrl,
                    peerFrameKind: peerDraft.frameKind,
                    name: peerDraft.name,
                    time: '',
                    preview: 'ابدأ المحادثة الآن',
                    unread: 0,
                    vipTier: peerDraft.vipTier,
                    initials: peerDraft.initials,
                    hue: peerDraft.hue,
                    avatarSrc: peerDraft.avatarSrc,
                    messages: [],
                  }
                : null);

            if (!thr) return null;

            const formattedMessages: ChatThread['messages'] = inRoomDmMessages.map((m) => {
              const dt = m.createdAt?.toDate?.();
              const time = dt
                ? `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
                : 'الآن';
              return {
                id: m.id,
                fromMe: m.senderUid === profile.id,
                text: m.text || '',
                time,
                type: m.type || 'text',
                imageUrl: m.imageUrl,
                audioUrl: m.audioUrl,
                audioDurationSec: m.audioDurationSec,
              };
            });

            return (
              <div
                className="relative w-full max-w-lg h-[88vh] rounded-t-3xl sm:rounded-3xl overflow-hidden bg-[#070B18] border-t sm:border border-white/15 shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setInRoomMessagesView(null)}
                  aria-label="العودة إلى الغرفة"
                  className="absolute top-3 left-3 z-30 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <div className="flex-1 overflow-y-auto">
                  <DirectChatScreen
                    thread={thr}
                    messagesOverride={formattedMessages}
                    onSend={(text) => void onSendDirectMessage?.(thr, text)}
                    onSendImage={
                      onSendDirectImage ? (file) => onSendDirectImage(thr, file) : undefined
                    }
                    onSendVoice={
                      onSendDirectVoice
                        ? (blob, mime, dur) => onSendDirectVoice(thr, blob, mime, dur)
                        : undefined
                    }
                    onOpenProfile={(peerUid) => {
                      const found = users.find((u) => u.id === peerUid);
                      if (found) {
                        setInRoomMessagesView(null);
                        onOpenUserProfile?.(found);
                      }
                    }}
                    onBack={() => setInRoomMessagesView('list')}
                  />
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Room Support Trophy Ranking Modal (Top 20 Wealth & Charm — Daily / Weekly / Monthly) */}
      <RoomTrophyRankingModal
        open={showRoomTrophyModal}
        onClose={() => setShowRoomTrophyModal(false)}
        roomCredits={roomGiftCredits}
        users={users}
        currentProfile={profile}
        onSelectUser={onOpenUserProfile}
      />

      {/* Real Room Viewers Eye Modal (Live seated + listening audience from Firestore) */}
      <RoomViewersListModal
        open={showRoomViewersModal}
        onClose={() => setShowRoomViewersModal(false)}
        viewers={realRoomViewers}
        onSelectUser={onOpenUserProfile}
      />
    </div>
  );
};
