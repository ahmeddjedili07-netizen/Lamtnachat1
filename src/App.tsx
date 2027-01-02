import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { linkWithPopup, onAuthStateChanged, sendEmailVerification, signOut, updateProfile as updateAuthProfile, type User } from 'firebase/auth';
import {
  ShieldCheck,
  Ban,
  Radio,
  Power,
  Globe,
  Mic,
  MicOff,
} from 'lucide-react';
import { APP_IMAGES, INITIAL_STATE, LEGACY_PLAIN_ROOM_BG } from './data/assets';
import { getCountryNameAr } from './data/countries';
import { auth, authPersistenceReady, googleProvider, testFirestoreConnection } from './lib/firebase';
import { signOutNativeGoogleIfNeeded } from './lib/nativeGoogleAuth';
import { useLiveKitVoiceRoom } from './lib/livekitVoice';
import { deleteFirestoreMediaUrl, isFirestoreMediaUrl } from './services/firestoreMediaStore';
import {
  computeDiamondExchangeQuote,
  ensureUserWalletDoc,
  exchangeDiamondsInFirestore,
  isLegacySyntheticEmail,
  isUnverifiedOwnerEmail,
  isUserAdminEmail,
  resolveDisplayEmail,
  spendCoinsForGiftInFirestore,
  subscribeUserInvoices,
  subscribeUserWallet,
  type DiamondExchangeMode,
  type FirestoreUserWallet,
} from './lib/walletFirestore';
import {
  createDefaultAppPricingConfig,
  createDefaultMonthEndBonusConfig,
  createDefaultVipMonthEndBonusConfig,
  subscribeAppPricingConfig,
  subscribeMonthEndBonusConfig,
  subscribeVipMonthEndBonusConfig,
  type AppPricingConfig,
  type MonthEndBonusConfig,
  type VipMonthEndBonusConfig,
} from './lib/pricingConfig';
import {
  blockUserInFirestore,
  buildDmThreadId,
  checkIsDelegatedAdmin,
  checkIsUserBannedInRoom,
  createRealRoom,
  ensurePersonalRoomInFirestore,
  fetchPublicProfilesByIds,
  fetchUserSocialGraph,
  heartbeatRoomSessionInFirestore,
  joinRoomSessionInFirestore,
  leaveRoomSessionInFirestore,
  mapPublicProfileToSocialUser,
  mapVoiceRoomDocToSummary,
  markDmThreadReadInFirestore,
  markNotificationReadInFirestore,
  resolveEffectivePublicPhotoUrl,
  ROOM_IDLE_HIDE_MS,
  sendDirectMessageInFirestore,
  subscribeAgencyConfig,
  subscribeAndClaimIncomingGiftDiamonds,
  subscribeDmMessages,
  subscribeGlobalGiftCredits,
  subscribeMyDmThreads,
  subscribeMyNotifications,
  subscribeMyProfileVisitors,
  subscribeMySocialGraph,
  subscribeOwnPublicProfile,
  subscribePublicProfiles,
  subscribeRooms,
  subscribeRoomSeats,
  subscribeUserRelations,
  syncEquippedLoadoutToFirestore,
  toggleFollowInFirestore,
  unblockUserInFirestore,
  updateOwnProfileInFirestore,
  updateRoomSeatStateInFirestore,
  updateRoomSettingsInFirestore,
  type FirestoreDmMessage,
  type FirestoreDmThread,
  type GiftCreditLeaderboardRow,
  type ProfileVisitDoc,
  type PublicProfileDoc,
  type RoomSeatDoc,
  type SocialGraphSnapshot,
  type SystemNotificationDoc,
  type VoiceRoomDoc,
} from './lib/appFirestore';
import {
  uploadUserImageToStorage,
  uploadVoiceBlobToStorage,
} from './services/userMediaUpload';
import {
  executeCoinToVipConversion,
  executeVipMaintenance,
  executeVipUpgrade,
  getRemainingDays,
} from './utils/vipEngine';
import type {
  AppState,
  ChatThread,
  CountryCode,
  NavTab,
  RoomSettingsState,
  RoomSummary,
  ScreenRoute,
  SocialUser,
  UserProfile,
  VipLevelNumber,
  VipPrivacySettings,
} from './types/app';
import { RoyalImage } from './components/AvatarWithFrame';
import { BottomNavRoyalIcon } from './components/LuxuryAssets';
import { ToastBanner } from './components/Toast';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  AppPermissionsModal,
  hasCompletedAppPermissions,
} from './components/AppPermissionsModal';
import { AuthScreen } from './screens/AuthScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { OfficialWebsiteScreen } from './screens/OfficialWebsiteScreen';
import { OwnerAdminScreen } from './screens/OwnerAdminScreen';
import { OwnerManagementPanel } from './screens/OwnerManagementPanel';
import { ProfileHubScreen } from './screens/ProfileHubScreen';
import { LevelsScreen } from './screens/LevelsScreen';
import { PublicProfileScreen } from './screens/PublicProfileScreen';
import { EditProfileScreen } from './screens/EditProfileScreen';
import { WalletScreen } from './screens/WalletScreen';
import { DiscoveryScreen } from './screens/DiscoveryScreen';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { SvipClubScreen } from './screens/SvipClubScreen';
import { VipCenterScreen } from './screens/VipCenterScreen';
import { RechargeAgencyScreen } from './screens/RechargeAgencyScreen';
import { RechargeAgencyAdminScreen } from './screens/RechargeAgencyAdminScreen';
import {
  ensureOwnerRechargeAgencyInFirestore,
  subscribeMyRechargeAgencyDoc,
} from './lib/rechargeAgencyFirestore';
import type { RechargeAgencyAccount } from './types/rechargeAgency';
import { startGlobalAppPreSync } from './services/wessalStorage';
import {
  getEquippedStoreLoadout,
  inventoryToLoadout,
  isOwnedAssetActive,
  loadUserStoreInventory,
  subscribeUserStoreInventoryCloud,
  type EquippedStoreLoadout,
  type OwnedStoreAsset,
} from './utils/storeInventory';
import { VoiceRoomScreen } from './screens/VoiceRoomScreen';
import { MyBagScreen } from './screens/MyBagScreen';
import {
  DirectChatScreen,
  MessagesScreen,
  SystemChatScreen,
} from './screens/MessagesScreen';
import {
  AgencyScreen,
  BlacklistScreen,
  LanguageScreen,
  MedalsScreen,
  MyEventsScreen,
  SearchScreen,
  SettingsScreen,
  ShopScreen,
  UserListScreen,
  VipSettingsScreen,
} from './screens/VipSettingsScreens';

const ROOM_SETTINGS_STORAGE_KEY = 'lamtna_room_settings_v1';
const VALID_MIC_LAYOUTS = new Set<number>([5, 9, 10, 15, 17, 20, 24, 30]);

type PersistedRoomPrefs = Partial<
  Pick<
    RoomSettingsState,
    | 'micLayout'
    | 'micAppearance'
    | 'roomCover'
    | 'roomCoverExpiresAt'
    | 'roomBackground'
    | 'roomBackgroundExpiresAt'
    | 'roomName'
    | 'roomTopic'
    | 'roomTopicDesc'
    | 'roomTag'
    | 'isLocked'
    | 'lockPin'
    | 'giftEffects'
    | 'giftSounds'
    | 'textChatEnabled'
    | 'publicScreenFloating'
  >
>;

function readAllSavedRoomPrefs(): Record<string, PersistedRoomPrefs> {
  try {
    const raw = window.localStorage.getItem(ROOM_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PersistedRoomPrefs>) : {};
  } catch {
    return {};
  }
}

