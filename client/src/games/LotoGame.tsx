import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Shuffle,
  Trash2,
  Play,
  Volume2,
  VolumeX,
  Trophy,
  BellRing,
  Grid3X3,
  RefreshCw,
  Timer,
  CheckCircle2,
  Layers,
  Upload,
  QrCode,
  Check,
  X,
  ShieldCheck,
  Clock,
  Download,
  ZoomIn,
  Crown,
  Music,
} from 'lucide-react';
import type {
  LotoSheetColor,
  LotoTicket,
  LotoTicketApprovalStatus,
  RoomPublicState,
} from '@shared/types';
import { verifyLotoKinh } from '@shared/games';
import { buildVietQrUrl, formatVnd } from '@shared/ledger';
import { emitRoomAction } from '../lib/api';
import { compressQrImageFile } from '../lib/imageCompress';
import {
  getLotoBgmVolume,
  isLotoBgmEnabled,
  isVoiceEnabled,
  playErrorThud,
  playLotoBall,
  playWinFanfare,
  setLotoBgmEnabled,
  setLotoBgmVolume,
  setVoiceEnabled,
  speakAnnouncement,
  speakGameCueGroup,
  speakLotoNumber,
  syncLotoBgmPlayback,
} from '../lib/sound';

interface LotoGameProps {
  room: RoomPublicState;
  myPlayerId: string;
  onNotify: (msg: string, isError?: boolean) => void;
  onOpenProfile?: () => void;
}

const SHEET_STYLES: Record<
  LotoSheetColor,
  {
    headerBg: string;
    headerText: string;
    blankBg: string;
    frameDivider: string;
    border: string;
    stampBg: string;
    label: string;
  }
> = {
  rose: {
    headerBg: 'bg-[#A91F18]',
    headerText: 'text-[#FFFBF0]',
    blankBg: 'bg-[#F5CECA]',
    frameDivider: 'border-[#B8221A]/35',
    border: 'border-[#B8221A]/55',
    stampBg: 'bg-[#B8221A]',
    label: 'Tờ Đỏ Son',
  },
  gold: {
    headerBg: 'bg-[#B57610]',
    headerText: 'text-[#FFFBF0]',
    blankBg: 'bg-[#F5DFAA]',
    frameDivider: 'border-[#C68616]/45',
    border: 'border-[#C68616]/60',
    stampBg: 'bg-[#B57610]',
    label: 'Tờ Hoàng Kim',
  },
  jade: {
    headerBg: 'bg-[#18603E]',
    headerText: 'text-[#FFFBF0]',
    blankBg: 'bg-[#C8E8D6]',
    frameDivider: 'border-[#1B6B45]/40',
    border: 'border-[#1B6B45]/55',
    stampBg: 'bg-[#18603E]',
    label: 'Tờ Lục Ngọc',
  },
  indigo: {
    headerBg: 'bg-[#1A3555]',
    headerText: 'text-[#FFFBF0]',
    blankBg: 'bg-[#CBD9EA]',
    frameDivider: 'border-[#1D3A5C]/40',
    border: 'border-[#1D3A5C]/55',
    stampBg: 'bg-[#1A3555]',
    label: 'Tờ Xanh Chàm',
  },
  amber: {
    headerBg: 'bg-[#A64B08]',
    headerText: 'text-[#FFFBF0]',
    blankBg: 'bg-[#F3D4B2]',
    frameDivider: 'border-[#B45309]/40',
    border: 'border-[#B45309]/55',
    stampBg: 'bg-[#A64B08]',
    label: 'Tờ Hổ Phách',
  },
};

const PRICE_PRESETS = [5, 10, 20, 50];

function getTicketStatus(t: LotoTicket): LotoTicketApprovalStatus {
  return t.approvalStatus ?? 'approved';
}

function getTicketBestRowHits(ticket: LotoTicket, drawnSet: Set<number>): number {
  let best = 0;
  for (const row of ticket.grid) {
    let hits = 0;
    for (const c of row) {
      if (c !== null && drawnSet.has(c)) hits++;
    }
    if (hits > best) best = hits;
  }
  return best;
}

function ticketHasNumber(ticket: LotoTicket, num: number | null): boolean {
  if (num === null) return false;
  return ticket.grid.some((r) => r.includes(num));
}

