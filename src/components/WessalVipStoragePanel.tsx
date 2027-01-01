import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  CreditCard,
  Eye,
  FileCode2,
  Flag,
  Folder,
  Frame,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Waves,
  X,
} from 'lucide-react';
import {
  fetchWessalVipAssets,
  listWessalFolder,
  type WessalFolderListing,
  type WessalStorageItem,
} from '../services/wessalStorage';
import { SvgaPlayer } from './SvgaPlayer';
import { AlphaVideoPlayer } from './AlphaVideoPlayer';
import { VoiceWaveRing } from './VoiceWaveRing';

interface WessalVipStoragePanelProps {
  level: number;
}

const VIP_FILE_LABELS: Record<string, string> = {
  'badge.png': 'الشارة (Badge)',
  'chat_bubble.png': 'فقاعة الدردشة',
  'entry_effect_transparent.png': 'تأثير الدخول الشفاف',
  'frame.svga': 'الإطار (SVGA)',
  'gift_banner.png': 'بانر الإهداء / الدخول',
  'room_entrance_alpha.mp4': 'دخولية الغرفة (شفافة)',
  'vip_card.png': 'بطاقة VIP',
  'voice_wave.webp': 'موجة صوتية متحركة',
};

const HIDDEN_VIP_FILES = new Set(['contents.txt', 'half_screen.png']);

function isVoiceWaveFile(name: string): boolean {
  return name.toLowerCase().includes('voice_wave') || name.toLowerCase().includes('wave');
}

function getKindBadge(item: WessalStorageItem): string {
  if (isVoiceWaveFile(item.name)) return 'موجة متحركة';
  if (item.kind === 'video') return 'دخولية شفافة';
  if (item.kind === 'svga') return 'SVGA متحرك';
  return 'صورة';
}

