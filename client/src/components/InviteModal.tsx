import React, { useEffect, useState } from 'react';
import { X, Copy, Check, Tv, Wifi, Globe } from 'lucide-react';
import type { ServerNetworkInfo } from '@shared/types';
import { QrCodeBox } from './QrCodeBox';

interface InviteModalProps {
  roomCode: string;
  onClose: () => void;
}

export const InviteModal: React.FC<InviteModalProps> = ({ roomCode, onClose }) => {
  const [netInfo, setNetInfo] = useState<ServerNetworkInfo | null>(null);
  const [urlMode, setUrlMode] = useState<'auto' | 'lan' | 'current'>('auto');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/server-info')
      .then((r) => r.json())
      .then((data: ServerNetworkInfo) => setNetInfo(data))
      .catch(() => {});
  }, []);

  const isLocalhost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  const currentOriginUrl = `${window.location.origin}/room/${roomCode}`;
  // If running dev Vite on 5173, rewrite LAN IP to current frontend port if dev, else server port
  const lanBase = netInfo?.lanUrls?.[0]
    ? isLocalhost && window.location.port === '5173'
      ? netInfo.lanUrls[0].replace(`:${netInfo.port}`, ':5173')
      : netInfo.lanUrls[0]
    : null;
  const lanJoinUrl = lanBase ? `${lanBase}/room/${roomCode}` : null;
  const publicJoinUrl = netInfo?.publicUrl
    ? `${netInfo.publicUrl.replace(/\/$/, '')}/room/${roomCode}`
    : null;

  const activeJoinUrl =
    urlMode === 'lan' && lanJoinUrl
      ? lanJoinUrl
      : urlMode === 'current'
        ? currentOriginUrl
        : isLocalhost && lanJoinUrl
          ? lanJoinUrl
          : publicJoinUrl || currentOriginUrl;

  const tvUrl = `${window.location.origin}/tv/${roomCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeJoinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#23140D]/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="paper-card w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#D7C39C] bg-[#F5E9CE]">
          <h2 className="font-display text-xl font-bold text-[#23140D]">
            Mời Cả Nhà Vào Sòng
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#E5D3AF] text-[#614938]"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4">
          {/* Room code pill */}
          <div className="text-center">
            <div className="text-xs font-medium text-[#614938] mb-1">Mã phòng</div>
            <div className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#B8221A] text-[#FFFBF0] font-display text-3xl font-extrabold tracking-[0.18em] shadow-sm">
              {roomCode}
            </div>
          </div>

          {/* QR Code */}
          <QrCodeBox url={activeJoinUrl} size={210} />

          {/* Network toggle if LAN detected */}
          {lanJoinUrl && (
            <div className="flex items-center gap-1.5 p-1 rounded-full bg-[#EFE3C8] border border-[#D7C39C] text-xs font-medium">
              <button
                type="button"
                onClick={() => setUrlMode('lan')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${
                  activeJoinUrl === lanJoinUrl
                    ? 'bg-[#FFFBF0] text-[#23140D] shadow-xs'
                    : 'text-[#614938]'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                Wi-Fi ở nhà (LAN)
              </button>
              <button
                type="button"
                onClick={() => setUrlMode('current')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${
                  activeJoinUrl === currentOriginUrl
                    ? 'bg-[#FFFBF0] text-[#23140D] shadow-xs'
                    : 'text-[#614938]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Link hiện tại
              </button>
            </div>
          )}

          {/* Link box + copy */}
          <div className="w-full flex items-center gap-2 p-2 rounded-xl bg-[#F5E9CE] border border-[#D7C39C]">
            <input
              type="text"
              readOnly
              value={activeJoinUrl}
              className="flex-1 bg-transparent text-xs font-medium text-[#23140D] outline-none truncate px-1.5"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="btn-vermilion inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Đã chép' : 'Chép link'}
            </button>
          </div>

          <p className="text-xs text-[#614938] text-center leading-relaxed">
            Mọi người mở camera điện thoại quét mã QR hoặc bấm vào link gửi qua Zalo là vào phòng chơi ngay, không cần cài ứng dụng.
          </p>

          {/* TV Mode shortcut */}
          <a
            href={tvUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full btn-indigo flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold no-underline"
          >
            <Tv className="w-4 h-4" />
            Mở Chế Độ Màn Hình Lớn (TV / Laptop)
          </a>
        </div>
      </div>
    </div>
  );
};