export const LotoGame: React.FC<LotoGameProps> = ({
  room,
  myPlayerId,
  onNotify,
  onOpenProfile,
}) => {
  const [autoHighlight, setAutoHighlight] = useState(true);
  const [showBoard, setShowBoard] = useState(false);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [stackAllSheets, setStackAllSheets] = useState(false);
  const [voiceOn, setVoiceOn] = useState(isVoiceEnabled());
  const [bgmOn, setBgmOn] = useState(isLotoBgmEnabled());
  const [bgmVol, setBgmVol] = useState(getLotoBgmVolume());
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Host QR uploader & start confirmation states
  const [showHostQrPanel, setShowHostQrPanel] = useState(false);
  const [qrNoteInput, setQrNoteInput] = useState(room.hostQrNote ?? '');
  const [uploadingQr, setUploadingQr] = useState(false);
  const [showStartWarning, setShowStartWarning] = useState(false);
  const [guestQrMode, setGuestQrMode] = useState<'uploaded' | 'vietqr'>('uploaded');
  const [zoomQrSrc, setZoomQrSrc] = useState<{ src: string; title: string; subtitle?: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const finalizedWindowRef = useRef<number | null>(null);

  useEffect(() => {
    setQrNoteInput(room.hostQrNote ?? '');
  }, [room.hostQrNote]);

  // Keep local voice/BGM button state synced with role-based default audio
  useEffect(() => {
    setVoiceOn(isVoiceEnabled());
    setBgmOn(isLotoBgmEnabled());
  }, [room.hostId, myPlayerId]);

  const prevNumberRef = useRef<number | null>(room.loto.currentNumber);
  const prevPhaseRef = useRef(room.loto.phase);
  const prevFalseKinhRef = useRef<number>(room.loto.lastFalseKinh?.at ?? 0);
  const prevApprovedRef = useRef<number>(room.loto.lastApproved?.at ?? 0);
  const prevPaidClaimRef = useRef<number>(room.loto.lastPaidClaim?.at ?? 0);
  const announcedWaitingRef = useRef<Set<string>>(new Set());

  const loto = room.loto;
  const isHost = room.hostId === myPlayerId;
  const hostPlayer = room.players.find((p) => p.id === room.hostId);
  const mePlayer = room.players.find((p) => p.id === myPlayerId);
  const myTickets = loto.tickets[myPlayerId] ?? [];
  const drawnSet = new Set(loto.drawnNumbers);

  useEffect(() => {
    if (loto.pendingTicketCount === 0) {
      setShowStartWarning(false);
    }
  }, [loto.pendingTicketCount]);

  // Clamp active sheet tab index if tickets removed or new round starts
  useEffect(() => {
    if (activeSheetIdx >= myTickets.length && myTickets.length > 0) {
      setActiveSheetIdx(myTickets.length - 1);
    }
  }, [myTickets.length, activeSheetIdx]);

  const totalTicketsSold = loto.approvedTicketCount + loto.pendingTicketCount;
  const myApprovedTickets = myTickets.filter((t) => getTicketStatus(t) === 'approved');
  const myUnapprovedTickets = myTickets.filter((t) => getTicketStatus(t) !== 'approved');
  const myPendingTickets = myTickets.filter((t) => getTicketStatus(t) === 'pending');

  const myReadyKinh = myApprovedTickets.some(
    (t) => verifyLotoKinh(t, loto.drawnNumbers) !== null
  );
  const myAlreadyClaimedKinh = loto.winners.some((w) => w.playerId === myPlayerId);
  const falseKinhCooldownSec =
    loto.falseKinhCooldownUntil && loto.falseKinhCooldownUntil > nowMs
      ? Math.max(1, Math.ceil((loto.falseKinhCooldownUntil - nowMs) / 1000))
      : 0;
  const kinhWindowSec =
    loto.phase === 'kinh_window' && loto.kinhWindowEndsAt
      ? Math.max(0, Math.ceil((loto.kinhWindowEndsAt - nowMs) / 1000))
      : 0;

  // Live 250ms countdown ticker during 5s Đồng Kinh window or 5s False-Kinh cooldown
  useEffect(() => {
    const needTick =
      (loto.phase === 'kinh_window' && Boolean(loto.kinhWindowEndsAt)) ||
      Boolean(loto.falseKinhCooldownUntil && loto.falseKinhCooldownUntil > Date.now());
    if (!needTick) return;
    setNowMs(Date.now());
    const t = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [loto.phase, loto.kinhWindowEndsAt, loto.falseKinhCooldownUntil]);

  // Auto-finalize Đồng Kinh once the 5s window expires (serverless-safe!)
  useEffect(() => {
    if (loto.phase !== 'kinh_window' || !loto.kinhWindowEndsAt) {
      finalizedWindowRef.current = null;
      return;
    }
    if (nowMs >= loto.kinhWindowEndsAt && finalizedWindowRef.current !== loto.kinhWindowEndsAt) {
      finalizedWindowRef.current = loto.kinhWindowEndsAt;
      emitRoomAction('loto_finalize_kinh', { code: room.code });
    }
  }, [loto.phase, loto.kinhWindowEndsAt, nowMs, room.code]);

  // Announce drawn number via VieNeu multi-voice & multi-variant chants
  useEffect(() => {
    if (loto.currentNumber !== null && loto.currentNumber !== prevNumberRef.current) {
      playLotoBall();
      if (loto.currentChant) {
        speakLotoNumber(loto.currentNumber, loto.currentChant, loto.roundNumber);
      }
    }
    prevNumberRef.current = loto.currentNumber;
  }, [loto.currentNumber, loto.currentChant, loto.roundNumber]);

  useEffect(() => {
    if (loto.phase === 'buying') {
      announcedWaitingRef.current.clear();
    }
  }, [loto.phase, loto.roundNumber]);

  useEffect(() => {
    if (prevPhaseRef.current === 'buying' && loto.phase === 'playing') {
      speakGameCueGroup('start-loto', loto.roundNumber);
    }
    if (prevPhaseRef.current !== 'won' && loto.phase === 'won') {
      playWinFanfare();
      const w = loto.winners[0];
      if (w) {
        speakAnnouncement(
          room.code,
          'loto_kinh',
          { name: w.playerName, payout: w.payout, v: loto.roundNumber },
          'kinh'
        );
      }
    }
    prevPhaseRef.current = loto.phase;
  }, [loto.phase, loto.roundNumber, loto.winners, room.code]);

  useEffect(() => {
    if (
      loto.lastFalseKinh &&
      loto.lastFalseKinh.at !== prevFalseKinhRef.current &&
      Date.now() - loto.lastFalseKinh.at < 8000
    ) {
      prevFalseKinhRef.current = loto.lastFalseKinh.at;
      speakAnnouncement(room.code, 'loto_false_kinh', {
        name: loto.lastFalseKinh.playerName,
        v: loto.drawnNumbers.length,
      });
    }
  }, [loto.lastFalseKinh, loto.drawnNumbers.length, room.code]);

  // Announce when Host approves tickets!
  useEffect(() => {
    if (
      loto.lastApproved &&
      loto.lastApproved.at !== prevApprovedRef.current &&
      Date.now() - loto.lastApproved.at < 8000
    ) {
      prevApprovedRef.current = loto.lastApproved.at;
      speakAnnouncement(
        room.code,
        'loto_ticket_approved',
        {
          name: loto.lastApproved.playerName,
          count: loto.lastApproved.count,
          v: loto.roundNumber + loto.approvedTicketCount,
        },
        'loto-approved'
      );
    }
  }, [loto.lastApproved, loto.roundNumber, loto.approvedTicketCount, room.code]);

  // Audio nudge for Host when a player reports bank transfer!
  useEffect(() => {
    if (
      isHost &&
      loto.lastPaidClaim &&
      loto.lastPaidClaim.at !== prevPaidClaimRef.current &&
      Date.now() - loto.lastPaidClaim.at < 8000
    ) {
      prevPaidClaimRef.current = loto.lastPaidClaim.at;
      speakAnnouncement(room.code, 'loto_paid_claimed', {
        name: loto.lastPaidClaim.playerName,
        v: loto.roundNumber + loto.pendingTicketCount,
      });
    }
  }, [isHost, loto.lastPaidClaim, loto.roundNumber, loto.pendingTicketCount, room.code]);

  useEffect(() => {
    if (loto.phase !== 'playing' || loto.waitingPlayers.length === 0) return;
    const fresh = loto.waitingPlayers.find(
      (w) => w.remaining === 1 && !announcedWaitingRef.current.has(w.playerId)
    );
    if (!fresh) return;
    announcedWaitingRef.current.add(fresh.playerId);
    const drawnSnapshot = loto.drawnNumbers.length;
    const timer = setTimeout(() => {
      if (loto.phase === 'playing' && loto.drawnNumbers.length === drawnSnapshot) {
        speakAnnouncement(room.code, 'loto_waiting', {
          name: fresh.playerName,
          v: loto.roundNumber + drawnSnapshot,
        });
      }
    }, 3600);
    return () => clearTimeout(timer);
  }, [loto.phase, loto.roundNumber, loto.waitingPlayers, loto.drawnNumbers.length, room.code]);

  // Loop festive Lô Tô carnival BGM while drawing numbers (auto-ducks whenever MC speaks!)
  useEffect(() => {
    syncLotoBgmPlayback(loto.phase === 'playing');
    return () => {
      syncLotoBgmPlayback(false);
    };
  }, [loto.phase]);

  // Serverless-safe Auto-Call driven strictly by Host browser
  useEffect(() => {
    if (!isHost || loto.phase !== 'playing' || !loto.autoCallSec) return;
    const ms = Math.max(3000, loto.autoCallSec * 1000);
    const timer = setInterval(() => {
      emitRoomAction('loto_draw', { code: room.code });
    }, ms);
    return () => clearInterval(timer);
  }, [isHost, loto.phase, loto.autoCallSec, room.code]);

  const runAction = async (event: string, extra: Record<string, unknown> = {}) => {
    const res = await emitRoomAction(event, { code: room.code, ...extra });
    if (!res.ok && res.error) {
      if (event === 'loto_claim_kinh') playErrorThud();
      onNotify(res.error, true);
    }
    return res.ok;
  };

  const handleHostQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingQr(true);
    try {
      const compressed = await compressQrImageFile(file);
      const ok = await runAction('set_host_qr', {
        imageDataUrl: compressed,
        note: qrNoteInput.trim() || undefined,
      });
      if (ok) {
        onNotify('Đã tải ảnh QR nhận tiền lên phòng! Mọi người có thể quét ngay.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không xử lý được ảnh QR.', true);
    } finally {
      setUploadingQr(false);
    }
  };

  const handleSaveQrNote = async () => {
    const ok = await runAction('set_host_qr', { note: qrNoteInput.trim() || null });
    if (ok) onNotify('Đã cập nhật ghi chú chuyển khoản.');
  };

  const handleDeleteHostQr = async () => {
    const ok = await runAction('set_host_qr', { imageDataUrl: null, note: null });
    if (ok) {
      setQrNoteInput('');
      onNotify('Đã gỡ ảnh QR nhận tiền khỏi phòng.');
    }
  };

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    setVoiceEnabled(next);
  };

  const toggleBgm = () => {
    const next = !bgmOn;
    setBgmOn(next);
    setLotoBgmEnabled(next);
  };

  // Build buyer summary list for Host's Ticket Approval Desk
  const buyerRows = Object.entries(loto.tickets)
    .filter(([, list]) => list.length > 0)
    .map(([pid, list]) => {
      const p = room.players.find((pl) => pl.id === pid);
      const approved = list.filter((t) => getTicketStatus(t) === 'approved').length;
      const claimed = list.filter((t) => getTicketStatus(t) === 'paid_claimed').length;
      const pending = list.filter((t) => getTicketStatus(t) === 'pending').length;
      const unapproved = claimed + pending;
      const sortPriority = claimed > 0 ? 0 : pending > 0 ? 1 : 2;
      return {
        playerId: pid,
        name: p?.name ?? 'Người chơi',
        isHostBuyer: pid === room.hostId,
        total: list.length,
        approved,
        claimed,
        pending,
        unapproved,
        sortPriority,
      };
    })
    .sort((a, b) => a.sortPriority - b.sortPriority);

  const hasHostUploadedQr = Boolean(room.hostQrImage);
  const hasHostBankInfo = Boolean(hostPlayer?.bankInfo?.accountNumber);
  const effectiveGuestQrMode: 'uploaded' | 'vietqr' =
    guestQrMode === 'vietqr' && hasHostBankInfo
      ? 'vietqr'
      : hasHostUploadedQr
        ? 'uploaded'
        : 'vietqr';

  const myUnapprovedDuePts = myUnapprovedTickets.length * loto.ticketPrice;
  const myUnapprovedDueVnd = myUnapprovedDuePts * room.pointValueVnd;

  const nextTicketWillComplement = myTickets.length % 2 === 1;
  const visibleTickets =
    stackAllSheets || myTickets.length <= 1
      ? myTickets.map((t, idx) => ({ ticket: t, idx }))
      : myTickets[activeSheetIdx]
        ? [{ ticket: myTickets[activeSheetIdx], idx: activeSheetIdx }]
        : [];

  return (
    <div className="game-split pb-20 sm:pb-8">
      {/* LEFT / TOP: Caller Ball, Chant, Payment/Approval Desk & Controls */}
      <div className="space-y-3 ls-sticky">
        <div className="paper-card p-3.5 sm:p-4">
          <div className="space-y-1.5 mb-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#23140D] leading-tight whitespace-nowrap">
                  Lô Tô 9 Hàng · Ván {loto.roundNumber}
                </h2>
                {!isHost && hostPlayer && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F5E2B3] text-[#7A4B08] text-[10px] font-bold whitespace-nowrap">
                    <Crown className="w-2.5 h-2.5" />
                    {hostPlayer.name} quay số
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleBgm}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 border transition-colors ${
                    bgmOn
                      ? 'bg-[#FFF3CC] border-[#C68616] text-[#8C1712]'
                      : 'btn-paper text-[#614938]'
                  }`}
                  title={bgmOn ? 'Tắt nhạc nền Lô Tô' : 'Bật nhạc nền Lô Tô'}
                  aria-label="Nhạc nền Lô Tô"
                >
                  <Music className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{bgmOn ? 'Nhạc' : 'Tắt nhạc'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleVoice}
                  className="btn-paper inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold shrink-0"
                  title="Bật/tắt giọng đọc rao Lô Tô"
                >
                  {voiceOn ? (
                    <Volume2 className="w-3.5 h-3.5 text-[#B8221A]" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-[#614938]" />
                  )}
                </button>
              </div>
            </div>

            <p className="text-[11px] sm:text-xs text-[#614938] num">
              <strong>{loto.ticketPrice}đ</strong>/tờ ·{' '}
              {loto.approvedTicketCount} tờ duyệt
              {loto.pendingTicketCount > 0 ? ` (+${loto.pendingTicketCount} chờ)` : ''} · Hũ:{' '}
              <strong className="text-[#B8221A]">
                {loto.pot}đ ({formatVnd(loto.pot * room.pointValueVnd)})
              </strong>
              {' · '}
              <span className="font-semibold text-[#1D3A5C]">
                {loto.settlementMode === 'cash_qr' ? 'Tiền tươi/QR' : 'Ghi Sổ Điểm'}
              </span>
            </p>
            {!isHost && !voiceOn && !bgmOn && (
              <p className="text-[10px] text-[#614938]/85">
                Loa máy khách tự tắt để tránh vang phòng — bấm biểu tượng Loa/Nhạc góc trên nếu chơi từ xa.
              </p>
            )}
          </div>

          {/* Phase 1: BUYING */}
          {loto.phase === 'buying' && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F5E9CE] border border-[#D7C39C]">
                <img
                  src="/art/loto-cage.jpg"
                  alt="Lồng quay Lô Tô Đông Hồ"
                  className="w-14 h-14 sm:w-18 sm:h-18 rounded-xl object-contain art-blend shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-xs sm:text-sm font-bold text-[#23140D]">
                    Vé đầy đủ 9 hàng · 45 số / tờ!
                  </div>
                  <p className="text-[11px] text-[#614938] leading-snug">
                    Mua <strong>2 tờ ghép cặp</strong> phủ trọn bộ <strong>90 số (1–90) không trùng</strong>.
                    {loto.requireApproval && !isHost
                      ? ' Mua xong đóng tiền / quét QR để Chủ phòng duyệt vé rồi quay!'
                      : ' Đủ 5 số cùng 1 hàng ngang là KINH!'}
                  </p>

                  {isHost && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[11px] font-semibold text-[#614938]">
                          Giá vé:
                        </span>
                        {PRICE_PRESETS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => runAction('loto_set_price', { price: p })}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold num ${
                              loto.ticketPrice === p
                                ? 'bg-[#B8221A] text-[#FFFBF0]'
                                : 'bg-[#FFFBF0] text-[#23140D] border border-[#D7C39C]'
                            }`}
                          >
                            {p}đ
                          </button>
                        ))}
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#23140D] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={loto.requireApproval}
                          onChange={(e) =>
                            runAction('loto_set_require_approval', {
                              requireApproval: e.target.checked,
                            })
                          }
                          className="accent-[#B8221A] w-3.5 h-3.5"
                        />
                        Chủ phòng duyệt đóng tiền trước khi quay
                      </label>
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="text-[11px] font-semibold text-[#614938]">
                          Tính tiền:
                        </span>
                        {[
                          { id: 'cash_qr' as const, label: 'Tiền tươi / QR từng ván' },
                          { id: 'ledger' as const, label: 'Ghi Sổ Điểm chung' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => runAction('loto_set_settlement_mode', { mode: m.id })}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                              loto.settlementMode === m.id
                                ? 'bg-[#1D3A5C] text-[#FFFBF0]'
                                : 'bg-[#FFFBF0] text-[#614938] border border-[#D7C39C]'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* HOST: Payment QR Upload & Management Card */}
              {isHost && (
                <div className="rounded-xl bg-[#FFFDF7] border border-[#D7C39C] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <QrCode className="w-4 h-4 text-[#B8221A] shrink-0" />
                      <span className="text-xs font-bold text-[#23140D] truncate">
                        Mã QR Nhận Tiền (Chủ Phòng)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasHostUploadedQr && (
                        <span className="px-2 py-0.5 rounded-full bg-[#E1F3E8] text-[#1B6B45] text-[10px] font-bold">
                          Đã có ảnh QR
                        </span>
                      )}
                      {!hasHostUploadedQr && hasHostBankInfo && (
                        <span className="px-2 py-0.5 rounded-full bg-[#E6EFF9] text-[#1D3A5C] text-[10px] font-bold">
                          VietQR STK
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowHostQrPanel((v) => !v)}
                        className="btn-paper px-2 py-1 rounded-lg text-[11px] font-bold"
                      >
                        {showHostQrPanel
                          ? 'Thu gọn'
                          : hasHostUploadedQr || hasHostBankInfo
                            ? 'Quản lý QR'
                            : 'Tải ảnh QR lên'}
                      </button>
                    </div>
                  </div>

                  {(showHostQrPanel || (!hasHostUploadedQr && !hasHostBankInfo)) && (
                    <div className="space-y-2.5 pt-1 border-t border-[#EFE3C8]">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleHostQrFileChange}
                        className="hidden"
                      />

                      {room.hostQrImage ? (
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setZoomQrSrc({
                                src: room.hostQrImage!,
                                title: `Mã QR của Chủ phòng ${hostPlayer?.name || ''}`,
                                subtitle: room.hostQrNote || undefined,
                              })
                            }
                            className="relative group w-24 h-24 rounded-xl bg-white border border-[#D7C39C] p-1 shrink-0 overflow-hidden"
                            title="Phóng to mã QR"
                          >
                            <img
                              src={room.hostQrImage}
                              alt="Mã QR nhận tiền của Chủ phòng"
                              className="w-full h-full object-contain"
                            />
                            <span className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-[#23140D]/75 text-white flex items-center justify-center">
                              <ZoomIn className="w-3 h-3" />
                            </span>
                          </button>
                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                maxLength={90}
                                value={qrNoteInput}
                                onChange={(e) => setQrNoteInput(e.target.value)}
                                placeholder="VD: MB Bank · Minh (ghi tên)"
                                className="flex-1 min-w-0 rounded-lg bg-[#FAF3E3] border border-[#D7C39C] px-2.5 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                onClick={handleSaveQrNote}
                                className="btn-paper px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0"
                              >
                                Lưu
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={uploadingQr}
                                onClick={() => fileInputRef.current?.click()}
                                className="btn-paper inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold"
                              >
                                <Upload className="w-3 h-3" />
                                {uploadingQr ? 'Đang nén...' : 'Đổi ảnh QR'}
                              </button>
                              <button
                                type="button"
                                onClick={handleDeleteHostQr}
                                className="btn-paper inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#B8221A]"
                              >
                                <Trash2 className="w-3 h-3" />
                                Gỡ ảnh
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={uploadingQr}
                            onClick={() => fileInputRef.current?.click()}
                            className="btn-indigo inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {uploadingQr ? 'Đang xử lý ảnh...' : 'Tải ảnh QR Ngân hàng / MoMo'}
                          </button>
                          {onOpenProfile && (
                            <button
                              type="button"
                              onClick={onOpenProfile}
                              className="btn-paper inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-bold"
                            >
                              {hasHostBankInfo ? 'Sửa STK VietQR' : 'Hoặc nhập STK VietQR'}
                            </button>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] text-[#614938] leading-snug">
                        Ảnh QR sẽ tự nén gọn siêu nét để người mua vé mở quét hoặc lưu về app ngân hàng chuyển tiền ngay.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* GUEST: Payment Box when they have unapproved tickets */}
              {!isHost && loto.requireApproval && myUnapprovedTickets.length > 0 && (
                <div className="rounded-xl bg-[#FFF6DC] border-2 border-[#C68616] p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs sm:text-sm font-extrabold text-[#7A4B08] flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-[#B8221A] shrink-0" />
                        Đóng Tiền Vé Cho Chủ Phòng ({hostPlayer?.name || 'Chủ Phòng'})
                      </div>
                      <p className="text-xs text-[#23140D] mt-0.5 num">
                        <strong>{myUnapprovedTickets.length} tờ</strong> chưa duyệt · Cần đóng:{' '}
                        <strong className="text-[#B8221A]">
                          {myUnapprovedDuePts}đ ({formatVnd(myUnapprovedDueVnd)})
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* QR Viewer if Host provided uploaded QR or BankInfo */}
                  {(hasHostUploadedQr || hasHostBankInfo) ? (
                    <div className="rounded-xl bg-white border border-[#D7C39C] p-3 flex flex-col items-center gap-2">
                      {hasHostUploadedQr && hasHostBankInfo && (
                        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#FAF3E3] border border-[#D7C39C]">
                          <button
                            type="button"
                            onClick={() => setGuestQrMode('uploaded')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                              effectiveGuestQrMode === 'uploaded'
                                ? 'bg-[#B8221A] text-[#FFFBF0]'
                                : 'text-[#614938]'
                            }`}
                          >
                            Ảnh QR Chủ Phòng
                          </button>
                          <button
                            type="button"
                            onClick={() => setGuestQrMode('vietqr')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                              effectiveGuestQrMode === 'vietqr'
                                ? 'bg-[#1D3A5C] text-[#FFFBF0]'
                                : 'text-[#614938]'
                            }`}
                          >
                            VietQR Điền Sẵn Tiền
                          </button>
                        </div>
                      )}

                      {effectiveGuestQrMode === 'uploaded' && room.hostQrImage ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setZoomQrSrc({
                                src: room.hostQrImage!,
                                title: `Chuyển ${formatVnd(myUnapprovedDueVnd)} cho ${hostPlayer?.name || 'Chủ phòng'}`,
                                subtitle: room.hostQrNote || `Mua ${myUnapprovedTickets.length} tờ Lô Tô`,
                              })
                            }
                            className="relative group"
                          >
                            <img
                              src={room.hostQrImage}
                              alt="Mã QR nhận tiền Chủ phòng"
                              className="w-44 max-h-52 object-contain rounded-lg border border-[#E5D7BC]"
                            />
                            <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#1D3A5C]">
                              <ZoomIn className="w-3.5 h-3.5" /> Chạm để phóng to
                            </span>
                          </button>
                          {room.hostQrNote && (
                            <p className="text-[11px] font-semibold text-[#614938] text-center">
                              {room.hostQrNote}
                            </p>
                          )}
                          <a
                            href={room.hostQrImage}
                            download={`QR-HoiXuan-${room.code}.jpg`}
                            className="btn-paper inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold no-underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Lưu ảnh QR để mở bằng App Ngân Hàng
                          </a>
                        </>
                      ) : hostPlayer?.bankInfo ? (
                        <>
                          {(() => {
                            const vietQrUrl = buildVietQrUrl(
                              hostPlayer.bankInfo,
                              myUnapprovedDueVnd,
                              `Hoi Xuan Loto ${room.code} ${mePlayer?.name || ''}`
                            );
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomQrSrc({
                                      src: vietQrUrl,
                                      title: `VietQR · ${formatVnd(myUnapprovedDueVnd)}`,
                                      subtitle: `${hostPlayer.bankInfo!.bankCode} · ${hostPlayer.bankInfo!.accountNumber}`,
                                    })
                                  }
                                  className="flex flex-col items-center"
                                >
                                  <img
                                    src={vietQrUrl}
                                    alt="Mã VietQR tự động điền sẵn số tiền"
                                    className="w-44 h-auto rounded-lg border border-[#E5D7BC]"
                                  />
                                  <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#1D3A5C]">
                                    <ZoomIn className="w-3.5 h-3.5" /> Chạm để phóng to
                                  </span>
                                </button>
                                <div className="text-[11px] text-center text-[#614938] num">
                                  {hostPlayer.bankInfo.bankCode} ·{' '}
                                  <strong>{hostPlayer.bankInfo.accountNumber}</strong> ·{' '}
                                  <strong className="text-[#B8221A]">
                                    {formatVnd(myUnapprovedDueVnd)}
                                  </strong>
                                </div>
                              </>
                            );
                          })()}
                        </>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#614938] bg-[#FFFBF0] rounded-lg px-2.5 py-2 border border-[#E5D7BC]">
                      Đưa tiền mặt <strong>{formatVnd(myUnapprovedDueVnd)}</strong> trực tiếp cho Chủ phòng{' '}
                      <strong>{hostPlayer?.name || 'Chủ Phòng'}</strong> (hoặc nhắc Chủ phòng tải ảnh QR ngân hàng lên phòng).
                    </p>
                  )}

                  {myPendingTickets.length > 0 ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await runAction('loto_claim_paid');
                        if (ok) onNotify('Đã báo Chủ phòng — chờ duyệt vé nhé!');
                      }}
                      className="btn-vermilion w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Tôi Đã Chuyển Khoản / Đóng Tiền
                    </button>
                  ) : (
                    <div className="w-full py-2 px-3 rounded-xl bg-[#E1F3E8] border border-[#1B6B45]/40 text-xs font-bold text-[#1B6B45] text-center">
                      Đã báo thanh toán — đang chờ Chủ phòng bấm duyệt ✓
                    </div>
                  )}
                </div>
              )}

              {/* GUEST: All Tickets Approved Confirmation */}
              {!isHost &&
                loto.requireApproval &&
                myTickets.length > 0 &&
                myUnapprovedTickets.length === 0 && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#E1F3E8] border border-[#1B6B45]/40 text-xs font-bold text-[#1B6B45]">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      Chủ phòng đã duyệt {myApprovedTickets.length} tờ vé của bạn — Sẵn sàng dò số!
                    </span>
                  </div>
                )}

              {/* HOST: Ticket Collection & Approval Desk */}
              {isHost && loto.requireApproval && buyerRows.length > 0 && (
                <div className="rounded-xl bg-[#FAF3E3] border border-[#D7C39C] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#23140D] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#1B6B45]" />
                      Quầy Thu Tiền & Duyệt Vé
                    </div>
                    {loto.pendingTicketCount > 0 && (
                      <button
                        type="button"
                        onClick={() => runAction('loto_approve_tickets', { all: true })}
                        className="px-2.5 py-1 rounded-lg bg-[#1B6B45] text-[#FFFBF0] text-[11px] font-bold hover:bg-[#155637]"
                      >
                        Duyệt tất cả ({loto.pendingTicketCount})
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                    {buyerRows.map((row) => {
                      const dueVnd =
                        (row.unapproved > 0 ? row.unapproved : row.total) *
                        loto.ticketPrice *
                        room.pointValueVnd;
                      return (
                        <div
                          key={row.playerId}
                          className={`flex items-center justify-between gap-2 p-2 rounded-xl border ${
                            row.claimed > 0
                              ? 'bg-[#FFF4D6] border-[#C68616]'
                              : row.pending > 0
                                ? 'bg-[#FFFBF0] border-[#D7C39C]'
                                : 'bg-[#F3FAF6] border-[#1B6B45]/30'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#23140D] truncate flex items-center gap-1.5">
                              <span>{row.name}</span>
                              <span className="text-[10px] font-semibold text-[#614938] num">
                                {row.total} tờ · {formatVnd(dueVnd)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1">
                              {row.claimed > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#C68616] text-[#FFFBF0] text-[10px] font-bold">
                                  Đã báo chuyển ({row.claimed} tờ)!
                                </span>
                              )}
                              {row.pending > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#EFE3C8] text-[#614938] text-[10px] font-bold">
                                  Chờ đóng ({row.pending} tờ)
                                </span>
                              )}
                              {row.unapproved === 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#E1F3E8] text-[#1B6B45] text-[10px] font-bold">
                                  Đã duyệt ✓
                                </span>
                              )}
                            </div>
                          </div>

                          {row.unapproved > 0 && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  runAction('loto_approve_tickets', {
                                    targetPlayerId: row.playerId,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1B6B45] text-[#FFFBF0] text-[11px] font-bold"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Duyệt
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  runAction('loto_reject_tickets', {
                                    targetPlayerId: row.playerId,
                                  })
                                }
                                className="p-1.5 rounded-lg bg-[#FCE8E6] text-[#B8221A]"
                                title="Huỷ vé chưa đóng tiền"
                                aria-label="Huỷ vé"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Primary Buy + Host Start Buttons */}
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={myTickets.length >= 4}
                  onClick={async () => {
                    const ok = await runAction('loto_buy_ticket');
                    if (ok) setActiveSheetIdx(myTickets.length);
                  }}
                  className="btn-paper flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border-[#B8221A]/45 text-[#B8221A]"
                >
                  <Plus className="w-4 h-4" />
                  {nextTicketWillComplement
                    ? `Mua Tờ ${myTickets.length + 1} (Bù Đủ 90 Số!)`
                    : `Mua Tờ Vé Đầy Đủ (${myTickets.length}/4)`}
                </button>
                {isHost && (
                  <button
                    type="button"
                    disabled={totalTicketsSold === 0}
                    onClick={() => {
                      if (loto.pendingTicketCount > 0) {
                        setShowStartWarning(true);
                      } else {
                        runAction('loto_start');
                      }
                    }}
                    className="btn-vermilion flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold"
                  >
                    <Play className="w-4 h-4" />
                    Bắt Đầu Quay Số
                  </button>
                )}
              </div>

              {/* Inline warning if Host tries to start while unapproved tickets remain */}
              {isHost && showStartWarning && loto.pendingTicketCount > 0 && (
                <div className="rounded-xl bg-[#FCE8E6] border border-[#B8221A]/40 p-3 space-y-2">
                  <p className="text-xs font-bold text-[#8C1712]">
                    Còn {loto.pendingTicketCount} tờ vé ({loto.pendingPot}đ) chưa duyệt đóng tiền! Bạn muốn xử lý sao?
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowStartWarning(false);
                        runAction('loto_start', { mode: 'approve_all' });
                      }}
                      className="flex-1 py-2 px-3 rounded-lg bg-[#1B6B45] text-[#FFFBF0] text-xs font-bold"
                    >
                      Duyệt hết & Quay luôn
                    </button>
                    {loto.approvedTicketCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowStartWarning(false);
                          runAction('loto_start', { mode: 'drop_unapproved' });
                        }}
                        className="flex-1 py-2 px-3 rounded-lg bg-[#B8221A] text-[#FFFBF0] text-xs font-bold"
                      >
                        Bỏ vé chưa đóng & Quay
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowStartWarning(false)}
                      className="btn-paper py-2 px-2.5 rounded-lg text-xs font-semibold"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Phase 2 & 2b: PLAYING or 5s ĐỒNG KINH WINDOW */}
          {(loto.phase === 'playing' || loto.phase === 'kinh_window') && (
            <div className="space-y-2.5">
              {/* 5s Đồng Kinh Shared-Pot Countdown Banner */}
              {loto.phase === 'kinh_window' && (
                <div className="p-3 rounded-xl bg-[#FFF3CC] border-2 border-[#C68616] space-y-2 animate-ball-pop">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm sm:text-base font-extrabold text-[#B8221A]">
                      ĐỒNG KINH! {loto.winners.map((w) => w.playerName).join(', ')} vừa hô KINH!
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#B8221A] text-[#FFFBF0] text-xs font-extrabold num shrink-0">
                      {kinhWindowSec}s
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-[#7A4B08]">
                    Có người khác cũng vừa đủ 5 số cùng hàng! Bấm <strong>HÔ KINH</strong> ngay trong {kinhWindowSec} giây để chia đều hũ!
                  </p>
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => runAction('loto_finalize_kinh')}
                      className="btn-indigo w-full py-1.5 rounded-lg text-xs font-bold"
                    >
                      Chốt Giải Ngay
                    </button>
                  )}
                </div>
              )}

              {/* Current Drawn Ball + Traditional Chant */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F5E9CE] border border-[#D7C39C]">
                <div
                  key={loto.currentNumber ?? 'empty'}
                  className="animate-ball-pop w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#B8221A] text-[#FFFBF0] border-4 border-[#E4AE3B] shadow-[0_6px_16px_rgba(140,23,18,0.26)] flex items-center justify-center shrink-0"
                >
                  <span className="font-display text-3xl sm:text-4xl font-extrabold num leading-none">
                    {loto.currentNumber ?? '—'}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#614938] num mb-0.5">
                    <span>Đã quay {loto.drawnNumbers.length}/90</span>
                    {loto.drawnNumbers.length > 1 && (
                      <div className="flex items-center gap-1">
                        {loto.drawnNumbers
                          .slice(0, -1)
                          .slice(-4)
                          .reverse()
                          .map((n) => (
                            <span
                              key={n}
                              className="w-5 h-5 rounded-full bg-[#FFFBF0] border border-[#D7C39C] text-[10px] font-bold text-[#23140D] flex items-center justify-center"
                            >
                              {n}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                  <p className="font-display text-sm sm:text-base font-bold text-[#23140D] leading-snug">
                    {loto.currentChant || 'Chờ Chủ phòng bấm quay con số đầu tiên!'}
                  </p>
                </div>
              </div>

              {/* Tension Alert */}
              {loto.waitingPlayers.length > 0 && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF4D6] border border-[#C68616] text-[11px] font-bold text-[#7A4B08]">
                  <BellRing className="w-3.5 h-3.5 shrink-0 text-[#B8221A]" />
                  <span className="truncate">
                    Sắp KINH:{' '}
                    {loto.waitingPlayers
                      .map((w) =>
                        w.remaining === 0 ? `${w.playerName} (ĐỦ 5!)` : `${w.playerName} (-1)`
                      )
                      .join(', ')}
                  </span>
                </div>
              )}

              {loto.lastFalseKinh && Date.now() - loto.lastFalseKinh.at < 8000 && (
                <div className="px-3 py-1.5 rounded-xl bg-[#FCE8E6] border border-[#B8221A]/30 text-[11px] font-semibold text-[#B8221A]">
                  {loto.lastFalseKinh.playerName} vừa hô KINH hụt — dò kỹ lại nha!
                </div>
              )}

              {/* Host-only Caller Controls */}
              {isHost && loto.phase === 'playing' && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => runAction('loto_draw')}
                    className="btn-vermilion flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold"
                  >
                    <Play className="w-4 h-4" />
                    Quay Số Tiếp
                  </button>
                  <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[#EFE3C8] border border-[#D7C39C] shrink-0">
                    <Timer className="w-3 h-3 text-[#614938] ml-1" />
                    {[
                      { sec: null, label: 'Tay' },
                      { sec: 5, label: '5s' },
                      { sec: 8, label: '8s' },
                    ].map((opt) => (
                      <button
                        key={String(opt.sec)}
                        type="button"
                        onClick={() =>
                          runAction('loto_auto_call', { intervalSec: opt.sec })
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold num transition-colors ${
                          loto.autoCallSec === opt.sec
                            ? 'bg-[#1D3A5C] text-[#FFFBF0]'
                            : 'text-[#614938]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Desktop / Landscape KINH button inside left column */}
              {myApprovedTickets.length > 0 && !myAlreadyClaimedKinh && (
                <button
                  type="button"
                  disabled={falseKinhCooldownSec > 0}
                  onClick={() => runAction('loto_claim_kinh')}
                  className={`hidden sm:flex w-full py-3 rounded-xl font-display text-lg font-extrabold tracking-wide shadow-md items-center justify-center gap-2 transition-all disabled:opacity-60 ${
                    myReadyKinh
                      ? 'bg-[#1B6B45] text-[#FFFBF0] border-2 border-[#E4AE3B] ring-4 ring-[#1B6B45]/25'
                      : 'btn-vermilion'
                  }`}
                >
                  <CheckCircle2 className="w-5 h-5" />
                  {falseKinhCooldownSec > 0
                    ? `Kinh hụt — khoá ${falseKinhCooldownSec}s`
                    : loto.phase === 'kinh_window'
                      ? 'BẤM HÔ KINH CHIA HŨ NGAY!'
                      : myReadyKinh
                        ? 'ĐỦ 5 SỐ RỒI — HÔ KINH NGAY!'
                        : 'HÔ KINH!'}
                </button>
              )}
            </div>
          )}

          {/* Phase 3: WON */}
          {loto.phase === 'won' && loto.winners.length > 0 && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-[#FFF6DC] border-2 border-[#C68616] text-center space-y-2">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#B8221A] text-[#FFFBF0] mx-auto shadow-sm">
                  <Trophy className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-extrabold text-[#B8221A]">
                  {loto.winners.length === 1
                    ? `KINH RỒI! ${loto.winners[0].playerName} THẮNG HŨ!`
                    : `ĐỒNG KINH! ${loto.winners.map((w) => w.playerName).join(' & ')} CHIA HŨ!`}
                </h3>

                <div className="space-y-2 pt-0.5">
                  {loto.winners.map((w) => {
                    const winnerPlayer = room.players.find((p) => p.id === w.playerId);
                    const prizeVnd = w.payout * room.pointValueVnd;
                    const canShowWinnerQr =
                      loto.settlementMode === 'cash_qr' &&
                      w.playerId !== room.hostId &&
                      Boolean(winnerPlayer?.bankInfo?.accountNumber);
                    return (
                      <div
                        key={w.playerId}
                        className="rounded-xl bg-[#FFFDF7] border border-[#E5D7BC] p-2.5 space-y-1.5"
                      >
                        <p className="text-xs sm:text-sm font-bold text-[#23140D] num">
                          {loto.winners.length > 1 ? `${w.playerName}: ` : ''}
                          Nhận <strong className="text-[#1B6B45]">{w.payout}đ</strong> (
                          {formatVnd(prizeVnd)}) · Khung {Math.floor(w.rowIndex / 3) + 1}, Hàng{' '}
                          {(w.rowIndex % 3) + 1}
                        </p>
                        <div className="flex items-center justify-center gap-1.5">
                          {w.rowNumbers.map((n) => (
                            <span
                              key={n}
                              className="w-7 h-7 rounded-full bg-[#1B6B45] text-[#FFFBF0] font-bold text-xs flex items-center justify-center num shadow-xs"
                            >
                              {n}
                            </span>
                          ))}
                        </div>
                        {canShowWinnerQr && winnerPlayer?.bankInfo && (
                          <button
                            type="button"
                            onClick={() =>
                              setZoomQrSrc({
                                src: buildVietQrUrl(
                                  winnerPlayer.bankInfo!,
                                  prizeVnd,
                                  `Tra thuong Loto Hoi Xuan ${room.code} ${w.playerName}`
                                ),
                                title: `Trả thưởng ${formatVnd(prizeVnd)} cho ${w.playerName}`,
                                subtitle: `${winnerPlayer.bankInfo!.bankCode} · ${winnerPlayer.bankInfo!.accountNumber}`,
                              })
                            }
                            className="btn-indigo inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold mt-1"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            VietQR Trả Thưởng ({formatVnd(prizeVnd)})
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="text-[11px] font-semibold text-[#614938] pt-0.5">
                  {loto.settlementMode === 'cash_qr'
                    ? 'Ván tiền tươi/QR — Chủ phòng trả thưởng trực tiếp, không cộng trùng vào Sổ Điểm chung.'
                    : 'Đã tự động cộng trừ vào Sổ Điểm chung của phòng.'}
                </div>
              </div>

              {isHost && (
                <button
                  type="button"
                  onClick={() => runAction('loto_new_round')}
                  className="btn-indigo w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold"
                >
                  <RefreshCw className="w-4 h-4" />
                  Mở Quầy Bán Vé Ván Mới
                </button>
              )}
            </div>
          )}
        </div>

        {/* Helper tools bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap items-center gap-2.5">
            {loto.phase === 'playing' && (
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#614938] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoHighlight}
                  onChange={(e) => setAutoHighlight(e.target.checked)}
                  className="accent-[#B8221A] w-3.5 h-3.5"
                />
                Gợi ý số đã ra
              </label>
            )}
            {loto.phase === 'playing' && bgmOn && (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#614938] select-none">
                <Music className="w-3 h-3 text-[#C68616]" />
                <input
                  type="range"
                  min={0.08}
                  max={0.7}
                  step={0.02}
                  value={bgmVol}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setBgmVol(v);
                    setLotoBgmVolume(v);
                  }}
                  aria-label="Âm lượng nhạc nền Lô Tô"
                  className="w-16 sm:w-20 accent-[#B8221A] cursor-pointer"
                />
              </label>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {myTickets.length > 1 && (
              <button
                type="button"
                onClick={() => setStackAllSheets((v) => !v)}
                className="btn-paper inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold"
              >
                <Layers className="w-3.5 h-3.5" />
                {stackAllSheets ? 'Xem từng tờ' : 'Xếp tất cả'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowBoard((v) => !v)}
              className="btn-paper inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              {showBoard ? 'Ẩn 90 số' : 'Bảng 90 số'}
            </button>
          </div>
        </div>

        {/* Collapsible 1-90 Master Board */}
        {showBoard && (
          <div className="paper-card p-2.5">
            <div className="grid grid-cols-10 gap-1">
              {Array.from({ length: 90 }, (_, i) => i + 1).map((n) => {
                const isDrawn = drawnSet.has(n);
                const isCurrent = loto.currentNumber === n;
                return (
                  <div
                    key={n}
                    className={`aspect-square rounded flex items-center justify-center text-[11px] font-bold num ${
                      isCurrent
                        ? 'bg-[#B8221A] text-[#FFFBF0] ring-2 ring-[#E4AE3B]'
                        : isDrawn
                          ? 'bg-[#1D3A5C] text-[#FFFBF0]'
                          : 'bg-[#FAF3E3] text-[#614938]/65 border border-[#E5D7BC]'
                    }`}
                  >
                    {n}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT / BOTTOM: Full 9x9 Traditional Vietnamese Lô Tô Sheets */}
      <div className="space-y-2.5">
        {/* Multi-sheet Switcher Tabs */}
        {myTickets.length > 1 && !stackAllSheets && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {myTickets.map((t, idx) => {
              const active = idx === activeSheetIdx;
              const bestHits = getTicketBestRowHits(t, drawnSet);
              const hasLatest = ticketHasNumber(t, loto.currentNumber);
              const status = getTicketStatus(t);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveSheetIdx(idx)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition-all ${
                    active
                      ? 'bg-[#23140D] text-[#FFFBF0] border-[#23140D]'
                      : hasLatest
                        ? 'bg-[#FFF3CC] text-[#B8221A] border-[#C68616]'
                        : 'bg-[#FFFBF0] text-[#23140D] border-[#D7C39C]'
                  }`}
                >
                  <span>
                    Tờ {idx + 1}
                    {t.isTwinComplement ? ' (Bù 90)' : ''}
                  </span>
                  {loto.phase === 'buying' && loto.requireApproval && !isHost && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                        status === 'approved'
                          ? 'bg-[#1B6B45] text-[#FFFBF0]'
                          : status === 'paid_claimed'
                            ? 'bg-[#C68616] text-[#FFFBF0]'
                            : active
                              ? 'bg-white/20 text-[#FFFBF0]'
                              : 'bg-[#EFE3C8] text-[#614938]'
                      }`}
                    >
                      {status === 'approved'
                        ? 'Đã duyệt'
                        : status === 'paid_claimed'
                          ? 'Chờ duyệt'
                          : 'Chưa đóng'}
                    </span>
                  )}
                  {loto.phase === 'playing' && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] num ${
                        bestHits === 5
                          ? 'bg-[#1B6B45] text-[#FFFBF0]'
                          : bestHits === 4
                            ? 'bg-[#C68616] text-[#FFFBF0]'
                            : active
                              ? 'bg-white/20 text-[#FFFBF0]'
                              : 'bg-[#EFE3C8] text-[#614938]'
                      }`}
                    >
                      {bestHits}/5
                    </span>
                  )}
                  {hasLatest && !active && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#B8221A] text-[#FFFBF0] text-[10px] num">
                      Có {loto.currentNumber}!
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {myTickets.length === 0 ? (
          <div className="paper-card p-6 text-center space-y-2.5">
            <p className="text-sm font-semibold text-[#614938]">
              {loto.phase === 'buying'
                ? 'Chưa có tờ vé nào — mua 1 tờ (45 số) hoặc 2 tờ ghép cặp (đủ 90 số)!'
                : 'Bạn đang xem ván này (chưa có vé được duyệt).'}
            </p>
            {loto.phase === 'buying' && (
              <button
                type="button"
                onClick={() => runAction('loto_buy_ticket')}
                className="btn-vermilion inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-bold"
              >
                <Plus className="w-4 h-4" />
                Mua Tờ Vé Đầy Đủ ({loto.ticketPrice}đ)
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {visibleTickets.map(({ ticket, idx }) => (
              <FullLotoSheet
                key={ticket.id}
                ticket={ticket}
                index={idx}
                phase={loto.phase}
                showApprovalBadge={loto.phase === 'buying' && loto.requireApproval && !isHost}
                canRemove={
                  isHost ||
                  !loto.requireApproval ||
                  getTicketStatus(ticket) !== 'approved'
                }
                drawnSet={drawnSet}
                currentNumber={loto.currentNumber}
                autoHighlight={autoHighlight}
                onToggleMark={(num) =>
                  runAction('loto_toggle_mark', { ticketId: ticket.id, num })
                }
                onReroll={() => runAction('loto_reroll_ticket', { ticketId: ticket.id })}
                onRemove={() => runAction('loto_remove_ticket', { ticketId: ticket.id })}
              />
            ))}
          </div>
        )}
      </div>

      {/* Mobile Portrait Sticky Bottom Dock: HÔ KINH + Quick Host Draw */}
      {(loto.phase === 'playing' || loto.phase === 'kinh_window') &&
        (myApprovedTickets.length > 0 || isHost) && (
          <div className="sm:hidden fixed inset-x-0 bottom-0 z-30 bg-[#FFFBF0]/95 backdrop-blur-sm border-t border-[#D7C39C] px-3 pt-2 safe-bottom flex items-center gap-2 shadow-[0_-4px_16px_rgba(35,20,13,0.1)]">
            {isHost && loto.phase === 'playing' && (
              <button
                type="button"
                onClick={() => runAction('loto_draw')}
                className="btn-indigo inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl text-xs font-bold shrink-0"
              >
                <Play className="w-4 h-4" />
                Quay ({loto.currentNumber ?? '—'})
              </button>
            )}
            {myApprovedTickets.length > 0 && !myAlreadyClaimedKinh && (
              <button
                type="button"
                disabled={falseKinhCooldownSec > 0}
                onClick={() => runAction('loto_claim_kinh')}
                className={`flex-1 py-3 rounded-xl font-display text-base font-extrabold tracking-wide flex items-center justify-center gap-1.5 transition-all disabled:opacity-60 ${
                  myReadyKinh
                    ? 'bg-[#1B6B45] text-[#FFFBF0] border-2 border-[#E4AE3B] shadow-md'
                    : 'btn-vermilion'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {falseKinhCooldownSec > 0
                  ? `Khoá ${falseKinhCooldownSec}s`
                  : loto.phase === 'kinh_window'
                    ? `HÔ KINH CHIA HŨ (${kinhWindowSec}s)!`
                    : myReadyKinh
                      ? 'ĐỦ 5 SỐ — HÔ KINH!'
                      : 'HÔ KINH!'}
              </button>
            )}
          </div>
        )}

      {/* Fullscreen QR Zoom Lightbox */}
      {zoomQrSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#23140D]/75 p-4 backdrop-blur-xs"
          onClick={() => setZoomQrSrc(null)}
        >
          <div
            className="paper-card max-w-sm w-full p-5 flex flex-col items-center gap-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between w-full">
              <h3 className="font-display text-base font-bold text-[#23140D] text-left">
                {zoomQrSrc.title}
              </h3>
              <button
                type="button"
                onClick={() => setZoomQrSrc(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE3C8] text-[#23140D]"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-white p-3 rounded-2xl border border-[#D7C39C] w-full flex justify-center">
              <img
                src={zoomQrSrc.src}
                alt="Mã QR phóng to"
                className="max-h-[60vh] w-auto object-contain rounded-lg"
              />
            </div>
            {zoomQrSrc.subtitle && (
              <p className="text-xs font-semibold text-[#614938]">{zoomQrSrc.subtitle}</p>
            )}
            <a
              href={zoomQrSrc.src}
              download={`QR-HoiXuan-${room.code}.jpg`}
              className="btn-indigo w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold no-underline"
            >
              <Download className="w-4 h-4" />
              Lưu ảnh QR về điện thoại
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

interface FullLotoSheetProps {
  ticket: LotoTicket;
  index: number;
  phase: RoomPublicState['loto']['phase'];
  showApprovalBadge: boolean;
  canRemove: boolean;
  drawnSet: Set<number>;
  currentNumber: number | null;
  autoHighlight: boolean;
  onToggleMark: (num: number) => void;
  onReroll: () => void;
  onRemove: () => void;
}

const FullLotoSheet: React.FC<FullLotoSheetProps> = ({
  ticket,
  index,
  phase,
  showApprovalBadge,
  canRemove,
  drawnSet,
  currentNumber,
  autoHighlight,
  onToggleMark,
  onReroll,
  onRemove,
}) => {
  const style = SHEET_STYLES[ticket.sheetColor] ?? SHEET_STYLES.rose;
  const markedSet = new Set(ticket.marked);
  const status = getTicketStatus(ticket);

  // Split 9 rows into 3 classic frames (Khung 1, Khung 2, Khung 3); also gracefully supports legacy 3-row sheets
  const frameCount = Math.max(1, Math.ceil(ticket.grid.length / 3));
  const frames = Array.from({ length: frameCount }, (_, f) =>
    ticket.grid.slice(f * 3, f * 3 + 3)
  );

  return (
    <div
      className={`rounded-2xl overflow-hidden border-2 ${style.border} bg-[#FFFDF7] shadow-[0_4px_14px_rgba(35,20,13,0.1)]`}
    >
      {/* Authentic Dong Ho Ornamental Lô Tô Ticket Header */}
      <div className={`relative overflow-hidden ${style.headerBg} ${style.headerText}`}>
        <img
          src="/art/loto-header-ornament.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-luminosity pointer-events-none"
        />
        <div className="relative z-10 flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="font-display text-sm sm:text-base font-extrabold tracking-tight drop-shadow-xs">
              {style.label} #{index + 1}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/25 whitespace-nowrap">
              {ticket.grid.length === 9
                ? ticket.isTwinComplement
                  ? '45 số · Bù đủ 90'
                  : '45 số · 3 khung'
                : '15 số'}
            </span>
            {showApprovalBadge && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                  status === 'approved'
                    ? 'bg-[#1B6B45] text-[#FFFBF0]'
                    : status === 'paid_claimed'
                      ? 'bg-[#E4AE3B] text-[#23140D]'
                      : 'bg-black/40 text-[#FFFBF0]'
                }`}
              >
                {status === 'approved'
                  ? 'Đã duyệt ✓'
                  : status === 'paid_claimed'
                    ? 'Đã báo chuyển'
                    : 'Chờ đóng tiền'}
              </span>
            )}
          </div>

          {phase === 'buying' && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onReroll}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/25 hover:bg-black/35 text-[11px] font-semibold"
              >
                <Shuffle className="w-3 h-3" />
                Đổi số
              </button>
              {canRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="inline-flex items-center justify-center p-1.5 rounded-lg bg-black/25 hover:bg-black/35"
                  aria-label="Trả vé"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3 Traditional Frames (9 rows x 9 columns = 45 numbers) */}
      <div className="p-1.5 sm:p-2 space-y-2 bg-[#FAF3E3]/60">
        {frames.map((frameRows, fIdx) => (
          <div
            key={fIdx}
            className={`rounded-xl border ${style.frameDivider} bg-[#FFFDF7] p-1 space-y-1`}
          >
            {/* Subtle frame divider header */}
            <div className="flex items-center justify-between px-1.5 pt-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#614938]">
                Khung {fIdx + 1}
              </span>
              <span className="text-[10px] font-semibold text-[#614938] num">
                {(() => {
                  const maxHit = Math.max(
                    ...frameRows.map(
                      (r) =>
                        r.filter((c): c is number => c !== null && drawnSet.has(c))
                          .length
                    )
                  );
                  if (maxHit === 5) return 'ĐỦ 5 SỐ — KINH!';
                  if (maxHit === 4) return 'Chờ 1 số nữa!';
                  return phase === 'playing' ? `Tối đa ${maxHit}/5` : '15 số';
                })()}
              </span>
            </div>

            {frameRows.map((row, dr) => {
              const rowNums = row.filter((v): v is number => v !== null);
              const hitCount = rowNums.filter((n) => drawnSet.has(n)).length;
              const rowComplete = hitCount === 5;
              const rowWaiting = hitCount === 4 && phase === 'playing';

              return (
                <div
                  key={dr}
                  className={`grid grid-cols-9 gap-[3px] sm:gap-1 rounded-lg p-[2px] transition-colors ${
                    rowComplete
                      ? 'bg-[#DDF5E6] ring-2 ring-[#1B6B45]'
                      : rowWaiting
                        ? 'bg-[#FFF3CC]/85 ring-1 ring-[#C68616]'
                        : ''
                  }`}
                >
                  {row.map((cell, cIdx) => {
                    if (cell === null) {
                      return (
                        <div
                          key={cIdx}
                          className={`aspect-square rounded-[5px] sm:rounded-md ${style.blankBg} opacity-80`}
                        />
                      );
                    }

                    const isDrawn = drawnSet.has(cell);
                    const isMarked = markedSet.has(cell);
                    const isLatest = currentNumber === cell;
                    const highlightCalled = autoHighlight && isDrawn;

                    return (
                      <button
                        key={cIdx}
                        type="button"
                        disabled={phase === 'buying'}
                        onClick={() => onToggleMark(cell)}
                        className={`relative aspect-square rounded-[5px] sm:rounded-md flex items-center justify-center text-[13px] sm:text-base font-extrabold num border select-none transition-all ${
                          isLatest && !isMarked
                            ? 'bg-[#FFF3CC] text-[#B8221A] border-[#C68616] ring-2 ring-[#C68616] z-10 scale-[1.04]'
                            : highlightCalled && !isMarked
                              ? 'bg-[#E1F3E8] text-[#1B6B45] border-[#1B6B45]'
                              : 'bg-[#FFFDF7] text-[#23140D] border-[#D7C39C]'
                        }`}
                      >
                        <span className={isMarked ? 'opacity-20' : ''}>{cell}</span>
                        {/* Authentic circular red ink stamp when tapped! */}
                        {isMarked && (
                          <span
                            className={`loto-stamp absolute inset-[2px] rounded-full ${style.stampBg} text-[#FFFBF0] flex items-center justify-center text-[12px] sm:text-sm font-extrabold shadow-xs`}
                          >
                            {cell}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