export const WessalVipStoragePanel: React.FC<WessalVipStoragePanelProps> = ({ level }) => {
  const [listing, setListing] = useState<WessalFolderListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewItem, setPreviewItem] = useState<WessalStorageItem | null>(null);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    const res = await fetchWessalVipAssets(level);
    setListing(res);
    setLoading(false);
  }, [level]);

  const openSubFolder = useCallback(async (fullPath: string) => {
    setLoading(true);
    const res = await listWessalFolder(fullPath);
    setListing(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  // Permanently exclude contents.txt and half_screen.png («نصف الشاشة»)
  const mediaItems = (listing?.items || []).filter(
    (item) => !HIDDEN_VIP_FILES.has(item.name.toLowerCase()),
  );
  const hasFile = (fileName: string) =>
    mediaItems.some((item) => item.name.toLowerCase() === fileName.toLowerCase());

  const checklist = [
    { label: 'Badge (الشارة)', icon: BadgeCheck, active: hasFile('badge.png') || level >= 1 },
    { label: 'Chat Bubble (فقاعة الدردشة)', icon: MessageSquare, active: hasFile('chat_bubble.png') || level >= 1 },
    { label: 'Entry Effect (تأثير الدخول)', icon: Sparkles, active: hasFile('entry_effect_transparent.png') || hasFile('room_entrance_alpha.mp4') || level >= 5 },
    { label: 'Frame (الإطار SVGA)', icon: Frame, active: hasFile('frame.svga') || level >= 1 },
    { label: 'Alpha Entry (VIP 5+)', icon: FileCode2, active: hasFile('room_entrance_alpha.mp4') },
    { label: 'Gifter Banner (بانر الدخول/الإهداء)', icon: Flag, active: hasFile('gift_banner.png') || level >= 1 },
    { label: 'VIP Card (بطاقة البروفايل)', icon: CreditCard, active: hasFile('vip_card.png') || level >= 1 },
    { label: 'Voice Waves (موجات الصوت)', icon: Waves, active: hasFile('voice_wave.webp') },
  ];

  const renderItemMedia = (item: WessalStorageItem, maxWidth = 300) => {
    if (isVoiceWaveFile(item.name)) {
      return (
        <VoiceWaveRing
          url={item.url}
          kind={item.kind}
          alt={VIP_FILE_LABELS[item.name.toLowerCase()] || item.name}
          className="w-full h-full p-2"
        />
      );
    }
    if (item.kind === 'video') {
      return (
        <AlphaVideoPlayer
          url={item.url}
          alt={VIP_FILE_LABELS[item.name.toLowerCase()] || item.name}
          maxWidth={maxWidth}
          className="w-full h-full"
        />
      );
    }
    if (item.kind === 'svga') {
      return (
        <SvgaPlayer
          url={item.url}
          alt={VIP_FILE_LABELS[item.name.toLowerCase()] || item.name}
          className="w-full h-full"
        />
      );
    }
    if (item.kind === 'image') {
      return (
        <img
          src={item.url}
          alt={item.name}
          referrerPolicy="no-referrer"
          className="max-w-full max-h-full w-auto h-auto object-contain"
        />
      );
    }
    return (
      <div className="flex flex-col items-center gap-1">
        <FileCode2 className="w-7 h-7 text-[#FFD700]" />
        <span className="text-[10px] font-mono text-amber-200 uppercase">{item.kind}</span>
      </div>
    );
  };

  return (
    <section className="mt-5 rounded-3xl bg-black/35 border border-[#FFD700]/30 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-[#FFE066]">
            أصول ومظاهر VIP {level} من Storage
          </h3>
          <p className="text-[11px] text-amber-100/65 mt-0.5">
            تحميل تلقائي وعرض مباشر بشفافية كاملة (SVGA + MP4 Alpha + موجات صوتية متحركة) دون روابط خارجية.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAssets()}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#FFD700]/35 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#FFE066] hover:bg-white/10 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          تحديث
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
        {checklist.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className={`rounded-xl border p-2.5 flex items-center gap-2 text-xs ${
                item.active
                  ? 'border-[#FFD700]/30 bg-amber-500/10 text-amber-50'
                  : 'border-white/10 bg-white/[0.03] text-white/40'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${item.active ? 'text-[#FFD700]' : 'text-white/30'}`} />
              <span className="truncate font-semibold">{item.label}</span>
            </div>
          );
        })}
      </div>

      {!loading && listing && listing.folders.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-3">
          {listing.folders.map((folder) => (
            <button
              key={folder.fullPath}
              type="button"
              onClick={() => void openSubFolder(folder.fullPath)}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 hover:border-[#FFD700]/50 p-2.5 text-right cursor-pointer"
            >
              <Folder className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-xs font-bold text-white truncate" dir="auto">{folder.name}</span>
            </button>
          ))}
        </div>
      )}

      {!loading && listing && listing.status === 'ok' && mediaItems.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {mediaItems.map((item) => (
            <button
              key={item.fullPath}
              type="button"
              onClick={() => setPreviewItem(item)}
              className="rounded-xl border border-white/10 hover:border-[#FFD700]/50 bg-[#12091F]/80 overflow-hidden text-right cursor-pointer transition-colors flex flex-col"
            >
              <div className="relative w-full aspect-square flex items-center justify-center p-2.5 overflow-hidden bg-[radial-gradient(circle_at_center,rgba(147,51,234,0.16),rgba(0,0,0,0.55))]">
                {renderItemMedia(item, 280)}
              </div>
              <div className="px-2.5 py-2 flex items-center justify-between gap-2 border-t border-white/[0.06]">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-white truncate">
                    {VIP_FILE_LABELS[item.name.toLowerCase()] || item.name}
                  </p>
                  <p className="text-[10px] text-amber-200/70 truncate font-semibold">
                    {getKindBadge(item)}
                  </p>
                </div>
                <Eye className="w-3.5 h-3.5 text-[#FFD700] shrink-0" />
              </div>
            </button>
          ))}
        </div>
      )}

      {!loading && listing && listing.status !== 'ok' && (
        <p className="text-[11px] text-amber-100/60">
          {listing.status === 'unauthorized'
            ? 'سجّل الدخول لعرض ملفات VIP الفعلية.'
            : `لا توجد ملفات إضافية محمّلة حالياً لمستوى VIP ${level}.`}
        </p>
      )}

      {/* Inline Full-Size Preview Modal (Zero External Links) */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#1A0D33] border border-[#FFD700]/45 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-extrabold text-[#FFE066] truncate">
                  {VIP_FILE_LABELS[previewItem.name.toLowerCase()] || previewItem.name}
                </h4>
                <p className="text-[10px] text-purple-200/75">{getKindBadge(previewItem)}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="إغلاق المعاينة"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative aspect-square w-full rounded-2xl bg-[radial-gradient(circle_at_center,rgba(126,34,206,0.25),rgba(5,2,12,0.85))] border border-white/10 flex items-center justify-center p-3 overflow-hidden">
              {renderItemMedia(previewItem, 460)}
            </div>
            <button
              type="button"
              onClick={() => setPreviewItem(null)}
              className="w-full h-10 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