function writeSavedRoomPrefs(roomId: string, patch: PersistedRoomPrefs): void {
  try {
    const all = readAllSavedRoomPrefs();
    all[roomId] = { ...(all[roomId] || {}), ...patch };
    window.localStorage.setItem(ROOM_SETTINGS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

function isWebsiteUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search);
  return /^\/(download|site|website)(\/|$)/i.test(path) || params.get('site') === '1' || params.get('download') === '1';
}

const MobilePhoneShell: React.FC<{
  children: React.ReactNode;
  onOpenWebsite?: () => void;
}> = ({ children, onOpenWebsite }) => (
  <div
    dir="rtl"
    className="min-h-[100dvh] w-full bg-[#06020C] sm:bg-[radial-gradient(ellipse_at_top,#1B0933_0%,#090312_55%,#040108_100%)] sm:flex sm:items-center sm:justify-center sm:py-3 relative"
  >
    {/* Subtle desktop-only shortcut to Official Website / Android Download */}
    {onOpenWebsite && (
      <button
        type="button"
        onClick={onOpenWebsite}
        className="hidden lg:inline-flex items-center gap-2 fixed top-4 left-4 z-50 h-10 px-4 rounded-2xl bg-[#19092C]/90 hover:bg-[#240D3F] border border-[#FFD700]/35 text-xs font-extrabold text-[#FFE066] shadow-xl backdrop-blur-md transition-colors cursor-pointer"
      >
        <Globe className="w-4 h-4" />
        <span>الموقع الرسمي وتحميل أندرويد</span>
      </button>
    )}

    <div
      id="lamtna-mobile-shell"
      className="relative w-full min-h-[100dvh] sm:min-h-0 sm:max-w-[430px] sm:h-[min(100dvh-24px,932px)] sm:rounded-[34px] sm:border sm:border-white/15 sm:shadow-[0_28px_90px_rgba(0,0,0,0.85)] sm:overflow-hidden overflow-x-hidden bg-[#0B0614] sm:[transform:translate3d(0,0,0)]"
    >
      <div className="w-full min-h-[100dvh] sm:min-h-0 sm:h-full sm:overflow-y-auto sm:overflow-x-hidden">
        <OfflineIndicator />
        {children}
      </div>
    </div>
  </div>
);

export default function App() {
  const [isWebsiteMode, setIsWebsiteMode] = useState<boolean>(() => isWebsiteUrl());
  const [state, setState] = useState<AppState>(() => {
    const allPrefs = typeof window !== 'undefined' ? readAllSavedRoomPrefs() : {};
    const lastDefault = allPrefs.__default__;
    if (!lastDefault) return INITIAL_STATE;
    return {
      ...INITIAL_STATE,
      roomState: {
        ...INITIAL_STATE.roomState,
        ...lastDefault,
      },
    };
  });
  const [history, setHistory] = useState<ScreenRoute[]>([{ name: 'tabs', tab: 'profile' }]);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => setIsWebsiteMode(isWebsiteUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openOfficialWebsite = useCallback(() => {
    if (typeof window !== 'undefined' && !/^\/download/i.test(window.location.pathname)) {
      window.history.pushState({}, '', '/download');
    }
    setIsWebsiteMode(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const enterMobileApp = useCallback(() => {
    if (typeof window !== 'undefined' && isWebsiteUrl()) {
      window.history.pushState({}, '', '/');
    }
    setIsWebsiteMode(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firestoreWallet, setFirestoreWallet] = useState<FirestoreUserWallet | null>(null);
  const [isDelegatedAdmin, setIsDelegatedAdmin] = useState(false);
  const [permissionsModalDismissed, setPermissionsModalDismissed] = useState(false);

  useEffect(() => {
    setPermissionsModalDismissed(false);
  }, [firebaseUser?.uid]);

  const [liveRooms, setLiveRooms] = useState<VoiceRoomDoc[]>([]);
  const [globalGiftCredits, setGlobalGiftCredits] = useState<GiftCreditLeaderboardRow[]>([]);
  const [discoveryClockMs, setDiscoveryClockMs] = useState<number>(() => Date.now());
  const [publicProfiles, setPublicProfiles] = useState<PublicProfileDoc[]>([]);
  const [myOwnPublicProfileDoc, setMyOwnPublicProfileDoc] = useState<PublicProfileDoc | null>(null);
  const [followDocs, setFollowDocs] = useState<
    { targetUid: string; displayName: string; country?: string }[]
  >([]);
  const followIds = useMemo(() => followDocs.map((i) => i.targetUid), [followDocs]);
  const [extraProfiles, setExtraProfiles] = useState<PublicProfileDoc[]>([]);
  const [joinedRoomSeats, setJoinedRoomSeats] = useState<Record<number, RoomSeatDoc>>({});
  const [myJoinedRoomMuted, setMyJoinedRoomMuted] = useState(false);
  const [socialGraph, setSocialGraph] = useState<SocialGraphSnapshot>({
    followingIds: [],
    followerIds: [],
    friendIds: [],
  });
  const [dmThreadsDocs, setDmThreadsDocs] = useState<FirestoreDmThread[]>([]);
  const [activeThreadMessages, setActiveThreadMessages] = useState<FirestoreDmMessage[]>([]);
  const [activeChatPeerDraft, setActiveChatPeerDraft] = useState<SocialUser | null>(null);
  const [myNotifications, setMyNotifications] = useState<SystemNotificationDoc[]>([]);
  const [myVisitors, setMyVisitors] = useState<ProfileVisitDoc[]>([]);
  const [otherUserListGraph, setOtherUserListGraph] = useState<SocialGraphSnapshot | null>(null);
  const [blockDocs, setBlockDocs] = useState<
    { targetUid: string; displayName: string; country?: string }[]
  >([]);
  const [equippedLoadout, setEquippedLoadout] = useState<EquippedStoreLoadout>({
    frame: null,
    entry: null,
    wave: null,
    bubble: null,
    banner: null,
    profileCard: null,
  });
  const [appPricingConfig, setAppPricingConfig] = useState<AppPricingConfig>(() =>
    createDefaultAppPricingConfig()
  );
  const [monthEndBonusConfig, setMonthEndBonusConfig] = useState<MonthEndBonusConfig>(() =>
    createDefaultMonthEndBonusConfig()
  );
  const [vipMonthEndBonusConfig, setVipMonthEndBonusConfig] = useState<VipMonthEndBonusConfig>(() =>
    createDefaultVipMonthEndBonusConfig()
  );
  const [earnedMonthlyBonusCoins, setEarnedMonthlyBonusCoins] = useState(0);
  const [earnedMonthlyBonusVipPoints, setEarnedMonthlyBonusVipPoints] = useState(0);
  const [minimizedRoom, setMinimizedRoom] = useState<RoomSummary | null>(null);
  const [joinedRoomId, setJoinedRoomId] = useState<string | null>(null);
  const [myRechargeAgency, setMyRechargeAgency] = useState<RechargeAgencyAccount | null>(null);
  const myRechargeAgencyRef = useRef<RechargeAgencyAccount | null>(null);
  const ownerAgencyEnsuredUidRef = useRef<string | null>(null);

  const currentRoute = history[history.length - 1];
  const isOwnerEmail = isUserAdminEmail(firebaseUser, firestoreWallet);
  const isOwnerOrAdmin = isOwnerEmail || isDelegatedAdmin;
  const hasActiveRechargeAgency = Boolean(myRechargeAgency && myRechargeAgency.status === 'active');
  const displayUserEmail = resolveDisplayEmail(firebaseUser, firestoreWallet);
  const isLegacySession = isLegacySyntheticEmail(firebaseUser?.email);
  const needsOwnerEmailVerification = !isOwnerEmail && isUnverifiedOwnerEmail(firebaseUser);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  // Auth Readiness Gate (explicitly wait for persistent storage setup before checking session)
  useEffect(() => {
    let cancelled = false;
    let unsubAuth: (() => void) | undefined;
    void authPersistenceReady.finally(() => {
      if (cancelled) return;
      unsubAuth = onAuthStateChanged(auth, async (user) => {
        setFirebaseUser(user);
        setAuthReady(true);
        if (user) {
          void testFirestoreConnection().then((status) => {
            if (status === 'quota_exceeded') {
              showToast('تم استهلاك حصة القراءة اليومية المجانية في Firestore — سيتم التصفير منتصف الليل بتوقيت Pacific أو بعد ترقية الخطة.');
            }
          });
          try {
            await ensureUserWalletDoc(user);
          } catch (e) {
            console.error('Failed to sync account doc:', e);
            const msg = e instanceof Error ? e.message : String(e);
            if (msg.includes('Quota') || msg.includes('resource-exhausted') || msg.includes('RESOURCE_EXHAUSTED')) {
              showToast('تعذر تحميل بيانات الحساب لأن حصة القراءة اليومية المجانية في Firestore ممتلئة حالياً.');
            }
          }
          const delegated = await checkIsDelegatedAdmin(user.uid);
          setIsDelegatedAdmin(delegated);
          const eq = getEquippedStoreLoadout(user.uid);
          setEquippedLoadout(eq);
          const inv = loadUserStoreInventory(user.uid);
          const items = Object.values(inv.items);
          const ownedFramesCount = items.filter((i) => i.sectionId === 'frames').length;
          const ownedVehiclesCount = items.filter((i) => i.sectionId === 'entries').length;
          // Only push local loadout to Firestore if this device actually has equipped items
          // (never overwrite saved Firestore frames/waves with an empty fresh-device localStorage!)
          if (eq.frame || eq.entry || eq.wave || eq.bubble || eq.banner) {
            void syncEquippedLoadoutToFirestore(user.uid, eq, {
              ownedFramesCount,
              ownedVehiclesCount,
            });
          }
        } else {
          setFirestoreWallet(null);
          setIsDelegatedAdmin(false);
          setEquippedLoadout({
            frame: null,
            entry: null,
            wave: null,
            bubble: null,
            banner: null,
            profileCard: null,
          });
          setLiveRooms([]);
          setGlobalGiftCredits([]);
          setPublicProfiles([]);
          setExtraProfiles([]);
          setMyOwnPublicProfileDoc(null);
          setFollowDocs([]);
          setSocialGraph({ followingIds: [], followerIds: [], friendIds: [] });
          setJoinedRoomSeats({});
          setDmThreadsDocs([]);
          setActiveThreadMessages([]);
          setActiveChatPeerDraft(null);
          setMyNotifications([]);
          setMyVisitors([]);
          setOtherUserListGraph(null);
          setBlockDocs([]);
          setMinimizedRoom(null);
          setJoinedRoomId(null);
          setMyRechargeAgency(null);
          myRechargeAgencyRef.current = null;
          ownerAgencyEnsuredUidRef.current = null;
          setState(INITIAL_STATE);
          setHistory([{ name: 'tabs', tab: 'profile' }]);
        }
      });
    });
    return () => {
      cancelled = true;
      unsubAuth?.();
    };
  }, []);

  // Live Firestore subscriptions for authenticated user
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;

    const unsubWallet = subscribeUserWallet(uid, (wallet) => {
      setFirestoreWallet(wallet);
      if (wallet) {
        const activeAgency = myRechargeAgencyRef.current;
        const resolvedCoins =
          activeAgency && activeAgency.status === 'active'
            ? wallet.coins === 0 && activeAgency.coinBalance > 0
              ? activeAgency.coinBalance
              : wallet.coins
            : wallet.coins;
        setState((prev) => ({
          ...prev,
          coins: resolvedCoins,
          diamonds: wallet.diamonds,
          vipSystem: {
            ...prev.vipSystem,
            vipPoints: wallet.vipPoints,
            currentTier: wallet.vipTier,
          },
          profile: {
            ...prev.profile,
            id: uid,
            accountId: wallet.accountId || prev.profile.accountId,
            name: wallet.displayName || prev.profile.name,
            country: (wallet.country as CountryCode) || prev.profile.country,
            countryName: getCountryNameAr((wallet.country as CountryCode) || prev.profile.country),
            gender: wallet.gender || prev.profile.gender,
            age: typeof wallet.age === 'number' && wallet.age >= 13 ? wallet.age : prev.profile.age,
            bio: wallet.bio ?? prev.profile.bio,
            avatar: prev.profile.avatar || firebaseUser.photoURL || '',
            vipTier: wallet.vipTier,
          },
        }));
      }
    });

    const unsubMyRechargeAgency = subscribeMyRechargeAgencyDoc(uid, (agency) => {
      myRechargeAgencyRef.current = agency;
      setMyRechargeAgency(agency);
    });

    const unsubRooms = subscribeRooms(setLiveRooms);
    const unsubGlobalGifts = subscribeGlobalGiftCredits(setGlobalGiftCredits);
    const unsubClaimDiamonds = subscribeAndClaimIncomingGiftDiamonds(uid, (claimed) => {
      showToast(`وصلتك هدية بقيمة +${claimed.toLocaleString('en-US')} ألماسة`);
    });
    const unsubStoreInv = subscribeUserStoreInventoryCloud(uid, (mergedInv) => {
      const nextEq = inventoryToLoadout(mergedInv);
      setEquippedLoadout((prev) => {
        const pickSlot = (slot: 'frame' | 'wave' | 'entry' | 'bubble' | 'banner') => {
          if (nextEq[slot]) return nextEq[slot];
          // If cloud explicitly unequipped this slot (null), respect it unless user has a remote-only active item
          if (mergedInv.equipped?.[slot] === null && prev[slot] && !prev[slot]?.fullPath.startsWith('firestore:')) {
            return null;
          }
          if (prev[slot] && isOwnedAssetActive(prev[slot])) return prev[slot];
          return null;
        };
        const merged: EquippedStoreLoadout = {
          frame: pickSlot('frame'),
          wave: pickSlot('wave'),
          entry: pickSlot('entry'),
          bubble: pickSlot('bubble'),
          banner: pickSlot('banner'),
          profileCard: nextEq.profileCard ?? prev.profileCard ?? null,
        };
        lastRemoteLoadoutRef.current = {
          frame: merged.frame?.url || '',
          wave: merged.wave?.url || '',
          entry: merged.entry?.url || '',
          bubble: merged.bubble?.url || '',
          banner: merged.banner?.url || '',
        };
        return merged;
      });
    });
    const unsubMyPublicProfile = subscribeOwnPublicProfile(uid, setMyOwnPublicProfileDoc);
    const unsubProfiles = subscribePublicProfiles(setPublicProfiles);
    const unsubFollows = subscribeUserRelations(uid, 'follows', (items) => {
      setFollowDocs(items);
    });
    const unsubSocial = subscribeMySocialGraph(uid, setSocialGraph);
    const unsubDmThreads = subscribeMyDmThreads(uid, setDmThreadsDocs);
    const unsubNotifs = subscribeMyNotifications(uid, setMyNotifications);
    const unsubVisitors = subscribeMyProfileVisitors(uid, setMyVisitors);
    const unsubBlocks = subscribeUserRelations(uid, 'blocks', setBlockDocs);
    const unsubAgency = subscribeAgencyConfig((cfg) => {
      if (!cfg) return;
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          agencyName: cfg.agencyName || '',
          agencyId: cfg.agencyId || '',
        },
      }));
    });

    const unsubPricing = subscribeAppPricingConfig(setAppPricingConfig);
    const unsubMonthEnd = subscribeMonthEndBonusConfig(setMonthEndBonusConfig);
    const unsubVipMonthEnd = subscribeVipMonthEndBonusConfig(setVipMonthEndBonusConfig);
    const unsubInvoices = subscribeUserInvoices(uid, (invs) => {
      const now = new Date();
      let totalCoins = 0;
      let totalVip = 0;
      for (const inv of invs) {
        if (inv.status !== 'completed') continue;
        const dt = inv.createdAt?.toDate?.();
        if (!dt || dt.getMonth() !== now.getMonth() || dt.getFullYear() !== now.getFullYear()) continue;
        if (inv.title?.includes('عرض نهاية الشهر')) {
          totalCoins += Math.max(0, Number(inv.deltaCoins ?? 0));
        }
        if (inv.title?.includes('نقاط VIP نهاية الشهر')) {
          totalVip += Math.max(0, Number(inv.deltaVipPoints ?? 0));
        }
      }
      setEarnedMonthlyBonusCoins(totalCoins);
      setEarnedMonthlyBonusVipPoints(totalVip);
    });

    return () => {
      unsubWallet();
      unsubMyRechargeAgency();
      unsubRooms();
      unsubGlobalGifts();
      unsubClaimDiamonds();
      unsubStoreInv();
      unsubMyPublicProfile();
      unsubProfiles();
      unsubFollows();
      unsubSocial();
      unsubDmThreads();
      unsubNotifs();
      unsubVisitors();
      unsubBlocks();
      unsubAgency();
      unsubPricing();
      unsubMonthEnd();
      unsubVipMonthEnd();
      unsubInvoices();
    };
  }, [firebaseUser]);

  // Keep non-owner active Recharge Agency coin balance synchronized 1:1 with Wallet / Gift Box / Store
  useEffect(() => {
    if (isOwnerEmail) return;
    if (myRechargeAgency && myRechargeAgency.status === 'active') {
      setState((prev) =>
        prev.coins === myRechargeAgency.coinBalance
          ? prev
          : { ...prev, coins: myRechargeAgency.coinBalance },
      );
    }
  }, [myRechargeAgency, isOwnerEmail]);

  // Permanently auto-persist an active Level 7 Recharge Agency in Firestore for both official owner accounts
  useEffect(() => {
    if (!firebaseUser || !isOwnerEmail) return;
    if (ownerAgencyEnsuredUidRef.current === firebaseUser.uid) return;
    ownerAgencyEnsuredUidRef.current = firebaseUser.uid;
    void ensureOwnerRechargeAgencyInFirestore({
      uid: firebaseUser.uid,
      accountId: firestoreWallet?.accountId,
      ownerName: firestoreWallet?.displayName || firebaseUser.displayName || 'مالك المنصة',
    });
  }, [firebaseUser, isOwnerEmail, firestoreWallet?.accountId, firestoreWallet?.displayName]);

  // Real-time messages subscription for active Direct Chat thread
  const activeDmThreadId = currentRoute.name === 'directChat' ? currentRoute.threadId : null;
  useEffect(() => {
    if (!activeDmThreadId || !firebaseUser) {
      setActiveThreadMessages([]);
      return;
    }
    void markDmThreadReadInFirestore(activeDmThreadId, firebaseUser.uid);
    return subscribeDmMessages(activeDmThreadId, (msgs) => {
      setActiveThreadMessages(msgs);
      void markDmThreadReadInFirestore(activeDmThreadId, firebaseUser.uid);
    });
  }, [activeDmThreadId, firebaseUser]);

  // Fetch another user's real social graph when opening their followers/following/friends list
  const userListTargetId =
    currentRoute.name === 'userList' &&
    currentRoute.userId &&
    currentRoute.userId !== firebaseUser?.uid
      ? currentRoute.userId
      : null;
  useEffect(() => {
    if (!userListTargetId) {
      setOtherUserListGraph(null);
      return;
    }
    let cancelled = false;
    fetchUserSocialGraph(userListTargetId).then((g) => {
      if (!cancelled) setOtherUserListGraph(g);
    });
    return () => {
      cancelled = true;
    };
  }, [userListTargetId]);

  // Tick discovery clock every 30s so idle/abandoned ghost rooms drop automatically
  useEffect(() => {
    const timer = window.setInterval(() => setDiscoveryClockMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Total real gift support per room from giftDiamondCredits
  const roomSupportByRoomId = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const row of globalGiftCredits) {
      const rid = (row.roomId || '').trim();
      if (!rid || rid === 'wallet' || rid === '__default__') continue;
      const amt = Math.max(0, Number(row.diamondsAwarded ?? 0));
      if (amt <= 0) continue;
      totals[rid] = (totals[rid] || 0) + amt;
    }
    return totals;
  }, [globalGiftCredits]);

  // Derived real rooms deduplicated strictly 1 per host (always preferring canonical /rooms/{hostId})
  // Sorted strictly by real support (supportCoins) desc -> active listeners desc -> most recently active desc
  const rankedRoomsWithMeta = useMemo(() => {
    const byHost = new Map<string, VoiceRoomDoc>();
    for (const r of liveRooms) {
      const key = r.hostId || r.id;
      const existing = byHost.get(key);
      if (!existing) {
        byHost.set(key, r);
        continue;
      }
      const existingIsCanonical = existing.id === existing.hostId;
      const nextIsCanonical = r.id === r.hostId;
      if (nextIsCanonical && !existingIsCanonical) {
        byHost.set(key, r);
        continue;
      }
      if (existingIsCanonical && !nextIsCanonical) {
        continue;
      }
      const existingListeners = Number(existing.listeners ?? 0);
      const nextListeners = Number(r.listeners ?? 0);
      const existingMs = existing.updatedAt?.toMillis?.() ?? 0;
      const nextMs = r.updatedAt?.toMillis?.() ?? 0;
      if (nextListeners > existingListeners || (nextListeners === existingListeners && nextMs > existingMs)) {
        byHost.set(key, r);
      }
    }
    const hostCountryByUid = new Map<string, string>();
    for (const p of publicProfiles) {
      if (p.uid && p.country) {
        hostCountryByUid.set(p.uid, p.country);
      }
    }
    return Array.from(byHost.values())
      .map((r) => {
        const supportCoins =
          (roomSupportByRoomId[r.id] || 0) +
          (r.hostId && r.hostId !== r.id ? roomSupportByRoomId[r.hostId] || 0 : 0);
        const updatedAtMs = r.updatedAt?.toMillis?.() ?? 0;
        const listeners = Math.max(0, Number(r.listeners ?? 0));
        return { raw: r, supportCoins, updatedAtMs, listeners };
      })
      .sort((a, b) => {
        if (b.supportCoins !== a.supportCoins) return b.supportCoins - a.supportCoins;
        if (b.listeners !== a.listeners) return b.listeners - a.listeners;
        return b.updatedAtMs - a.updatedAtMs;
      })
      .map((item, i) => {
        const hostCountry = hostCountryByUid.get(item.raw.hostId || item.raw.id) as CountryCode | undefined;
        const summary = mapVoiceRoomDocToSummary(
          hostCountry ? { ...item.raw, country: hostCountry } : item.raw,
          i,
        );
        return {
          summary: {
            ...summary,
            supportCoins: item.supportCoins,
          } as RoomSummary,
          updatedAtMs: item.updatedAtMs,
        };
      });
  }, [liveRooms, publicProfiles, roomSupportByRoomId]);

  const allSearchableRooms: RoomSummary[] = useMemo(
    () => rankedRoomsWithMeta.map((item) => item.summary),
    [rankedRoomsWithMeta],
  );

  // Active rooms displayed on Discovery: strictly >0 listeners & not abandoned (>5 min without heartbeat/update)
  // Highest real supportCoins rooms ALWAYS stay at the top.
  const mappedRooms: RoomSummary[] = useMemo(
    () =>
      rankedRoomsWithMeta
        .filter((item) => {
          if (item.summary.listeners <= 0) return false;
          if (item.updatedAtMs > 0 && discoveryClockMs - item.updatedAtMs > ROOM_IDLE_HIDE_MS) {
            return false;
          }
          return true;
        })
        .map((item, i) => ({
          ...item.summary,
          rank: i === 0 ? 1 : i === 1 ? 2 : i === 2 ? 3 : undefined,
        })),
    [rankedRoomsWithMeta, discoveryClockMs],
  );

  // One-time automatic migration: clean up any legacy duplicate room-* docs owned by this user & backfill unique roomNumber
  const personalRoomMigrationRef = useRef<string>('');
  useEffect(() => {
    if (!firebaseUser) return;
    const myRooms = liveRooms.filter((r) => r.hostId === firebaseUser.uid || r.id === firebaseUser.uid);
    if (myRooms.length === 0) return;
    const hasLegacyDuplicate = myRooms.some((r) => r.id !== firebaseUser.uid);
    const canonicalDoc = myRooms.find((r) => r.id === firebaseUser.uid);
    const needsRoomNumber = !canonicalDoc || !canonicalDoc.roomNumber;
    if (!hasLegacyDuplicate && !needsRoomNumber) return;
    const migrationKey = `${firebaseUser.uid}:${hasLegacyDuplicate ? 'dup' : 'ok'}:${canonicalDoc?.roomNumber || 'none'}`;
    if (personalRoomMigrationRef.current === migrationKey) return;
    personalRoomMigrationRef.current = migrationKey;
    const savedOwnPrefs = readAllSavedRoomPrefs()[firebaseUser.uid];
    void ensurePersonalRoomInFirestore(firebaseUser.uid, {
      uid: firebaseUser.uid,
      name: firestoreWallet?.displayName || firebaseUser.displayName || 'مستخدم',
      accountId: firestoreWallet?.accountId,
      country: firestoreWallet?.country || 'DZ',
      title: canonicalDoc?.title || savedOwnPrefs?.roomName || myRooms[0]?.title,
      coverUrl: canonicalDoc?.coverUrl || savedOwnPrefs?.roomCover || state.customRoomCovers[firebaseUser.uid],
    });
  }, [firebaseUser, liveRooms, firestoreWallet?.displayName, firestoreWallet?.accountId, firestoreWallet?.country, state.customRoomCovers]);

  const followSet = useMemo(
    () => new Set([...followIds, ...socialGraph.followingIds]),
    [followIds, socialGraph.followingIds]
  );

  // Merge subscribed publicProfiles with any individually hydrated missing profiles
  const allPublicProfiles = useMemo(() => {
    const byUid = new Map<string, PublicProfileDoc>();
    for (const p of publicProfiles) {
      if (p?.uid) byUid.set(p.uid, p);
    }
    for (const p of extraProfiles) {
      if (p?.uid && !byUid.has(p.uid)) byUid.set(p.uid, p);
    }
    return Array.from(byUid.values());
  }, [publicProfiles, extraProfiles]);

  // Hydrate missing public profiles for followed/follower/friend UIDs not in the initial list
  useEffect(() => {
    if (!firebaseUser) return;
    const known = new Set(allPublicProfiles.map((p) => p.uid));
    const missing = Array.from(
      new Set([
        ...followSet,
        ...socialGraph.followerIds,
        ...(otherUserListGraph?.followingIds ?? []),
        ...(otherUserListGraph?.followerIds ?? []),
      ]),
    ).filter((id) => id && !known.has(id));
    if (missing.length === 0) return;
    let cancelled = false;
    void fetchPublicProfilesByIds(missing).then((fetched) => {
      if (cancelled || fetched.length === 0) return;
      setExtraProfiles((prev) => {
        const seen = new Set(prev.map((x) => x.uid));
        const additions = fetched.filter((x) => !seen.has(x.uid));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, followSet, socialGraph.followerIds, otherUserListGraph, allPublicProfiles]);

  // Subscribe to real mic seats for the currently joined room (kept alive even when minimized!)
  useEffect(() => {
    if (!firebaseUser || !joinedRoomId || joinedRoomId === '__default__') {
      setJoinedRoomSeats({});
      return;
    }
    return subscribeRoomSeats(joinedRoomId, setJoinedRoomSeats);
  }, [firebaseUser, joinedRoomId]);

  const joinedRoomDoc = useMemo(
    () => (joinedRoomId ? liveRooms.find((r) => r.id === joinedRoomId) ?? null : null),
    [liveRooms, joinedRoomId],
  );
  const isHostOfJoinedRoom = Boolean(
    firebaseUser &&
      joinedRoomId &&
      (joinedRoomId === firebaseUser.uid || joinedRoomDoc?.hostId === firebaseUser.uid),
  );
  const canCleanupJoinedRoom = isHostOfJoinedRoom || isOwnerEmail;
  const heartbeatUserRef = useRef<{
    uid: string;
    displayName: string;
    accountId?: string;
    photoURL?: string;
  } | null>(null);

  // Keep presence alive while in a room (including minimized) & auto-evict force-closed ghost viewers/seats.
  // Also attempt immediate cleanup on pagehide/beforeunload when closing the app/tab.
  useEffect(() => {
    if (!firebaseUser || !joinedRoomId || joinedRoomId === '__default__') return;
    const roomId = joinedRoomId;
    const uid = firebaseUser.uid;
    const sendBeat = () => {
      const payload = heartbeatUserRef.current;
      if (!payload) return;
      void heartbeatRoomSessionInFirestore(roomId, payload, {
        canCleanup: canCleanupJoinedRoom,
      });
    };
    const interval = window.setInterval(sendBeat, 25_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendBeat();
      }
    };
    const onPageExit = () => {
      const p = heartbeatUserRef.current;
      void leaveRoomSessionInFirestore(
        roomId,
        uid,
        p
          ? {
              name: p.displayName,
              avatar: p.photoURL,
              accountId: p.accountId,
              isHost: isHostOfJoinedRoom,
            }
          : { isHost: isHostOfJoinedRoom },
      );
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageExit);
    window.addEventListener('beforeunload', onPageExit);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageExit);
      window.removeEventListener('beforeunload', onPageExit);
    };
  }, [firebaseUser?.uid, joinedRoomId, canCleanupJoinedRoom]);

  const myJoinedSeatNumber = useMemo(() => {
    if (!firebaseUser) return 0;
    const match = Object.entries(joinedRoomSeats).find(([, occ]) => occ.uid === firebaseUser.uid);
    return match ? Number(match[0]) : 0;
  }, [joinedRoomSeats, firebaseUser]);

  // Persistent LiveKit Voice Session at App root so minimizing ("حفظ الغرفة") NEVER cuts audio or mic!
  const {
    voiceStatus: sharedVoiceStatus,
    micError: sharedMicError,
    activeSpeakerIds: sharedActiveSpeakerIds,
    audioPlaybackBlocked: sharedAudioBlocked,
    unlockAudio: sharedUnlockAudio,
    enableMic: sharedEnableMic,
    retryVoice: sharedRetryVoice,
    disconnectVoice: sharedDisconnectVoice,
  } = useLiveKitVoiceRoom({
    roomId: joinedRoomId || '',
    displayName: myOwnPublicProfileDoc?.displayName || firestoreWallet?.displayName || state.profile.name,
    enabled: Boolean(joinedRoomId && joinedRoomId !== '__default__' && firebaseUser?.uid),
    isOnMicSeat: myJoinedSeatNumber > 0,
    isMuted: myJoinedRoomMuted,
    onNotify: showToast,
  });

  const handleToggleSharedMute = useCallback(() => {
    setMyJoinedRoomMuted((prev) => {
      const next = !prev;
      if (joinedRoomId && joinedRoomId !== '__default__' && myJoinedSeatNumber > 0) {
        void updateRoomSeatStateInFirestore(joinedRoomId, myJoinedSeatNumber, { muted: next });
      }
      return next;
    });
  }, [joinedRoomId, myJoinedSeatNumber]);

  const searchableUsers: SocialUser[] = useMemo(
    () => allPublicProfiles.map((p) => mapPublicProfileToSocialUser(p, followSet)),
    [allPublicProfiles, followSet]
  );

  const directoryUsers: SocialUser[] = useMemo(
    () => searchableUsers.filter((u) => u.id !== firebaseUser?.uid),
    [searchableUsers, firebaseUser]
  );

  const myPublicProfileDoc = useMemo(
    () =>
      myOwnPublicProfileDoc ??
      (firebaseUser ? publicProfiles.find((p) => p.uid === firebaseUser.uid) ?? null : null),
    [myOwnPublicProfileDoc, publicProfiles, firebaseUser]
  );

  // Hydrate equipped frames/waves/entries/bubbles/banners from Firestore across sessions & devices
  const lastRemoteLoadoutRef = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!firebaseUser || !myPublicProfileDoc) return;
    const makeRemoteAsset = (
      url: string,
      kind: 'svga' | 'video' | 'image' | undefined,
      slot: 'frame' | 'wave' | 'entry' | 'bubble' | 'banner',
      sectionId: OwnedStoreAsset['sectionId'],
      sectionLabel: string,
      rawExpiresAt?: number,
    ): OwnedStoreAsset => {
      const exp = typeof rawExpiresAt === 'number' && rawExpiresAt > 0 ? rawExpiresAt : 0;
      return {
        fullPath: `firestore:${slot}:${url}`,
        name: sectionLabel,
        url,
        kind: kind === 'svga' || kind === 'video' ? kind : 'image',
        sectionId,
        sectionLabel,
        priceCoins: 0,
        durationDays: 30,
        purchasedAt: Date.now(),
        expiresAt: exp,
        permanent: exp === 0,
        source: 'store',
        bagSlot: slot,
      };
    };

    const nowMs = Date.now();
    const aliveUrl = (url?: string, exp?: number) => {
      if (!url) return '';
      if (typeof exp === 'number' && exp > 0 && exp <= nowMs) return '';
      return url;
    };

    const remoteUrls = {
      frame: aliveUrl(myPublicProfileDoc.equippedFrameUrl, myPublicProfileDoc.equippedFrameExpiresAt),
      wave: aliveUrl(myPublicProfileDoc.equippedWaveUrl, myPublicProfileDoc.equippedWaveExpiresAt),
      entry: aliveUrl(myPublicProfileDoc.equippedEntryUrl, myPublicProfileDoc.equippedEntryExpiresAt),
      bubble: aliveUrl(myPublicProfileDoc.equippedBubbleUrl, myPublicProfileDoc.equippedBubbleExpiresAt),
      banner: aliveUrl(myPublicProfileDoc.equippedBannerUrl, myPublicProfileDoc.equippedBannerExpiresAt),
    };
    const prevRemote = lastRemoteLoadoutRef.current;

    setEquippedLoadout((prev) => {
      let changed = false;
      const next: EquippedStoreLoadout = { ...prev };

      const syncSlot = (
        slot: 'frame' | 'wave' | 'entry' | 'bubble' | 'banner',
        url: string,
        kind: 'svga' | 'video' | 'image' | undefined,
        sectionId: OwnedStoreAsset['sectionId'],
        label: string,
        exp?: number,
      ) => {
        const hadRemoteBefore = Object.prototype.hasOwnProperty.call(prevRemote, slot);
        const remoteChanged = hadRemoteBefore && prevRemote[slot] !== url;
        if (url) {
          if (!prev[slot] || (remoteChanged && prev[slot]?.url !== url)) {
            next[slot] = makeRemoteAsset(url, kind, slot, sectionId, label, exp);
            changed = true;
          }
        } else if (remoteChanged && prev[slot]) {
          // Only clear if the current local item actually matches what was previously on remote
          if (prev[slot]?.url === prevRemote[slot]) {
            next[slot] = null;
            changed = true;
          }
        }
      };

      syncSlot('frame', remoteUrls.frame, myPublicProfileDoc.equippedFrameKind, 'frames', 'إطار رمزي', myPublicProfileDoc.equippedFrameExpiresAt);
      syncSlot('wave', remoteUrls.wave, myPublicProfileDoc.equippedWaveKind, 'waves', 'موجة صوت', myPublicProfileDoc.equippedWaveExpiresAt);
      syncSlot('entry', remoteUrls.entry, myPublicProfileDoc.equippedEntryKind, 'entries', 'دخولية غرفة', myPublicProfileDoc.equippedEntryExpiresAt);
      syncSlot('bubble', remoteUrls.bubble, myPublicProfileDoc.equippedBubbleKind, 'bundles', 'فقاعة دردشة', myPublicProfileDoc.equippedBubbleExpiresAt);
      syncSlot('banner', remoteUrls.banner, myPublicProfileDoc.equippedBannerKind, 'banners', 'بانر دخول', myPublicProfileDoc.equippedBannerExpiresAt);

      return changed ? next : prev;
    });

    lastRemoteLoadoutRef.current = remoteUrls;
  }, [
    firebaseUser,
    myPublicProfileDoc?.equippedFrameUrl,
    myPublicProfileDoc?.equippedFrameKind,
    myPublicProfileDoc?.equippedFrameExpiresAt,
    myPublicProfileDoc?.equippedWaveUrl,
    myPublicProfileDoc?.equippedWaveKind,
    myPublicProfileDoc?.equippedWaveExpiresAt,
    myPublicProfileDoc?.equippedEntryUrl,
    myPublicProfileDoc?.equippedEntryKind,
    myPublicProfileDoc?.equippedEntryExpiresAt,
    myPublicProfileDoc?.equippedBubbleUrl,
    myPublicProfileDoc?.equippedBubbleKind,
    myPublicProfileDoc?.equippedBubbleExpiresAt,
    myPublicProfileDoc?.equippedBannerUrl,
    myPublicProfileDoc?.equippedBannerKind,
    myPublicProfileDoc?.equippedBannerExpiresAt,
  ]);

  const followingUsers = useMemo(() => {
    const byId = new Map(directoryUsers.map((u) => [u.id, u]));
    const followDocById = new Map(followDocs.map((d) => [d.targetUid, d]));
    const result: SocialUser[] = [];
    for (const id of followSet) {
      if (!id || id === firebaseUser?.uid) continue;
      const full = byId.get(id);
      if (full) {
        result.push(full);
        continue;
      }
      const savedDoc = followDocById.get(id);
      const displayName = savedDoc?.displayName || 'مستخدم';
      result.push({
        id,
        name: displayName,
        bio: '',
        gender: 'male',
        age: 20,
        country: ((savedDoc?.country || 'DZ') as CountryCode),
        isFollowing: true,
        initials: (displayName[0] || 'م').toUpperCase(),
        hue: 'from-purple-500 to-indigo-900',
        vipTier: 0,
        charmLevel: 1,
        wealthLevel: 1,
      });
    }
    return result;
  }, [directoryUsers, followSet, followDocs, firebaseUser?.uid]);

  const followerUsers = useMemo(
    () => {
      const fSet = new Set(socialGraph.followerIds);
      return directoryUsers.filter((u) => fSet.has(u.id));
    },
    [directoryUsers, socialGraph.followerIds]
  );

  const friendUsers = useMemo(
    () => {
      const frSet = new Set(socialGraph.friendIds);
      return directoryUsers.filter((u) => frSet.has(u.id));
    },
    [directoryUsers, socialGraph.friendIds]
  );

  const visitorUsers: SocialUser[] = useMemo(
    () =>
      myVisitors.map((v) => {
        const matched = searchableUsers.find((u) => u.id === v.visitorUid);
        const dt = v.visitedAt?.toDate?.();
        const tsLabel = dt
          ? `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
          : 'الآن';
        return {
          id: v.visitorUid,
          accountId: matched?.accountId || v.visitorAccountId,
          name: matched?.name || v.visitorName || 'زائر',
          bio: matched?.bio || '',
          gender: matched?.gender || 'male',
          age: matched?.age || 0,
          country: (matched?.country || v.visitorCountry || 'DZ') as CountryCode,
          vipTier: matched?.vipTier ?? v.visitorVipTier ?? 0,
          charmLevel: matched?.charmLevel ?? 1,
          wealthLevel: matched?.wealthLevel ?? 1,
          isFollowing: followSet.has(v.visitorUid),
          initials: ((matched?.name || v.visitorName || 'ز')[0] || 'ز').toUpperCase(),
          hue: matched?.hue || 'from-purple-500 to-indigo-900',
          avatarSrc: matched?.avatarSrc || v.visitorAvatar,
          frameUrl: matched?.frameUrl || v.visitorFrameUrl,
          frameKind: matched?.frameKind || v.visitorFrameKind,
          visitedAt: tsLabel,
          visitedAtMs: v.visitedAt?.toMillis?.() ?? Date.now(),
        };
      }),
    [myVisitors, searchableUsers, followSet]
  );

  const liveDmThreads: ChatThread[] = useMemo(() => {
    const myUid = firebaseUser?.uid;
    if (!myUid) return [];
    return dmThreadsDocs.map((t) => {
      const iAmA = t.participantA === myUid;
      const peerUid = iAmA ? t.participantB : t.participantA;
      const matched = searchableUsers.find((u) => u.id === peerUid);
      const rawName = matched?.name || (iAmA ? t.nameB : t.nameA) || 'مستخدم';
      const avatarSrc = matched?.avatarSrc || (iAmA ? t.avatarB : t.avatarA);
      const vipTier = matched?.vipTier ?? (iAmA ? t.vipB : t.vipA) ?? 0;
      const peerFrameUrl = matched?.frameUrl || (iAmA ? t.frameUrlB : t.frameUrlA);
      const peerFrameKind = matched?.frameKind;
      const unread = iAmA ? Number(t.unreadA ?? 0) : Number(t.unreadB ?? 0);
      const dt = t.lastMessageAt?.toDate?.() ?? t.updatedAt?.toDate?.();
      const time = dt
        ? `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
        : '';
      return {
        id: t.threadId,
        peerUid,
        peerFrameUrl,
        peerFrameKind,
        name: rawName,
        time,
        preview: t.lastMessage || 'ابدأ المحادثة الآن',
        unread,
        vipTier,
        initials: (rawName[0] || 'م').toUpperCase(),
        hue: matched?.hue || 'from-purple-500 to-indigo-900',
        avatarSrc,
        messages: [],
      };
    });
  }, [dmThreadsDocs, firebaseUser?.uid, searchableUsers]);

  const unreadNotificationsCount = useMemo(
    () => myNotifications.filter((n) => !n.read).length,
    [myNotifications]
  );

  const blacklistUsers: SocialUser[] = useMemo(
    () =>
      blockDocs.map((b) => ({
        id: b.targetUid,
        name: b.displayName,
        bio: '',
        gender: 'male',
        age: 0,
        country: (b.country as CountryCode) || 'DZ',
        charmLevel: 1,
        wealthLevel: 1,
        initials: (b.displayName[0] || 'م').toUpperCase(),
        hue: 'from-slate-600 to-slate-900',
      })),
    [blockDocs]
  );

  const myStoreCounts = useMemo(() => {
    if (!firebaseUser) return { frames: 0, vehicles: 0 };
    const inv = loadUserStoreInventory(firebaseUser.uid);
    const items = Object.values(inv.items);
    return {
      frames: items.filter((i) => i.sectionId === 'frames').length,
      vehicles: items.filter((i) => i.sectionId === 'entries').length,
    };
  }, [firebaseUser, equippedLoadout]);

  const liveProfile: UserProfile = useMemo(() => {
    const toKind = (k?: string): 'svga' | 'video' | 'image' | undefined =>
      k === 'svga' || k === 'video' || k === 'image' ? k : undefined;
    const resolvedFrameKind =
      toKind(equippedLoadout.frame?.kind) || myPublicProfileDoc?.equippedFrameKind;
    const resolvedWaveKind =
      toKind(equippedLoadout.wave?.kind) || myPublicProfileDoc?.equippedWaveKind;
    const resolvedBubbleKind =
      toKind(equippedLoadout.bubble?.kind) || myPublicProfileDoc?.equippedBubbleKind;
    const resolvedBannerKind =
      toKind(equippedLoadout.banner?.kind) || myPublicProfileDoc?.equippedBannerKind;
    const freeMinVip = appPricingConfig.animatedAvatar?.freeMinVipTier ?? 7;
    const effectiveAvatar =
      resolveEffectivePublicPhotoUrl(myPublicProfileDoc, Date.now(), freeMinVip) ||
      state.profile.avatar ||
      '';
    const resolvedFrameUrl =
      equippedLoadout.frame?.url || myPublicProfileDoc?.equippedFrameUrl || undefined;
    const resolvedWaveUrl =
      equippedLoadout.wave?.url || myPublicProfileDoc?.equippedWaveUrl || undefined;
    const resolvedBubbleUrl =
      equippedLoadout.bubble?.url || myPublicProfileDoc?.equippedBubbleUrl || undefined;
    const resolvedBannerUrl =
      equippedLoadout.banner?.url || myPublicProfileDoc?.equippedBannerUrl || undefined;
    const resolvedCountry = ((myPublicProfileDoc?.country ||
      firestoreWallet?.country ||
      state.profile.country ||
      'DZ') as CountryCode);
    const resolvedGender =
      myPublicProfileDoc?.gender || firestoreWallet?.gender || state.profile.gender;
    const resolvedAge =
      typeof myPublicProfileDoc?.age === 'number' && myPublicProfileDoc.age >= 13
        ? myPublicProfileDoc.age
        : typeof firestoreWallet?.age === 'number' && firestoreWallet.age >= 13
          ? firestoreWallet.age
          : state.profile.age;
    return {
      ...state.profile,
      name: myPublicProfileDoc?.displayName || state.profile.name,
      bio: myPublicProfileDoc?.bio ?? state.profile.bio,
      country: resolvedCountry,
      countryName: getCountryNameAr(resolvedCountry),
      gender: resolvedGender,
      age: resolvedAge,
      vipTier: Math.max(state.profile.vipTier || 0, myPublicProfileDoc?.vipTier || 0),
      avatar: effectiveAvatar,
      previousStaticAvatar:
        myPublicProfileDoc?.previousStaticPhotoURL ?? state.profile.previousStaticAvatar,
      animatedAvatarExpiresAt:
        myPublicProfileDoc?.animatedAvatarExpiresAt ?? state.profile.animatedAvatarExpiresAt,
      animatedAvatarIsGif:
        myPublicProfileDoc?.animatedAvatarIsGif ?? state.profile.animatedAvatarIsGif,
      cover: myPublicProfileDoc?.coverUrl || state.profile.cover || '',
      frameUrl: resolvedFrameUrl,
      frameKind: resolvedFrameUrl ? resolvedFrameKind : undefined,
      waveUrl: resolvedWaveUrl,
      waveKind: resolvedWaveUrl ? resolvedWaveKind : undefined,
      bubbleUrl: resolvedBubbleUrl,
      bubbleKind: resolvedBubbleUrl ? resolvedBubbleKind : undefined,
      bannerUrl: resolvedBannerUrl,
      bannerKind: resolvedBannerUrl ? resolvedBannerKind : undefined,
      ownedFramesCount: myStoreCounts.frames || myPublicProfileDoc?.ownedFramesCount || 0,
      ownedVehiclesCount: myStoreCounts.vehicles || myPublicProfileDoc?.ownedVehiclesCount || 0,
      followingCount: followSet.size,
      followersCount: socialGraph.followerIds.length,
      friendsCount: Array.from(followSet).filter((id) =>
        socialGraph.followerIds.includes(id),
      ).length,
      visitorsCount: myVisitors.length,
    };
  }, [state.profile, myPublicProfileDoc, firestoreWallet?.country, firestoreWallet?.gender, firestoreWallet?.age, equippedLoadout, myStoreCounts, followSet, socialGraph, myVisitors.length, appPricingConfig.animatedAvatar?.freeMinVipTier]);

  useEffect(() => {
    if (!firebaseUser) {
      heartbeatUserRef.current = null;
      return;
    }
    heartbeatUserRef.current = {
      uid: firebaseUser.uid,
      displayName: liveProfile.name,
      accountId: liveProfile.accountId,
      photoURL: liveProfile.avatar || firebaseUser.photoURL || undefined,
    };
  }, [firebaseUser, liveProfile.name, liveProfile.accountId, liveProfile.avatar]);

  // Automatic 30-day animated GIF avatar expiry watcher: removes expired GIF & restores previous static avatar in Firebase
  const revertedAnimatedAvatarKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!firebaseUser || !myPublicProfileDoc) return;
    const freeMinVip = appPricingConfig.animatedAvatar?.freeMinVipTier ?? 7;
    const hasFreeVip = (liveProfile.vipTier || 0) >= freeMinVip;
    const expiresAt = myPublicProfileDoc.animatedAvatarExpiresAt ?? 0;
    if (!myPublicProfileDoc.animatedAvatarIsGif || hasFreeVip || expiresAt <= 0) return;

    const runCheck = () => {
      if (Date.now() < expiresAt) return;
      const key = `${firebaseUser.uid}:${expiresAt}`;
      if (revertedAnimatedAvatarKeyRef.current === key) return;
      revertedAnimatedAvatarKeyRef.current = key;
      const restoredUrl = myPublicProfileDoc.previousStaticPhotoURL || '';
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          avatar: restoredUrl,
          animatedAvatarIsGif: false,
          animatedAvatarExpiresAt: 0,
        },
      }));
      void updateOwnProfileInFirestore(firebaseUser.uid, {
        photoURL: restoredUrl,
        animatedAvatarIsGif: false,
        animatedAvatarExpiresAt: 0,
      }).catch(() => {});
      showToast('انتهت مدة الصورة المتحركة (30 يوماً) وتمت استعادة صورتك السابقة تلقائياً — يمكنك الشراء مجدداً في أي وقت');
    };

    runCheck();
    const timer = window.setInterval(runCheck, 60_000);
    return () => window.clearInterval(timer);
  }, [
    firebaseUser,
    myPublicProfileDoc,
    liveProfile.vipTier,
    appPricingConfig.animatedAvatar?.freeMinVipTier,
  ]);

  // Silent global app pre-sync: encrypts & caches gifts, store sections, and top legendary media on device
  useEffect(() => {
    if (!firebaseUser) return;
    startGlobalAppPreSync();
  }, [firebaseUser]);

  const navigate = useCallback((route: ScreenRoute) => {
    setHistory((prev) => [...prev, route]);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const goBack = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const switchTab = useCallback((tab: NavTab) => {
    setHistory([{ name: 'tabs', tab }]);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleSignOut = async () => {
    try {
      await sharedDisconnectVoice();
      if (firebaseUser && joinedRoomId) {
        const isLeavingHost =
          joinedRoomId === firebaseUser.uid ||
          liveRooms.some((r) => r.id === joinedRoomId && r.hostId === firebaseUser.uid);
        await leaveRoomSessionInFirestore(joinedRoomId, firebaseUser.uid, {
          name: liveProfile.name,
          avatar: liveProfile.avatar,
          accountId: liveProfile.accountId,
          vipTier: liveProfile.vipTier,
          isHost: isLeavingHost,
        });
      }
      setMinimizedRoom(null);
      setJoinedRoomId(null);
      setMyJoinedRoomMuted(false);
      await signOutNativeGoogleIfNeeded();
      await signOut(auth);
      showToast('تم تسجيل الخروج بنجاح');
    } catch {
      showToast('تعذر تسجيل الخروج');
    }
  };

  const handleLinkGoogleAccount = async () => {
    if (!firebaseUser) return;
    try {
      await linkWithPopup(firebaseUser, googleProvider);
      await firebaseUser.reload();
      await ensureUserWalletDoc(firebaseUser);
      showToast('تم ربط حساب Google الرسمي بنجاح');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/credential-already-in-use') {
        showToast('حساب Google مرتبط بحساب آخر بالفعل — يمكنك تسجيل الخروج والدخول به مباشرة.');
      } else if (code === 'auth/provider-already-linked') {
        showToast('حساب Google مرتبط مسبقًا بهذا الحساب.');
      } else {
        showToast('تعذر ربط حساب Google حاليًا — حاول مرة أخرى.');
      }
    }
  };

  const handleResendOwnerVerification = async () => {
    if (!firebaseUser) return;
    try {
      await sendEmailVerification(firebaseUser);
      showToast('تم إرسال رابط التأكيد إلى بريدك الإلكتروني');
    } catch {
      showToast('تعذر إرسال رابط التأكيد حاليًا');
    }
  };

  const handleCopyId = (id: string) => {
    if (!id) return;
    navigator.clipboard?.writeText(id).catch(() => {});
    showToast(`تم نسخ المعرّف: ${id}`);
  };

  const handleUpdateProfile = (patch: Partial<UserProfile>) => {
    const prevAvatar = liveProfile.avatar;
    const prevCover = liveProfile.cover;
    const preservedStatic =
      patch.previousStaticAvatar !== undefined
        ? patch.previousStaticAvatar
        : liveProfile.previousStaticAvatar;

    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ...patch,
        ...(patch.country ? { countryName: getCountryNameAr(patch.country) } : {}),
      },
    }));
    if (
      firebaseUser &&
      (patch.name !== undefined ||
        patch.bio !== undefined ||
        patch.country !== undefined ||
        patch.gender !== undefined ||
        patch.age !== undefined ||
        patch.avatar !== undefined ||
        patch.previousStaticAvatar !== undefined ||
        patch.animatedAvatarExpiresAt !== undefined ||
        patch.animatedAvatarIsGif !== undefined ||
        patch.cover !== undefined)
    ) {
      if (patch.name && patch.name.trim()) {
        void updateAuthProfile(firebaseUser, {
          displayName: patch.name.trim().slice(0, 80),
        }).catch(() => {});
      }
      updateOwnProfileInFirestore(firebaseUser.uid, {
        displayName: patch.name,
        bio: patch.bio,
        country: patch.country,
        gender: patch.gender,
        age: patch.age,
        photoURL: patch.avatar,
        previousStaticPhotoURL: patch.previousStaticAvatar,
        animatedAvatarExpiresAt: patch.animatedAvatarExpiresAt,
        animatedAvatarIsGif: patch.animatedAvatarIsGif,
        coverUrl: patch.cover,
      })
        .then(() => {
          // Delete old replaced permanent media so stale images don't accumulate
          if (
            patch.avatar !== undefined &&
            prevAvatar &&
            prevAvatar !== patch.avatar &&
            prevAvatar !== preservedStatic &&
            isFirestoreMediaUrl(prevAvatar)
          ) {
            void deleteFirestoreMediaUrl(prevAvatar);
          }
          if (
            patch.cover !== undefined &&
            prevCover &&
            prevCover !== patch.cover &&
            isFirestoreMediaUrl(prevCover)
          ) {
            void deleteFirestoreMediaUrl(prevCover);
          }
        })
        .catch((err) => {
          console.error('Failed to persist profile update to Firestore:', err);
          showToast('تعذر حفظ التعديل في السحابة — تأكد من الاتصال وحاول مجدداً');
        });
    }
  };

  const handleActivateAnimatedAvatar = async (params: {
    gifUrl: string;
    priceCoins: number;
    durationDays: number;
    isVipFree: boolean;
  }): Promise<boolean> => {
    const cleanCost = params.isVipFree ? 0 : Math.max(0, Math.floor(params.priceCoins));
    if (cleanCost > 0 && !isOwnerEmail && state.coins < cleanCost) {
      showToast('رصيد الكوينز غير كافٍ لشراء الصورة المتحركة (GIF)');
      return false;
    }

    if (firebaseUser && cleanCost > 0) {
      const txResult = await spendCoinsForGiftInFirestore({
        uid: firebaseUser.uid,
        senderName: liveProfile.name,
        giftId: `animated_avatar_${Date.now()}`,
        giftName: `صورة رمزية متحركة GIF (${params.durationDays} يوماً)`,
        unitPrice: cleanCost,
        quantity: 1,
        totalCoins: cleanCost,
        categoryLabel: 'الملف الشخصي',
        isOwnerInfinite: isOwnerEmail,
      });
      if (!txResult.ok) {
        if (typeof txResult.balance === 'number') {
          setState((prev) => ({ ...prev, coins: txResult.balance! }));
        }
        showToast(txResult.message);
        return false;
      }
      if (typeof txResult.newBalance === 'number' && !isOwnerEmail) {
        setState((prev) => ({ ...prev, coins: txResult.newBalance }));
      }
    } else if (cleanCost > 0 && !isOwnerEmail) {
      setState((prev) => ({ ...prev, coins: Math.max(0, prev.coins - cleanCost) }));
    }

    // Preserve previous static avatar so it returns automatically after 30 days
    const prevStatic =
      !liveProfile.animatedAvatarIsGif && liveProfile.avatar
        ? liveProfile.avatar
        : liveProfile.previousStaticAvatar || '';
    const expiresAt = params.isVipFree
      ? 0
      : Date.now() + Math.max(1, Math.floor(params.durationDays)) * 24 * 60 * 60 * 1000;

    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        avatar: params.gifUrl,
        previousStaticAvatar: prevStatic,
        animatedAvatarIsGif: true,
        animatedAvatarExpiresAt: expiresAt,
      },
    }));

    if (firebaseUser) {
      await updateOwnProfileInFirestore(firebaseUser.uid, {
        photoURL: params.gifUrl,
        previousStaticPhotoURL: prevStatic,
        animatedAvatarIsGif: true,
        animatedAvatarExpiresAt: expiresAt,
      }).catch(() => {});
    }

    return true;
  };

  const handleRecharge = (coinsAmount: number, priceUsd: string) => {
    showToast(`تم إرسال طلب شحن ${coinsAmount.toLocaleString('en-US')} كونز (${priceUsd}) للمراجعة.`);
  };

  const handleExchange = async (
    diamondsToConvert: number,
    mode: DiamondExchangeMode = 'to_coins',
    agencyInfo?: { agencyName?: string; agencyAccountId?: string },
  ): Promise<boolean> => {
    const quote = computeDiamondExchangeQuote(diamondsToConvert, mode);
    if (quote.diamondsSpent < 2) {
      showToast('الحد الأدنى للاستبدال هو 2 ألماسة (تُحوّل إلى 1 كوينز).');
      return false;
    }

    if (firebaseUser) {
      const res = await exchangeDiamondsInFirestore({
        uid: firebaseUser.uid,
        userName: liveProfile.name,
        diamondsAmount: diamondsToConvert,
        mode,
        agencyName: agencyInfo?.agencyName,
        agencyAccountId: agencyInfo?.agencyAccountId,
      });
      if (!res.ok) {
        showToast(res.message);
        return false;
      }
      setState((prev) => ({
        ...prev,
        diamonds: res.newDiamonds,
        coins: res.newCoins,
      }));
      showToast(
        mode === 'to_coins'
          ? `تم استبدال ${res.quote.diamondsSpent.toLocaleString('en-US')} ألماسة إلى ${res.quote.totalCoinsCredited.toLocaleString('en-US')} كونز (نصف القيمة).`
          : `تم إرسال طلب تحويل ${res.quote.diamondsSpent.toLocaleString('en-US')} ألماسة لوكيل الشحن بقيمة ${res.quote.totalCoinsCredited.toLocaleString('en-US')} كونز (نصف القيمة + 50,000 بونص).`,
      );
      return true;
    }

    // Local fallback when not signed in
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes(),
    ).padStart(2, '0')}`;
    setState((prev) => ({
      ...prev,
      diamonds: Math.max(0, prev.diamonds - quote.diamondsSpent),
      coins: mode === 'to_coins' ? prev.coins + quote.totalCoinsCredited : prev.coins,
      invoices: [
        {
          id: `inv-${Date.now()}`,
          type: 'exchange',
          title:
            mode === 'to_coins'
              ? `استبدال ${quote.diamondsSpent.toLocaleString('en-US')} ألماسة إلى كونزات (نصف القيمة)`
              : `تحويل ${quote.diamondsSpent.toLocaleString('en-US')} ألماسة لوكيل الشحن (+50,000 بونص)`,
          amountLabel:
            mode === 'to_coins'
              ? `+${quote.totalCoinsCredited.toLocaleString('en-US')}`
              : `${quote.totalCoinsCredited.toLocaleString('en-US')} (لوكيل)`,
          deltaCoins: mode === 'to_coins' ? quote.totalCoinsCredited : 0,
          deltaDiamonds: -quote.diamondsSpent,
          date: dateStr,
        },
        ...prev.invoices,
      ],
    }));
    showToast(
      mode === 'to_coins'
        ? `تم تحويل ${quote.diamondsSpent.toLocaleString('en-US')} ألماسة إلى ${quote.totalCoinsCredited.toLocaleString('en-US')} كونز (نصف القيمة).`
        : `تم تسجيل تحويل ${quote.diamondsSpent.toLocaleString('en-US')} ألماسة لوكيل الشحن (${quote.totalCoinsCredited.toLocaleString('en-US')} كونز شاملة +50,000 بونص).`,
    );
    return true;
  };

  const handleUpdateRoom = (patch: Partial<RoomSettingsState>) => {
    const activeRoomId =
      currentRoute.name === 'voiceRoom' ? (currentRoute.roomId ?? '__default__') : '__default__';

    const persistable: PersistedRoomPrefs = {};
    if (patch.micLayout !== undefined && VALID_MIC_LAYOUTS.has(patch.micLayout)) persistable.micLayout = patch.micLayout;
    if (patch.micAppearance !== undefined) persistable.micAppearance = patch.micAppearance;
    if (patch.roomCover !== undefined) persistable.roomCover = patch.roomCover;
    if ('roomCoverExpiresAt' in patch) persistable.roomCoverExpiresAt = patch.roomCoverExpiresAt ?? 0;
    if (patch.roomBackground !== undefined) persistable.roomBackground = patch.roomBackground;
    if ('roomBackgroundExpiresAt' in patch) persistable.roomBackgroundExpiresAt = patch.roomBackgroundExpiresAt ?? 0;
    if (patch.roomName !== undefined) persistable.roomName = patch.roomName;
    if (patch.roomTopic !== undefined) persistable.roomTopic = patch.roomTopic;
    if (patch.roomTopicDesc !== undefined) persistable.roomTopicDesc = patch.roomTopicDesc;
    if (patch.roomTag !== undefined) persistable.roomTag = patch.roomTag;
    if (patch.isLocked !== undefined) persistable.isLocked = patch.isLocked;
    if (patch.lockPin !== undefined) persistable.lockPin = patch.lockPin;
    if (patch.giftEffects !== undefined) persistable.giftEffects = patch.giftEffects;
    if (patch.giftSounds !== undefined) persistable.giftSounds = patch.giftSounds;
    if (patch.textChatEnabled !== undefined) persistable.textChatEnabled = patch.textChatEnabled;
    if (patch.publicScreenFloating !== undefined) persistable.publicScreenFloating = patch.publicScreenFloating;

    const activeRoomDoc = liveRooms.find((r) => r.id === activeRoomId);
    const prevRoomCover =
      activeRoomDoc?.coverUrl || state.customRoomCovers[activeRoomId] || state.roomState.roomCover || '';
    const prevRoomBg = activeRoomDoc?.backgroundUrl || state.roomState.roomBackground || '';

    if (Object.keys(persistable).length > 0 || patch.lockedSeats !== undefined) {
      if (Object.keys(persistable).length > 0) {
        writeSavedRoomPrefs(activeRoomId, persistable);
      }
      if (activeRoomId !== '__default__') {
        if (Object.keys(persistable).length > 0) {
          writeSavedRoomPrefs('__default__', persistable);
        }
        if (
          persistable.roomName !== undefined ||
          persistable.roomTag !== undefined ||
          persistable.micLayout !== undefined ||
          persistable.isLocked !== undefined ||
          persistable.roomCover !== undefined ||
          'roomCoverExpiresAt' in patch ||
          persistable.roomBackground !== undefined ||
          'roomBackgroundExpiresAt' in patch ||
          persistable.textChatEnabled !== undefined ||
          patch.lockedSeats !== undefined
        ) {
          void updateRoomSettingsInFirestore(activeRoomId, {
            title: persistable.roomName,
            tag: persistable.roomTag,
            hostName: liveProfile.name,
            country: liveProfile.country,
            micLayout: persistable.micLayout,
            isLocked: persistable.isLocked,
            lockedSeats: patch.lockedSeats,
            textChatEnabled: persistable.textChatEnabled,
            coverUrl: persistable.roomCover,
            coverExpiresAt: 'roomCoverExpiresAt' in patch ? (patch.roomCoverExpiresAt ?? 0) : undefined,
            backgroundUrl: persistable.roomBackground,
            backgroundExpiresAt:
              'roomBackgroundExpiresAt' in patch ? (patch.roomBackgroundExpiresAt ?? 0) : undefined,
          })
            .then(() => {
              if (
                persistable.roomCover !== undefined &&
                prevRoomCover &&
                prevRoomCover !== persistable.roomCover &&
                isFirestoreMediaUrl(prevRoomCover)
              ) {
                void deleteFirestoreMediaUrl(prevRoomCover);
              }
              if (
                persistable.roomBackground !== undefined &&
                prevRoomBg &&
                prevRoomBg !== persistable.roomBackground &&
                isFirestoreMediaUrl(prevRoomBg)
              ) {
                void deleteFirestoreMediaUrl(prevRoomBg);
              }
            })
            .catch((err) => {
              console.error('Failed to persist room settings:', err);
              showToast('تعذر حفظ إعدادات الغرفة في السحابة — تأكد من الاتصال وحاول مجدداً');
            });
        }
      }
    }

    setState((prev) => ({
      ...prev,
      roomState: { ...prev.roomState, ...patch },
      customRoomCovers:
        patch.roomCover && activeRoomId !== '__default__'
          ? { ...prev.customRoomCovers, [activeRoomId]: patch.roomCover }
          : prev.customRoomCovers,
    }));
  };

  const handlePurchaseCustomRoomBackground = async (
    costCoins: number,
    roomId: string,
    durationLabel = '24 ساعة',
  ): Promise<boolean> => {
    if (isOwnerEmail) return true;
    const cleanCost = Math.max(0, Math.floor(costCoins));
    if (state.coins < cleanCost) {
      showToast(`رصيد الكونزات غير كافٍ — تحتاج إلى ${cleanCost.toLocaleString('en-US')} كونز`);
      return false;
    }

    if (firebaseUser) {
      const txResult = await spendCoinsForGiftInFirestore({
        uid: firebaseUser.uid,
        senderName: liveProfile.name,
        roomId,
        giftId: `custom_room_bg_${Date.now()}`,
        giftName: `خلفية غرفة مخصصة (${durationLabel})`,
        unitPrice: cleanCost,
        quantity: 1,
        totalCoins: cleanCost,
        categoryLabel: 'خلفية الغرفة',
        isOwnerInfinite: isOwnerEmail,
      });
      if (!txResult.ok) {
        if (typeof txResult.balance === 'number') {
          setState((prev) => ({ ...prev, coins: txResult.balance! }));
        }
        showToast(txResult.message);
        return false;
      }
      setState((prev) => ({
        ...prev,
        coins:
          txResult.newBalance >= 0
            ? txResult.newBalance
            : Math.max(0, prev.coins - cleanCost),
        profile: {
          ...prev.profile,
          wealthNeededXp: Math.max(0, prev.profile.wealthNeededXp - cleanCost),
        },
      }));
    } else {
      setState((prev) => ({
        ...prev,
        coins: Math.max(0, prev.coins - cleanCost),
        profile: {
          ...prev.profile,
          wealthNeededXp: Math.max(0, prev.profile.wealthNeededXp - cleanCost),
        },
      }));
    }

    return true;
  };

  const handleAddRoomLog = (action: string) => {
    const now = new Date();
    const ts = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    setState((prev) => ({
      ...prev,
      roomState: {
        ...prev.roomState,
        logs: [
          {
            id: `log-${Date.now()}`,
            user: prev.profile.name,
            userId: prev.profile.id,
            action,
            time: ts,
          },
          ...prev.roomState.logs,
        ].slice(0, 30),
      },
    }));
  };

  const handleSendGift = async (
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
  ): Promise<boolean> => {
    const qty = Math.max(1, Math.min(99, Math.floor(options?.quantity ?? 1)));
    const totalCoins = Math.max(0, Math.floor(price) * qty);
    const alreadyOptimistic = Boolean(options?.optimisticDeducted);
    if (!isOwnerEmail && !alreadyOptimistic && state.coins < totalCoins) {
      showToast('رصيد الكونزات غير كافٍ — قم بالشحن من المحفظة');
      return false;
    }

    if (firebaseUser) {
      const txResult = await spendCoinsForGiftInFirestore({
        uid: firebaseUser.uid,
        senderName: liveProfile.name,
        roomId: options?.roomId,
        giftId,
        giftName,
        unitPrice: options?.unitPrice,
        quantity: qty,
        totalCoins,
        categoryLabel: options?.categoryLabel,
        recipients: options?.recipients,
        isOwnerInfinite: isOwnerEmail,
      });
      if (!txResult.ok) {
        if (typeof txResult.balance === 'number') {
          setState((prev) => ({ ...prev, coins: txResult.balance! }));
        }
        showToast(txResult.message);
        return false;
      }
      setState((prev) => ({
        ...prev,
        ...(alreadyOptimistic || isOwnerEmail
          ? {}
          : {
              coins:
                txResult.newBalance >= 0
                  ? txResult.newBalance
                  : Math.max(0, prev.coins - totalCoins),
            }),
        profile: {
          ...prev.profile,
          wealthNeededXp: Math.max(0, prev.profile.wealthNeededXp - totalCoins),
        },
      }));
    } else {
      setState((prev) => ({
        ...prev,
        ...(alreadyOptimistic || isOwnerEmail
          ? {}
          : { coins: Math.max(0, prev.coins - totalCoins) }),
        profile: {
          ...prev.profile,
          wealthNeededXp: Math.max(0, prev.profile.wealthNeededXp - totalCoins),
        },
      }));
    }

    if (!alreadyOptimistic) {
      showToast(
        isOwnerEmail
          ? qty > 1
            ? `تم إرسال ${giftName} ×${qty} (∞)`
            : `تم إرسال ${giftName} (∞)`
          : qty > 1
            ? `تم إرسال ${giftName} ×${qty} (-${totalCoins.toLocaleString('en-US')} كونز)`
            : `تم إرسال ${giftName} (-${totalCoins.toLocaleString('en-US')} كونز)`,
      );
    }
    void giftId;
    return true;
  };

  const handleSpendCoins = (amount: number, reason: string): boolean => {
    const cleanCost = Math.max(0, Math.floor(amount));
    if (!isOwnerEmail && state.coins < cleanCost) {
      showToast('رصيد الكونزات غير كافٍ — قم بالشحن من المحفظة');
      return false;
    }
    setState((prev) => ({
      ...prev,
      coins: isOwnerEmail ? prev.coins : Math.max(0, prev.coins - cleanCost),
      profile: {
        ...prev.profile,
        wealthNeededXp: Math.max(0, prev.profile.wealthNeededXp - cleanCost),
      },
    }));
    if (firebaseUser && cleanCost > 0) {
      void spendCoinsForGiftInFirestore({
        uid: firebaseUser.uid,
        senderName: liveProfile.name,
        giftId: `store_${Date.now()}`,
        giftName: reason.slice(0, 80),
        unitPrice: cleanCost,
        quantity: 1,
        totalCoins: cleanCost,
        categoryLabel: 'المتجر',
        isOwnerInfinite: isOwnerEmail,
      }).then((txResult) => {
        if (!txResult.ok && typeof txResult.balance === 'number') {
          setState((prev) => ({ ...prev, coins: txResult.balance! }));
          showToast(txResult.message);
        }
      });
    }
    return true;
  };

  const handleEnterRoom = async (room: RoomSummary) => {
    // Enforce room blacklist before entering any room owned by another user
    if (
      firebaseUser &&
      room.id !== firebaseUser.uid &&
      room.hostId !== firebaseUser.uid &&
      !isOwnerEmail
    ) {
      const banned = await checkIsUserBannedInRoom(room.id, firebaseUser.uid);
      if (banned) {
        showToast('أنت في القائمة السوداء لهذه الغرفة ولا يمكنك الدخول إليها');
        return;
      }
    }

    if (joinedRoomId && joinedRoomId !== room.id) {
      void sharedDisconnectVoice();
      setMyJoinedRoomMuted(false);
      if (firebaseUser) {
        const isLeavingHost =
          joinedRoomId === firebaseUser.uid ||
          liveRooms.some((r) => r.id === joinedRoomId && r.hostId === firebaseUser.uid);
        void leaveRoomSessionInFirestore(joinedRoomId, firebaseUser.uid, {
          name: liveProfile.name,
          avatar: liveProfile.avatar,
          accountId: liveProfile.accountId,
          vipTier: liveProfile.vipTier,
          isHost: isLeavingHost,
        });
      }
    }

    const allPrefs = readAllSavedRoomPrefs();
    const saved = allPrefs[room.id] || {};
    const liveDoc = liveRooms.find((r) => r.id === room.id);
    const resolvedMicLayout =
      saved.micLayout && VALID_MIC_LAYOUTS.has(saved.micLayout)
        ? saved.micLayout
        : liveDoc?.micLayout && VALID_MIC_LAYOUTS.has(liveDoc.micLayout)
          ? (liveDoc.micLayout as RoomSettingsState['micLayout'])
          : state.roomState.micLayout;

    const resolvedBgExpiresAt =
      typeof liveDoc?.backgroundExpiresAt === 'number' && liveDoc.backgroundUrl
        ? liveDoc.backgroundExpiresAt
        : typeof saved.roomBackgroundExpiresAt === 'number'
          ? saved.roomBackgroundExpiresAt
          : 0;
    const isBgExpired = resolvedBgExpiresAt > 0 && Date.now() >= resolvedBgExpiresAt;

    const rawBgCandidate = liveDoc?.backgroundUrl || saved.roomBackground || '';
    const resolvedRoomBg =
      isBgExpired || !rawBgCandidate || rawBgCandidate === LEGACY_PLAIN_ROOM_BG
        ? APP_IMAGES.lionRoomBg
        : rawBgCandidate;

    setState((prev) => ({
      ...prev,
      roomState: {
        ...prev.roomState,
        ...saved,
        micLayout: resolvedMicLayout,
        roomNumber: liveDoc?.roomNumber || room.roomNumber,
        hostId: liveDoc?.hostId || room.hostId,
        roomName: liveDoc?.title || saved.roomName || room.title,
        lockedSeats: Array.isArray(liveDoc?.lockedSeats) ? liveDoc.lockedSeats : prev.roomState.lockedSeats,
        textChatEnabled:
          typeof liveDoc?.textChatEnabled === 'boolean'
            ? liveDoc.textChatEnabled
            : saved.textChatEnabled ?? true,
        roomTag:
          (liveDoc?.tag === 'Chat' || liveDoc?.tag === 'Party' ? liveDoc.tag : undefined) ||
          saved.roomTag ||
          room.category,
        roomCover:
          liveDoc?.coverUrl ||
          saved.roomCover ||
          prev.customRoomCovers[room.id] ||
          room.coverSrc ||
          '',
        roomCoverExpiresAt: undefined,
        roomBackground: resolvedRoomBg,
        roomBackgroundExpiresAt: isBgExpired ? undefined : resolvedBgExpiresAt || undefined,
      },
    }));

    setMinimizedRoom(null);
    setJoinedRoomId(room.id);
    if (firebaseUser) {
      const memberPayload = {
        uid: firebaseUser.uid,
        displayName: liveProfile.name,
        accountId: liveProfile.accountId,
        photoURL: liveProfile.avatar || firebaseUser.photoURL || undefined,
      };
      if (room.id === firebaseUser.uid) {
        void ensurePersonalRoomInFirestore(room.id, {
          uid: firebaseUser.uid,
          name: liveProfile.name,
          accountId: liveProfile.accountId,
          country: liveProfile.country,
          title: liveDoc?.title || saved.roomName || room.title,
          coverUrl:
            liveDoc?.coverUrl ||
            saved.roomCover ||
            state.customRoomCovers[room.id] ||
            room.coverSrc,
        }).then((ensured) => {
          if (ensured.roomNumber) {
            setState((prev) => ({
              ...prev,
              roomState: {
                ...prev.roomState,
                roomNumber: prev.roomState.roomNumber || ensured.roomNumber,
                hostId: firebaseUser.uid,
              },
            }));
          }
          return joinRoomSessionInFirestore(room.id, memberPayload);
        });
      } else {
        void joinRoomSessionInFirestore(room.id, memberPayload);
      }
    }

    setHistory((prev) => {
      const top = prev[prev.length - 1];
      if (top && top.name === 'voiceRoom' && top.roomId === room.id) return prev;
      return [...prev, { name: 'voiceRoom', roomId: room.id }];
    });
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenMyRoom = () => {
    if (!firebaseUser) return;
    const canonicalDoc = liveRooms.find((r) => r.id === firebaseUser.uid);
    if (canonicalDoc) {
      handleEnterRoom(mapVoiceRoomDocToSummary(canonicalDoc, 0));
      return;
    }
    const savedOwn = readAllSavedRoomPrefs()[firebaseUser.uid];
    handleEnterRoom({
      id: firebaseUser.uid,
      hostId: firebaseUser.uid,
      roomNumber: myPublicProfileDoc?.ownedRoomNumber,
      title: savedOwn?.roomName || state.roomState.roomName || `غرفة ${liveProfile.name}`,
      hostName: liveProfile.name,
      country: liveProfile.country,
      category: 'Party',
      listeners: 1,
      theme: 'violet',
      coverType: 'crown',
      coverSrc: savedOwn?.roomCover || state.customRoomCovers[firebaseUser.uid] || undefined,
      tag: savedOwn?.roomTag || state.roomState.roomTag || 'مجلس صوتي',
    });
  };

  const leaveVoiceRoomView = useCallback(() => {
    setHistory((prev) => {
      const next = [...prev];
      while (next.length > 1 && next[next.length - 1].name === 'voiceRoom') {
        next.pop();
      }
      if (next.length === 1 && next[0].name === 'voiceRoom') {
        return [{ name: 'tabs', tab: 'discovery' }];
      }
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleMinimizeRoom = (activeId: string) => {
    const liveDoc = liveRooms.find((r) => r.id === activeId);
    const summary: RoomSummary = liveDoc
      ? mapVoiceRoomDocToSummary(liveDoc, 0)
      : {
          id: activeId,
          roomNumber: state.roomState.roomNumber,
          hostId: state.roomState.hostId,
          title: state.roomState.roomName || 'غرفة لمتنا',
          hostName: liveProfile.name,
          country: liveProfile.country,
          category: 'Party',
          listeners: 1,
          theme: 'violet',
          coverType: 'crown',
          coverSrc: state.customRoomCovers[activeId] || state.roomState.roomCover || undefined,
          tag: state.roomState.roomTag || 'مجلس صوتي',
        };
    setMinimizedRoom(summary);
    setJoinedRoomId(activeId);
    leaveVoiceRoomView();
    showToast('تم حفظ الغرفة في الشاشة المصغّرة');
  };

  const handleExitRoom = (activeId: string) => {
    void sharedDisconnectVoice();
    setMyJoinedRoomMuted(false);
    setJoinedRoomSeats({});
    if (firebaseUser) {
      const isLeavingHost =
        activeId === firebaseUser.uid ||
        liveRooms.some((r) => r.id === activeId && r.hostId === firebaseUser.uid);
      void leaveRoomSessionInFirestore(activeId, firebaseUser.uid, {
        name: liveProfile.name,
        avatar: liveProfile.avatar,
        accountId: liveProfile.accountId,
        vipTier: liveProfile.vipTier,
        isHost: isLeavingHost,
      });
    }
    setJoinedRoomId((prev) => (prev === activeId ? null : prev));
    setMinimizedRoom((prev) => (prev?.id === activeId ? null : prev));
    if (currentRoute.name === 'voiceRoom') {
      leaveVoiceRoomView();
    }
  };

  const handleCreateRoom = async (payload: {
    title: string;
    country: CountryCode;
    category: 'Party' | 'Chat';
    tag: string;
    theme: RoomSummary['theme'];
    isLocked: boolean;
  }) => {
    if (!firebaseUser) return;
    try {
      const { roomId, roomNumber } = await createRealRoom({
        ...payload,
        hostId: firebaseUser.uid,
        hostName: liveProfile.name,
        accountId: liveProfile.accountId,
      });
      showToast(`تم فتح غرفتك الصوتية · ID الغرفة: ${roomNumber}`);
      handleEnterRoom({
        id: roomId,
        roomNumber,
        hostId: firebaseUser.uid,
        title: payload.title,
        hostName: liveProfile.name,
        country: payload.country,
        category: payload.category,
        listeners: 1,
        theme: payload.theme,
        coverType: 'crown',
        tag: payload.tag,
      });
    } catch {
      showToast('تعذر إنشاء الغرفة — تحقق من صلاحيات Firestore.');
    }
  };

  const handleToggleFollowUser = async (userId: string) => {
    if (!firebaseUser || userId === firebaseUser.uid) return;
    const target = directoryUsers.find((u) => u.id === userId);
    const currentlyFollowing = followSet.has(userId);
    try {
      await toggleFollowInFirestore(
        firebaseUser.uid,
        {
          uid: userId,
          displayName: target?.name || 'مستخدم',
          country: target?.country,
        },
        currentlyFollowing,
        {
          name: liveProfile.name,
          avatar: liveProfile.avatar,
          accountId: liveProfile.accountId,
        }
      );
      showToast(currentlyFollowing ? 'تم إلغاء المتابعة' : 'تمت المتابعة وإرسال إشعار له');
    } catch {
      showToast('تعذر تحديث حالة المتابعة');
    }
  };

  const handleBlockUser = async (user: SocialUser) => {
    if (!firebaseUser) return;
    try {
      await blockUserInFirestore(firebaseUser.uid, {
        uid: user.id,
        displayName: user.name,
        country: user.country,
      });
      showToast(`تمت إضافة ${user.name} إلى قائمة الحظر`);
    } catch {
      showToast('تعذر حظر المستخدم');
    }
  };

  const handleOpenChatWithUser = (user: SocialUser) => {
    if (!firebaseUser || user.id === firebaseUser.uid) return;
    const threadId = buildDmThreadId(firebaseUser.uid, user.id);
    setActiveChatPeerDraft(user);
    navigate({ name: 'directChat', threadId });
  };

  const handleToggleVipSetting = (key: keyof VipPrivacySettings) => {
    setState((prev) => ({
      ...prev,
      vipSettings: { ...prev.vipSettings, [key]: !prev.vipSettings[key] },
    }));
    showToast('تم تحديث إعداد الخصوصية');
  };

  const handleConvertCoinsToVip = (coinsToSpend: number, requestId: string) => {
    const result = executeCoinToVipConversion({
      state: state.vipSystem,
      availableCoins: isOwnerEmail ? Math.max(state.coins, coinsToSpend) : state.coins,
      coinsToSpend,
      requestId,
      userId: state.profile.id,
      userName: state.profile.name,
    });
    if (!result.ok) {
      showToast(result.error ?? 'تعذر التحويل');
      return;
    }
    setState((prev) => ({
      ...prev,
      coins: isOwnerEmail ? prev.coins : Math.max(0, prev.coins + result.coinsDelta),
      vipSystem: result.nextState,
    }));
    if (firebaseUser && result.coinsDelta < 0) {
      const spend = Math.abs(result.coinsDelta);
      void spendCoinsForGiftInFirestore({
        uid: firebaseUser.uid,
        senderName: liveProfile.name,
        giftId: `vipconv_${Date.now()}`,
        giftName: 'تحويل كوينز إلى نقاط VIP',
        unitPrice: spend,
        quantity: 1,
        totalCoins: spend,
        categoryLabel: 'VIP',
        isOwnerInfinite: isOwnerEmail,
      });
    }
    showToast(result.log?.note ?? 'تم تحويل الكوينز إلى نقاط VIP بنجاح');
  };

  const handleUpgradeVipTier = (targetLevel: VipLevelNumber, requestId: string) => {
    const result = executeVipUpgrade({
      state: state.vipSystem,
      targetLevel,
      requestId,
      userId: state.profile.id,
      userName: state.profile.name,
    });
    if (!result.ok) {
      showToast(result.error ?? 'تعذرت الترقية');
      return;
    }
    const daysLeft = getRemainingDays(result.nextState.tierExpirations[targetLevel]);
    setState((prev) => ({
      ...prev,
      vipSystem: result.nextState,
      profile: {
        ...prev.profile,
        vipTier: result.nextState.currentTier,
        vipDaysLeft: daysLeft,
      },
    }));
    showToast(`تمت الترقية إلى VIP ${targetLevel} بنجاح مع تراكم الصلاحيات السارية`);
  };

  const handleRunVipMaintenance = (requestId: string) => {
    const result = executeVipMaintenance({
      state: state.vipSystem,
      requestId,
      userId: state.profile.id,
      userName: state.profile.name,
    });
    if (!result.ok) {
      showToast(result.error ?? 'تعذر تنفيذ الصيانة');
      return;
    }
    const daysLeft = getRemainingDays(
      result.nextState.tierExpirations[result.nextState.currentTier]
    );
    setState((prev) => ({
      ...prev,
      vipSystem: result.nextState,
      profile: {
        ...prev.profile,
        vipTier: result.nextState.currentTier,
        vipDaysLeft: daysLeft,
      },
    }));
    showToast(result.log?.note ?? 'تم تنفيذ الصيانة بنجاح');
  };

  const resolvePeerInfo = (thr: ChatThread) => {
    const peerUid = thr.peerUid || '';
    const matched = searchableUsers.find((u) => u.id === peerUid);
    return {
      uid: peerUid,
      name: matched?.name || thr.name || 'مستخدم',
      avatar: matched?.avatarSrc || thr.avatarSrc,
      vipTier: matched?.vipTier ?? thr.vipTier ?? 0,
      frameUrl: matched?.frameUrl || thr.peerFrameUrl,
    };
  };

  const handleSendDirectMessage = async (thr: ChatThread, text: string) => {
    if (!firebaseUser || !thr.peerUid) return;
    try {
      await sendDirectMessageInFirestore({
        sender: {
          uid: firebaseUser.uid,
          name: liveProfile.name,
          avatar: liveProfile.avatar,
          vipTier: liveProfile.vipTier,
          frameUrl: liveProfile.frameUrl,
        },
        peer: resolvePeerInfo(thr),
        text,
        type: 'text',
      });
    } catch {
      showToast('تعذر إرسال الرسالة — تحقق من الاتصال');
    }
  };

  const handleSendDirectImage = async (thr: ChatThread, file: File) => {
    if (!firebaseUser || !thr.peerUid) return;
    try {
      const imageUrl = await uploadUserImageToStorage('dm', thr.id, file, 1080);
      await sendDirectMessageInFirestore({
        sender: {
          uid: firebaseUser.uid,
          name: liveProfile.name,
          avatar: liveProfile.avatar,
          vipTier: liveProfile.vipTier,
          frameUrl: liveProfile.frameUrl,
        },
        peer: resolvePeerInfo(thr),
        text: '',
        type: 'image',
        imageUrl,
      });
    } catch (err) {
      console.error('DM image send failed:', err);
      showToast('تعذر إرسال الصورة حالياً — حاول مرة أخرى');
    }
  };

  const handleSendDirectVoice = async (
    thr: ChatThread,
    blob: Blob,
    mimeType: string,
    durationSec: number
  ) => {
    if (!firebaseUser || !thr.peerUid) return;
    try {
      const audioUrl = await uploadVoiceBlobToStorage(thr.id, blob, mimeType);
      await sendDirectMessageInFirestore({
        sender: {
          uid: firebaseUser.uid,
          name: liveProfile.name,
          avatar: liveProfile.avatar,
          vipTier: liveProfile.vipTier,
          frameUrl: liveProfile.frameUrl,
        },
        peer: resolvePeerInfo(thr),
        text: '',
        type: 'voice',
        audioUrl,
        audioDurationSec: durationSec,
      });
    } catch (err) {
      console.error('DM voice send failed:', err);
      showToast('تعذر إرسال الرسالة الصوتية حالياً — حاول مرة أخرى');
    }
  };

  const handleLoadoutChange = (loadout: EquippedStoreLoadout) => {
    setEquippedLoadout(loadout);
    // Sync ref immediately so stale publicProfiles snapshots never revert a fresh equip/unequip
    lastRemoteLoadoutRef.current = {
      frame: loadout.frame?.url || '',
      wave: loadout.wave?.url || '',
      entry: loadout.entry?.url || '',
      bubble: loadout.bubble?.url || '',
      banner: loadout.banner?.url || '',
    };
    if (!firebaseUser) return;
    const inv = loadUserStoreInventory(firebaseUser.uid);
    const items = Object.values(inv.items);
    const ownedFramesCount = items.filter((i) => i.sectionId === 'frames').length;
    const ownedVehiclesCount = items.filter((i) => i.sectionId === 'entries').length;
    void syncEquippedLoadoutToFirestore(firebaseUser.uid, loadout, {
      ownedFramesCount,
      ownedVehiclesCount,
    });
  };

  const handleBuyOrEquipFrame = (id: string, name: string, price: number) => {
    if (state.ownedFrames.includes(id)) {
      setState((prev) => ({ ...prev, activeFrameId: id }));
      showToast(`تم تفعيل ${name}`);
      return;
    }
    if (!isOwnerEmail && state.coins < price) {
      showToast('رصيد الكونزات غير كافٍ لشراء هذا الإطار');
      return;
    }
    setState((prev) => ({
      ...prev,
      coins: isOwnerEmail ? prev.coins : prev.coins - price,
      ownedFrames: [...prev.ownedFrames, id],
      activeFrameId: id,
    }));
    if (firebaseUser && price > 0) {
      void spendCoinsForGiftInFirestore({
        uid: firebaseUser.uid,
        senderName: liveProfile.name,
        giftId: `frame_${id}`,
        giftName: `شراء إطار ${name}`,
        unitPrice: price,
        quantity: 1,
        totalCoins: price,
        categoryLabel: 'المتجر',
        isOwnerInfinite: isOwnerEmail,
      });
    }
    showToast(`تم شراء وتفعيل ${name}`);
  };

  // Dedicated Official Promotional Website (/download or /site)
  if (isWebsiteMode) {
    return <OfficialWebsiteScreen onOpenApp={enterMobileApp} />;
  }

  // Loading gate while Firebase Auth initializes
  if (!authReady) {
    return (
      <MobilePhoneShell onOpenWebsite={openOfficialWebsite}>
        <div
          dir="rtl"
          className="min-h-full w-full bg-[#0B0414] flex flex-col items-center justify-center gap-3 text-white py-24"
        >
          <div className="w-10 h-10 rounded-full border-2 border-[#FFD700]/30 border-t-[#FFD700] animate-spin" />
          <p className="text-sm font-bold text-[#FFE066]">جارٍ التحقق من الجلسة...</p>
        </div>
      </MobilePhoneShell>
    );
  }

  // Real Auth Gate — No unauthenticated mock app access
  if (!firebaseUser) {
    return (
      <MobilePhoneShell onOpenWebsite={openOfficialWebsite}>
        <AuthScreen
          onAuthenticated={(u) => setFirebaseUser(u)}
          onOpenWebsite={openOfficialWebsite}
        />
      </MobilePhoneShell>
    );
  }

  // Mandatory 4-step Onboarding for newly registered users (Name -> Country -> Gender -> Age)
  if (firestoreWallet && firestoreWallet.onboardingCompleted === false) {
    return (
      <MobilePhoneShell onOpenWebsite={openOfficialWebsite}>
        <OnboardingScreen
          initialName={firestoreWallet.displayName || firebaseUser.displayName || ''}
          initialCountry={(firestoreWallet.country as CountryCode) || 'DZ'}
          avatarUrl={firebaseUser.photoURL || undefined}
          accountId={firestoreWallet.accountId}
          onComplete={async ({ displayName, country, gender, age }) => {
            await updateAuthProfile(firebaseUser, {
              displayName: displayName.slice(0, 80),
            }).catch(() => {});
            await updateOwnProfileInFirestore(firebaseUser.uid, {
              displayName,
              country,
              gender,
              age,
              onboardingCompleted: true,
            });
            void ensurePersonalRoomInFirestore(firebaseUser.uid, {
              uid: firebaseUser.uid,
              name: displayName,
              accountId: firestoreWallet.accountId,
              country,
              title: `غرفة ${displayName}`,
            }).catch(() => {});
            setState((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                name: displayName,
                country,
                countryName: getCountryNameAr(country),
                gender,
                age,
              },
            }));
            showToast(`أهلاً بك يا ${displayName} في لمتنا!`);
          }}
        />
      </MobilePhoneShell>
    );
  }

  // Banned user lock
  if (firestoreWallet?.banned) {
    return (
      <MobilePhoneShell onOpenWebsite={openOfficialWebsite}>
        <div
          dir="rtl"
          className="min-h-full w-full bg-[#0B0414] flex items-center justify-center p-6 text-white"
        >
          <div className="max-w-md w-full rounded-3xl bg-[#1A0920] border border-rose-500/45 p-8 text-center space-y-4">
            <Ban className="w-12 h-12 text-rose-400 mx-auto" />
            <h1 className="text-xl font-extrabold">تم تقييد هذا الحساب</h1>
            <p className="text-sm text-white/70">
              تم حظر وصول هذا الحساب من قبل إدارة المنصة. يرجى التواصل مع الإدارة للمراجعة.
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="h-11 px-6 rounded-full bg-rose-600 text-sm font-bold cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
      </MobilePhoneShell>
    );
  }

  const isMainTabView = currentRoute.name === 'tabs';
  const activeTab: NavTab = currentRoute.name === 'tabs' ? currentRoute.tab : 'profile';
  const isFullscreenRoom = currentRoute.name === 'voiceRoom';

  const navItems: { id: NavTab; label: string }[] = [
    { id: 'messages', label: 'الرسائل' },
    { id: 'discovery', label: 'الغرف' },
    { id: 'leaderboard', label: 'المتصدرين' },
    { id: 'profile', label: 'حسابي' },
  ];

  const renderScreen = () => {
    switch (currentRoute.name) {
      case 'tabs':
        if (currentRoute.tab === 'discovery') {
          return (
            <DiscoveryScreen
              rooms={mappedRooms}
              userCountry={liveProfile.country}
              customRoomCovers={state.customRoomCovers}
              monthEndBonusConfig={monthEndBonusConfig}
              earnedMonthlyBonusCoins={earnedMonthlyBonusCoins}
              vipMonthEndBonusConfig={vipMonthEndBonusConfig}
              earnedMonthlyBonusVipPoints={earnedMonthlyBonusVipPoints}
              onCreateRoom={handleCreateRoom}
              onNavigate={navigate}
              onEnterRoom={handleEnterRoom}
            />
          );
        }
        if (currentRoute.tab === 'leaderboard') {
          return (
            <LeaderboardScreen
              profiles={allPublicProfiles}
              rooms={mappedRooms}
              customRoomCovers={state.customRoomCovers}
              currentProfile={liveProfile}
              onEnterRoom={handleEnterRoom}
              onOpenUserProfile={(uid) => navigate({ name: 'publicProfile', userId: uid })}
            />
          );
        }
        if (currentRoute.tab === 'messages') {
          return (
            <MessagesScreen
              threads={liveDmThreads}
              unreadNotificationsCount={unreadNotificationsCount}
              onNavigate={navigate}
            />
          );
        }
        return (
          <ProfileHubScreen
            profile={liveProfile}
            userEmail={displayUserEmail}
            isOwnerOrAdmin={isOwnerOrAdmin}
            isOwnerEmail={isOwnerEmail}
            isLegacySession={isLegacySession}
            needsOwnerEmailVerification={needsOwnerEmailVerification}
            onLinkGoogle={handleLinkGoogleAccount}
            onResendVerification={handleResendOwnerVerification}
            onSignOut={handleSignOut}
            onOpenMyRoom={handleOpenMyRoom}
            onNavigate={navigate}
            onCopyId={handleCopyId}
          />
        );

      case 'ownerAdmin':
        return (
          <OwnerAdminScreen
            firebaseUser={firebaseUser}
            firestoreWallet={firestoreWallet}
            isDelegatedAdmin={isDelegatedAdmin}
            onOpenRechargeAgencyAdmin={() => navigate({ name: 'rechargeAgencyAdmin' })}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'ownerManagement':
        return (
          <OwnerManagementPanel
            firebaseUser={firebaseUser}
            firestoreWallet={firestoreWallet}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'levels':
        return (
          <LevelsScreen
            profile={liveProfile}
            initialTab={currentRoute.initialTab}
            onBack={goBack}
          />
        );

      case 'publicProfile': {
        const targetUser =
          currentRoute.userId && currentRoute.userId !== firebaseUser.uid
            ? searchableUsers.find((u) => u.id === currentRoute.userId)
            : undefined;
        return (
          <PublicProfileScreen
            profile={liveProfile}
            targetUser={targetUser}
            allUsers={searchableUsers}
            isOwnerEmail={isOwnerEmail}
            rooms={allSearchableRooms}
            onToggleFollow={handleToggleFollowUser}
            onBlockUser={handleBlockUser}
            onEnterRoom={handleEnterRoom}
            onOpenChat={handleOpenChatWithUser}
            onNavigate={navigate}
            onCopyId={handleCopyId}
            onToast={showToast}
            onBack={goBack}
          />
        );
      }

      case 'svipClub':
        return (
          <SvipClubScreen
            initialTier={currentRoute.initialTier ?? 2}
            onActivate={(tier) => {
              showToast(`تم عرض باقة SVIP${tier} — يتطلب التفعيل موافقة الإدارة أو الرصيد المعتمد.`);
            }}
            onBack={goBack}
          />
        );

      case 'editProfile':
        return (
          <EditProfileScreen
            profile={liveProfile}
            coins={state.coins}
            isInfiniteCoins={isOwnerEmail}
            pricingConfig={appPricingConfig}
            onUpdateProfile={handleUpdateProfile}
            onActivateAnimatedAvatar={handleActivateAnimatedAvatar}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'wallet':
        return (
          <WalletScreen
            initialTab={currentRoute.initialTab}
            coins={state.coins}
            diamonds={state.diamonds}
            vipPoints={state.vipSystem.vipPoints}
            isInfiniteCoins={isOwnerEmail}
            hasActiveAgency={hasActiveRechargeAgency}
            invoices={state.invoices}
            firebaseUser={firebaseUser}
            firestoreWallet={firestoreWallet}
            monthEndBonusConfig={monthEndBonusConfig}
            vipMonthEndBonusConfig={vipMonthEndBonusConfig}
            pricingConfig={appPricingConfig}
            onRecharge={handleRecharge}
            onExchange={handleExchange}
            onOpenRechargeAgency={() => navigate({ name: 'rechargeAgency' })}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'voiceRoom': {
        const activeId = currentRoute.roomId ?? '__default__';
        const savedPrefs = readAllSavedRoomPrefs()[activeId];
        const liveDoc = liveRooms.find((r) => r.id === activeId);
        const resolvedMicLayout =
          savedPrefs?.micLayout && VALID_MIC_LAYOUTS.has(savedPrefs.micLayout)
            ? savedPrefs.micLayout
            : liveDoc?.micLayout && VALID_MIC_LAYOUTS.has(liveDoc.micLayout)
              ? (liveDoc.micLayout as RoomSettingsState['micLayout'])
              : state.roomState.micLayout;
        const resolvedBgExpiresAt =
          typeof liveDoc?.backgroundExpiresAt === 'number' && liveDoc.backgroundUrl
            ? liveDoc.backgroundExpiresAt
            : typeof savedPrefs?.roomBackgroundExpiresAt === 'number'
              ? savedPrefs.roomBackgroundExpiresAt
              : state.roomState.roomBackgroundExpiresAt || 0;
        const isBgExpired = resolvedBgExpiresAt > 0 && Date.now() >= resolvedBgExpiresAt;

        const rawActiveBg =
          liveDoc?.backgroundUrl ||
          savedPrefs?.roomBackground ||
          state.roomState.roomBackground ||
          '';
        const resolvedActiveBg =
          isBgExpired || !rawActiveBg || rawActiveBg === LEGACY_PLAIN_ROOM_BG
            ? APP_IMAGES.lionRoomBg
            : rawActiveBg;

        const effectiveRoomState: RoomSettingsState = {
          ...state.roomState,
          ...(savedPrefs || {}),
          roomNumber: liveDoc?.roomNumber || state.roomState.roomNumber,
          hostId: liveDoc?.hostId || state.roomState.hostId,
          roomName: liveDoc?.title || savedPrefs?.roomName || state.roomState.roomName,
          roomTag:
            (liveDoc?.tag === 'Chat' || liveDoc?.tag === 'Party' ? liveDoc.tag : undefined) ||
            savedPrefs?.roomTag ||
            state.roomState.roomTag,
          micLayout: resolvedMicLayout,
          roomCover:
            liveDoc?.coverUrl ||
            savedPrefs?.roomCover ||
            state.customRoomCovers[activeId] ||
            state.roomState.roomCover ||
            '',
          roomCoverExpiresAt: undefined,
          roomBackground: resolvedActiveBg,
          roomBackgroundExpiresAt: isBgExpired ? undefined : resolvedBgExpiresAt || undefined,
        };
        return (
          <VoiceRoomScreen
            roomId={activeId}
            profile={liveProfile}
            coins={state.coins}
            isInfiniteCoins={isOwnerEmail}
            isOwnerEmail={isOwnerEmail}
            roomState={effectiveRoomState}
            users={directoryUsers}
            dmThreads={liveDmThreads}
            unreadNotificationsCount={unreadNotificationsCount}
            notifications={myNotifications}
            equippedFrame={equippedLoadout.frame}
            equippedWave={equippedLoadout.wave}
            equippedEntry={equippedLoadout.entry}
            equippedBubble={equippedLoadout.bubble}
            equippedBanner={equippedLoadout.banner}
            pricingConfig={appPricingConfig}
            onUpdateRoom={handleUpdateRoom}
            onPurchaseCustomRoomBackground={(cost, durationLabel) =>
              handlePurchaseCustomRoomBackground(cost, activeId, durationLabel)
            }
            onAddLog={handleAddRoomLog}
            onSendGift={handleSendGift}
            onCoinsSynced={(bal) => setState((prev) => ({ ...prev, coins: bal }))}
            onOpenWallet={() => navigate({ name: 'wallet', initialTab: 'recharge' })}
            onOpenUserProfile={(u) => navigate({ name: 'publicProfile', userId: u.id })}
            onOpenChat={handleOpenChatWithUser}
            onSendDirectMessage={handleSendDirectMessage}
            onSendDirectImage={handleSendDirectImage}
            onSendDirectVoice={handleSendDirectVoice}
            onMarkDmThreadRead={(threadId) => {
              if (firebaseUser) void markDmThreadReadInFirestore(threadId, firebaseUser.uid);
            }}
            onMarkNotificationRead={(notifId) => {
              if (firebaseUser) void markNotificationReadInFirestore(firebaseUser.uid, notifId);
            }}
            onToggleFollow={handleToggleFollowUser}
            onBlockUser={handleBlockUser}
            onToast={showToast}
            sharedLiveSeats={activeId === joinedRoomId ? joinedRoomSeats : undefined}
            sharedMyMuted={activeId === joinedRoomId ? myJoinedRoomMuted : undefined}
            onSharedMutedChange={activeId === joinedRoomId ? setMyJoinedRoomMuted : undefined}
            sharedActiveSpeakerIds={activeId === joinedRoomId ? sharedActiveSpeakerIds : undefined}
            sharedUnlockAudio={activeId === joinedRoomId ? sharedUnlockAudio : undefined}
            sharedEnableMic={activeId === joinedRoomId ? sharedEnableMic : undefined}
            sharedRetryVoice={activeId === joinedRoomId ? sharedRetryVoice : undefined}
            sharedDisconnectVoice={activeId === joinedRoomId ? sharedDisconnectVoice : undefined}
            sharedVoiceStatus={activeId === joinedRoomId ? sharedVoiceStatus : undefined}
            sharedMicError={activeId === joinedRoomId ? sharedMicError : undefined}
            sharedAudioBlocked={activeId === joinedRoomId ? sharedAudioBlocked : undefined}
            onMinimize={() => handleMinimizeRoom(activeId)}
            onExit={() => handleExitRoom(activeId)}
          />
        );
      }

      case 'vipCenter':
        return (
          <VipCenterScreen
            initialTier={currentRoute.initialTier ?? state.vipSystem.currentTier}
            profileName={liveProfile.name}
            profileAvatar={liveProfile.avatar}
            profileId={liveProfile.accountId || liveProfile.id}
            coins={state.coins}
            isInfiniteCoins={isOwnerEmail}
            vipSystem={state.vipSystem}
            onConvertCoins={handleConvertCoinsToVip}
            onUpgradeTier={handleUpgradeVipTier}
            onRunMaintenance={handleRunVipMaintenance}
            onBack={goBack}
          />
        );

      case 'settings':
        return (
          <SettingsScreen
            isOwnerEmail={isOwnerEmail}
            onOpenWebsite={openOfficialWebsite}
            onNavigate={navigate}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'vipSettings':
        return (
          <VipSettingsScreen
            settings={state.vipSettings}
            onToggle={handleToggleVipSetting}
            onBack={goBack}
          />
        );

      case 'blacklist':
        return (
          <BlacklistScreen
            blacklist={blacklistUsers}
            onUnblock={async (id) => {
              try {
                await unblockUserInFirestore(firebaseUser.uid, id);
                showToast('تم إلغاء الحظر بنجاح');
              } catch {
                showToast('تعذر إلغاء الحظر');
              }
            }}
            onBack={goBack}
          />
        );

      case 'language':
        return (
          <LanguageScreen
            selected={state.language}
            onSelect={(lang) => {
              setState((prev) => ({ ...prev, language: lang }));
              showToast('تم تحديث اللغة المفضلة');
            }}
            onBack={goBack}
          />
        );

      case 'myEvents':
        return <MyEventsScreen onBack={goBack} />;

      case 'shop':
        return (
          <ShopScreen
            uid={firebaseUser.uid}
            profileName={liveProfile.name}
            profileAvatar={liveProfile.avatar}
            coins={state.coins}
            isInfiniteCoins={isOwnerEmail}
            ownedFrames={state.ownedFrames}
            activeFrameId={state.activeFrameId}
            pricingConfig={appPricingConfig}
            onBuyOrEquipFrame={handleBuyOrEquipFrame}
            onSpendCoins={handleSpendCoins}
            onLoadoutChange={handleLoadoutChange}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'myBag':
        return (
          <MyBagScreen
            uid={firebaseUser.uid}
            profile={liveProfile}
            isOwnerEmail={isOwnerEmail}
            onLoadoutChange={handleLoadoutChange}
            onOpenShop={() => navigate({ name: 'shop' })}
            onOpenVip={() => navigate({ name: 'vipCenter', initialTier: liveProfile.vipTier })}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'medals':
        return <MedalsScreen onBack={goBack} />;

      case 'agency':
        return (
          <AgencyScreen
            agencyName={liveProfile.agencyName}
            agencyId={liveProfile.agencyId}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'rechargeAgency':
        return (
          <RechargeAgencyScreen
            userId={liveProfile.id}
            accountId={liveProfile.accountId}
            userName={liveProfile.name}
            onOpenAdmin={() => navigate({ name: 'rechargeAgencyAdmin' })}
            canOpenAdmin={isOwnerEmail}
            isInfiniteCoins={isOwnerEmail}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'rechargeAgencyAdmin':
        if (!isOwnerEmail) {
          return (
            <div className="min-h-screen w-full bg-[#0B0614] flex items-center justify-center p-6 text-center text-white">
              <div className="max-w-sm w-full rounded-3xl bg-[#1A0920] border border-rose-500/40 p-7 space-y-4">
                <ShieldCheck className="w-10 h-10 text-rose-400 mx-auto" />
                <h2 className="text-lg font-extrabold">وصول مقيد</h2>
                <p className="text-xs text-white/70">
                  لوحة إدارة وكالات الشحن متاحة فقط لحسابَي المالك الرسميين.
                </p>
                <button
                  type="button"
                  onClick={goBack}
                  className="px-6 h-10 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold cursor-pointer"
                >
                  رجوع
                </button>
              </div>
            </div>
          );
        }
        return (
          <RechargeAgencyAdminScreen
            currentUserId={liveProfile.id}
            currentAccountId={liveProfile.accountId}
            currentUserName={liveProfile.name}
            onToast={showToast}
            onBack={goBack}
          />
        );

      case 'search':
        return (
          <SearchScreen
            rooms={allSearchableRooms}
            users={searchableUsers}
            recentIds={state.recentSearchIds}
            onClearHistory={() => {
              setState((prev) => ({ ...prev, recentSearchIds: [] }));
              showToast('تم مسح سجل البحث');
            }}
            onSaveHistory={(term) => {
              const clean = term.trim();
              if (!clean) return;
              setState((prev) => ({
                ...prev,
                recentSearchIds: [
                  clean,
                  ...prev.recentSearchIds.filter((item) => item !== clean),
                ].slice(0, 10),
              }));
            }}
            onEnterRoom={handleEnterRoom}
            onOpenUserProfile={(u) => navigate({ name: 'publicProfile', userId: u.id })}
            onBack={goBack}
          />
        );

      case 'userList': {
        const viewingOther = Boolean(
          currentRoute.userId && currentRoute.userId !== firebaseUser.uid
        );
        const list =
          currentRoute.kind === 'visitors'
            ? visitorUsers
            : viewingOther
              ? (() => {
                  if (!otherUserListGraph) return [];
                  const ids =
                    currentRoute.kind === 'following'
                      ? otherUserListGraph.followingIds
                      : currentRoute.kind === 'followers'
                        ? otherUserListGraph.followerIds
                        : otherUserListGraph.friendIds;
                  const idSet = new Set(ids);
                  return searchableUsers.filter((u) => idSet.has(u.id));
                })()
              : currentRoute.kind === 'following'
                ? followingUsers
                : currentRoute.kind === 'followers'
                  ? followerUsers
                  : friendUsers;
        return (
          <UserListScreen
            kind={currentRoute.kind}
            users={list}
            onToggleFollow={handleToggleFollowUser}
            onOpenProfile={(u) => navigate({ name: 'publicProfile', userId: u.id })}
            onBack={goBack}
          />
        );
      }

      case 'systemChat':
        return (
          <SystemChatScreen
            kind={currentRoute.kind}
            notifications={myNotifications}
            onOpenUser={(uid) => navigate({ name: 'publicProfile', userId: uid })}
            onMarkRead={(notifId) => {
              if (firebaseUser) void markNotificationReadInFirestore(firebaseUser.uid, notifId);
            }}
            onBack={goBack}
          />
        );

      case 'directChat': {
        const existingThr = liveDmThreads.find((t) => t.id === currentRoute.threadId);
        // Derive peer UID from threadId (`uidA_uidB`) if thread doc isn't created/synced yet
        const derivedPeerUid = (() => {
          const prefix = `${firebaseUser.uid}_`;
          const suffix = `_${firebaseUser.uid}`;
          if (currentRoute.threadId.startsWith(prefix)) {
            return currentRoute.threadId.slice(prefix.length);
          }
          if (currentRoute.threadId.endsWith(suffix)) {
            return currentRoute.threadId.slice(0, -suffix.length);
          }
          return '';
        })();
        const matchedPeer =
          activeChatPeerDraft &&
          buildDmThreadId(firebaseUser.uid, activeChatPeerDraft.id) === currentRoute.threadId
            ? activeChatPeerDraft
            : derivedPeerUid
              ? searchableUsers.find((u) => u.id === derivedPeerUid) ?? null
              : null;

        const thr: ChatThread | null =
          existingThr ||
          (matchedPeer
            ? {
                id: currentRoute.threadId,
                peerUid: matchedPeer.id,
                peerFrameUrl: matchedPeer.frameUrl,
                peerFrameKind: matchedPeer.frameKind,
                name: matchedPeer.name,
                time: '',
                preview: 'ابدأ المحادثة الآن',
                unread: 0,
                vipTier: matchedPeer.vipTier,
                initials: matchedPeer.initials,
                hue: matchedPeer.hue,
                avatarSrc: matchedPeer.avatarSrc,
                messages: [],
              }
            : derivedPeerUid
              ? {
                  id: currentRoute.threadId,
                  peerUid: derivedPeerUid,
                  name: 'مستخدم',
                  time: '',
                  preview: 'ابدأ المحادثة الآن',
                  unread: 0,
                  initials: 'م',
                  hue: 'from-purple-500 to-indigo-900',
                  messages: [],
                }
              : null);
        if (!thr) {
          return (
            <MessagesScreen
              threads={liveDmThreads}
              unreadNotificationsCount={unreadNotificationsCount}
              onNavigate={navigate}
            />
          );
        }
        const formattedMessages: ChatThread['messages'] = activeThreadMessages.map((m) => {
          const dt = m.createdAt?.toDate?.();
          const time = dt
            ? `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
            : 'الآن';
          return {
            id: m.id,
            fromMe: m.senderUid === firebaseUser.uid,
            text: m.text || '',
            time,
            type: m.type || 'text',
            imageUrl: m.imageUrl,
            audioUrl: m.audioUrl,
            audioDurationSec: m.audioDurationSec,
          };
        });
        return (
          <DirectChatScreen
            thread={thr}
            messagesOverride={formattedMessages}
            onSend={(text) => handleSendDirectMessage(thr, text)}
            onSendImage={(file) => handleSendDirectImage(thr, file)}
            onSendVoice={(blob, mime, dur) => handleSendDirectVoice(thr, blob, mime, dur)}
            onOpenProfile={(peerUid) => navigate({ name: 'publicProfile', userId: peerUid })}
            onBack={goBack}
          />
        );
      }
    }
  };

  return (
    <MobilePhoneShell onOpenWebsite={openOfficialWebsite}>
      <div
        dir="rtl"
        className={`min-h-full w-full text-white ${isFullscreenRoom ? 'bg-transparent' : 'bg-[#0B0614]'}`}
      >
        <ToastBanner message={toast} />

        {/* One-Time First-Login Permissions Modal (Notifications, Audio/Mic, Gallery) */}
        {firebaseUser &&
          !permissionsModalDismissed &&
          !hasCompletedAppPermissions(firebaseUser.uid) && (
            <AppPermissionsModal
              uid={firebaseUser.uid}
              onComplete={() => {
                setPermissionsModalDismissed(true);
                showToast('تم حفظ الصلاحيات بنجاح — الصوت والإشعارات مفعلة دائماً');
              }}
            />
          )}

        {/* Main Mobile-Only Content Canvas */}
        <main className="min-h-full w-full">
          {renderScreen()}
        </main>

        {/* Floating Minimized Voice Room Window (keeps LiveKit audio, mic & seat active while browsing) */}
        {minimizedRoom && currentRoute.name !== 'voiceRoom' && (() => {
          const liveMinDoc = liveRooms.find((r) => r.id === minimizedRoom.id);
          const liveMinRoom = liveMinDoc
            ? mapVoiceRoomDocToSummary(liveMinDoc, 0)
            : minimizedRoom;
          const cover = state.customRoomCovers[liveMinRoom.id] || liveMinRoom.coverSrc;
          const hasActiveSpeaker = sharedActiveSpeakerIds.size > 0;
          return (
            <div
              role="region"
              aria-label="الغرفة المصغرة"
              className={`fixed left-3 z-50 flex items-center gap-2 p-2 pl-2.5 rounded-full bg-gradient-to-l from-[#2A0B45]/95 via-[#180726]/95 to-[#12041C]/95 border border-[#FFD700]/45 shadow-[0_12px_36px_rgba(0,0,0,0.65),0_0_24px_rgba(147,51,234,0.38)] backdrop-blur-xl max-w-[300px] ${
                currentRoute.name === 'directChat' ? 'top-20' : 'bottom-24'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  void sharedUnlockAudio();
                  handleEnterRoom(liveMinRoom);
                }}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-right cursor-pointer"
              >
                <div className="relative w-11 h-11 rounded-full shrink-0">
                  <span
                    className={`absolute -inset-1 rounded-full border-2 ${
                      hasActiveSpeaker ? 'border-emerald-300 animate-ping' : 'border-emerald-400/60'
                    }`}
                  />
                  <div className="relative w-full h-full rounded-full overflow-hidden border-2 border-[#FFD700]/75 bg-gradient-to-br from-purple-600 to-indigo-950 flex items-center justify-center font-extrabold text-white">
                    {cover ? (
                      <RoyalImage src={cover} alt={liveMinRoom.title} className="w-full h-full object-cover" />
                    ) : (
                      liveMinRoom.hostName[0] || 'ل'
                    )}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 border border-[#14051F] flex items-center justify-center">
                    <Radio className="w-2.5 h-2.5 text-white" />
                  </span>
                </div>
                <div className="min-w-0 pr-0.5">
                  <p className="text-xs font-extrabold text-white truncate">
                    {liveMinRoom.title}
                  </p>
                  <p className="text-[10px] font-semibold text-emerald-300 tabular-nums truncate">
                    {sharedAudioBlocked
                      ? 'اضغط لتشغيل الصوت'
                      : hasActiveSpeaker
                        ? 'صوت مباشر الآن • العودة'
                        : sharedVoiceStatus === 'connected'
                          ? `${Math.max(1, liveMinRoom.listeners).toLocaleString('en-US')} مستمع • متصل`
                          : `${Math.max(1, liveMinRoom.listeners).toLocaleString('en-US')} مستمع • العودة`}
                  </p>
                </div>
              </button>
              {myJoinedSeatNumber > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    void sharedUnlockAudio();
                    handleToggleSharedMute();
                  }}
                  aria-label={myJoinedRoomMuted ? 'فتح الميكروفون' : 'كتم الميكروفون'}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    myJoinedRoomMuted
                      ? 'bg-rose-600/80 border-rose-300/60 text-white'
                      : 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/40'
                  }`}
                >
                  {myJoinedRoomMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleExitRoom(liveMinRoom.id)}
                aria-label="مغادرة الغرفة"
                className="w-8 h-8 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 flex items-center justify-center text-rose-200 shrink-0 cursor-pointer transition-colors"
              >
                <Power className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}

        {/* Mobile Royal Bottom Navigation Bar (rigidly anchored to viewport bottom on mobile & desktop frame) */}
        {isMainTabView && (
          <nav
            aria-label="التنقل الرئيسي"
            className="fixed bottom-0 inset-x-0 z-40 min-h-[5rem] pb-[env(safe-area-inset-bottom)] bg-gradient-to-t from-[#160409] via-[#2C0712]/98 to-[#1D0514]/95 backdrop-blur-xl border-t border-[#FFD700]/40 shadow-[0_-12px_36px_rgba(0,0,0,0.65)]"
          >
            <div className="h-20 max-w-md mx-auto grid grid-cols-4 items-center px-2">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchTab(item.id)}
                    aria-label={item.label}
                    className="relative h-full w-full flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer"
                  >
                    {active && (
                      <span className="absolute top-0 w-10 h-0.5 rounded-full bg-gradient-to-l from-[#FFF3B0] via-[#FFD700] to-[#B45309] shadow-[0_0_10px_#FFD700]" />
                    )}
                    <div className="relative w-10 h-10 flex items-center justify-center shrink-0">
                      <BottomNavRoyalIcon kind={item.id} active={active} />
                    </div>
                    <span
                      className={`text-[11px] font-extrabold leading-none whitespace-nowrap transition-colors ${
                        active ? 'text-[#FFE066]' : 'text-white/70'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    </MobilePhoneShell>
  );
}
