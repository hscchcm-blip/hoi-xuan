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
} from 'lucide-react';
import type { LotoSheetColor, LotoTicket, RoomPublicState } from '@shared/types';
import { verifyLotoKinh } from '@shared/games';
import { formatVnd } from '@shared/ledger';
import { emitRoomAction } from '../lib/api';
import {
  VOICE_OPTIONS,
  getVoiceEngineStatus,
  isVoiceEnabled,
  playErrorThud,
  playLotoBall,
  playWinFanfare,
  setSelectedVoiceId,
  setVoiceEnabled,
  speakAnnouncement,
  speakGameCue,
  speakLotoNumber,
} from '../lib/sound';

interface LotoGameProps {
  room: RoomPublicState;
  myPlayerId: string;
  onNotify: (msg: string, isError?: boolean) => void;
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
}) => {
  const [autoHighlight, setAutoHighlight] = useState(true);
  const [showBoard, setShowBoard] = useState(false);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [stackAllSheets, setStackAllSheets] = useState(false);
  const [voiceOn, setVoiceOn] = useState(isVoiceEnabled());
  const [voiceStatus, setVoiceStatus] = useState<{
    mode: 'static' | 'vieneu-live' | 'browser';
    voice: string;
    canChooseVoice: boolean;
  }>({ mode: 'browser', voice: 'tram-anh', canChooseVoice: false });

  useEffect(() => {
    getVoiceEngineStatus().then(setVoiceStatus);
  }, []);

  const prevNumberRef = useRef<number | null>(room.loto.currentNumber);
  const prevPhaseRef = useRef(room.loto.phase);
  const prevFalseKinhRef = useRef<number>(room.loto.lastFalseKinh?.at ?? 0);
  const announcedWaitingRef = useRef<Set<string>>(new Set());

  const loto = room.loto;
  const isHost = room.hostId === myPlayerId;
  const canControl = isHost || room.dealerId === myPlayerId;
  const myTickets = loto.tickets[myPlayerId] ?? [];
  const drawnSet = new Set(loto.drawnNumbers);

  // Clamp active sheet tab index if tickets removed or new round starts
  useEffect(() => {
    if (activeSheetIdx >= myTickets.length && myTickets.length > 0) {
      setActiveSheetIdx(myTickets.length - 1);
    }
  }, [myTickets.length, activeSheetIdx]);

  const totalTicketsSold = Object.values(loto.tickets).reduce(
    (sum, list) => sum + list.length,
    0
  );

  const myReadyKinh = myTickets.some(
    (t) => verifyLotoKinh(t, loto.drawnNumbers) !== null
  );

  // Announce drawn number via VieNeu
  useEffect(() => {
    if (loto.currentNumber !== null && loto.currentNumber !== prevNumberRef.current) {
      playLotoBall();
      if (loto.currentChant) {
        speakLotoNumber(loto.currentNumber, loto.currentChant);
      }
    }
    prevNumberRef.current = loto.currentNumber;
  }, [loto.currentNumber, loto.currentChant]);

  useEffect(() => {
    if (loto.phase === 'buying') {
      announcedWaitingRef.current.clear();
    }
  }, [loto.phase, loto.roundNumber]);

  useEffect(() => {
    if (prevPhaseRef.current === 'buying' && loto.phase === 'playing') {
      speakGameCue('start-loto');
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

  // Serverless-safe Auto-Call driven by Host browser
  useEffect(() => {
    if (!canControl || loto.phase !== 'playing' || !loto.autoCallSec) return;
    const ms = Math.max(3000, loto.autoCallSec * 1000);
    const timer = setInterval(() => {
      emitRoomAction('loto_draw', { code: room.code });
    }, ms);
    return () => clearInterval(timer);
  }, [canControl, loto.phase, loto.autoCallSec, room.code]);

  const runAction = async (event: string, extra: Record<string, unknown> = {}) => {
    const res = await emitRoomAction(event, { code: room.code, ...extra });
    if (!res.ok && res.error) {
      if (event === 'loto_claim_kinh') playErrorThud();
      onNotify(res.error, true);
    }
  };

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    setVoiceEnabled(next);
  };

  const nextTicketWillComplement = myTickets.length % 2 === 1;
  const visibleTickets =
    stackAllSheets || myTickets.length <= 1
      ? myTickets.map((t, idx) => ({ ticket: t, idx }))
      : myTickets[activeSheetIdx]
        ? [{ ticket: myTickets[activeSheetIdx], idx: activeSheetIdx }]
        : [];

  return (
    <div className="game-split pb-20 sm:pb-8">
      {/* LEFT / TOP: Caller Ball, Chant & Controls */}
      <div className="space-y-3 ls-sticky">
        <div className="paper-card p-3.5 sm:p-4">
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#23140D]">
                Lô Tô 9 Hàng · Ván {loto.roundNumber}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#614938] mt-0.5 num">
                <strong>{loto.ticketPrice}đ</strong>/tờ · {totalTicketsSold} tờ · Hũ:{' '}
                <strong className="text-[#B8221A]">
                  {loto.pot}đ ({formatVnd(loto.pot * room.pointValueVnd)})
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {voiceStatus.canChooseVoice && voiceOn && (
                <select
                  value={voiceStatus.voice}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSelectedVoiceId(v);
                    setVoiceStatus((prev) => ({ ...prev, voice: v }));
                  }}
                  aria-label="Chọn giọng VieNeu"
                  className="rounded-lg bg-[#FAF3E3] border border-[#D7C39C] px-1.5 py-1 text-[11px] font-semibold text-[#23140D] max-w-[116px]"
                >
                  {VOICE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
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

          {/* Phase 1: BUYING */}
          {loto.phase === 'buying' && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F5E9CE] border border-[#D7C39C]">
                <img
                  src="/art/loto-cage.jpg"
                  alt="Lồng quay Lô Tô Đông Hồ"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-contain art-blend shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-xs sm:text-sm font-bold text-[#23140D]">
                    Vé đầy đủ 9 hàng · 45 số / tờ!
                  </div>
                  <p className="text-[11px] text-[#614938] leading-snug">
                    Mua <strong>2 tờ ghép cặp</strong> sẽ phủ trọn bộ <strong>90 số (1–90) không trùng số nào</strong>. Đủ 5 số cùng 1 hàng ngang là KINH!
                  </p>

                  {isHost && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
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
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={myTickets.length >= 4}
                  onClick={async () => {
                    await runAction('loto_buy_ticket');
                    setActiveSheetIdx(myTickets.length);
                  }}
                  className="btn-paper flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border-[#B8221A]/45 text-[#B8221A]"
                >
                  <Plus className="w-4 h-4" />
                  {nextTicketWillComplement
                    ? `Mua Tờ ${myTickets.length + 1} (Bù Đủ 90 Số!)`
                    : `Mua Tờ Vé Đầy Đủ (${myTickets.length}/4)`}
                </button>
                {canControl && (
                  <button
                    type="button"
                    disabled={totalTicketsSold === 0}
                    onClick={() => runAction('loto_start')}
                    className="btn-vermilion flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold"
                  >
                    <Play className="w-4 h-4" />
                    Bắt Đầu Quay Số
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Phase 2: PLAYING */}
          {loto.phase === 'playing' && (
            <div className="space-y-2.5">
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
                    {loto.currentChant || 'Chờ bấm quay con số đầu tiên!'}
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

              {/* Host Controls */}
              {canControl && (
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
              {myTickets.length > 0 && (
                <button
                  type="button"
                  onClick={() => runAction('loto_claim_kinh')}
                  className={`hidden sm:flex w-full py-3 rounded-xl font-display text-lg font-extrabold tracking-wide shadow-md items-center justify-center gap-2 transition-all ${
                    myReadyKinh
                      ? 'bg-[#1B6B45] text-[#FFFBF0] border-2 border-[#E4AE3B] ring-4 ring-[#1B6B45]/25'
                      : 'btn-vermilion'
                  }`}
                >
                  <CheckCircle2 className="w-5 h-5" />
                  {myReadyKinh ? 'ĐỦ 5 SỐ RỒI — HÔ KINH NGAY!' : 'HÔ KINH!'}
                </button>
              )}
            </div>
          )}

          {/* Phase 3: WON */}
          {loto.phase === 'won' && loto.winners.length > 0 && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-[#FFF6DC] border-2 border-[#C68616] text-center space-y-1.5">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#B8221A] text-[#FFFBF0] mx-auto shadow-sm">
                  <Trophy className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-extrabold text-[#B8221A]">
                  KINH RỒI! {loto.winners[0].playerName} THẮNG HŨ!
                </h3>
                <p className="text-xs sm:text-sm font-bold text-[#23140D] num">
                  Trúng {loto.winners[0].payout}đ (
                  {formatVnd(loto.winners[0].payout * room.pointValueVnd)}) · Khung{' '}
                  {Math.floor(loto.winners[0].rowIndex / 3) + 1}, Hàng{' '}
                  {(loto.winners[0].rowIndex % 3) + 1}
                </p>
                <div className="flex items-center justify-center gap-1.5 pt-1">
                  {loto.winners[0].rowNumbers.map((n) => (
                    <span
                      key={n}
                      className="w-8 h-8 rounded-full bg-[#1B6B45] text-[#FFFBF0] font-bold text-xs flex items-center justify-center num shadow-xs"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>

              {canControl && (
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
          <div className="flex items-center gap-2">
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
        {/* Multi-sheet Switcher Tabs (highlights which sheet contains the freshly called number!) */}
        {myTickets.length > 1 && !stackAllSheets && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {myTickets.map((t, idx) => {
              const active = idx === activeSheetIdx;
              const bestHits = getTicketBestRowHits(t, drawnSet);
              const hasLatest = ticketHasNumber(t, loto.currentNumber);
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
                : 'Bạn đang xem ván này (chưa mua vé).'}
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

      {/* Mobile Portrait Sticky Bottom Dock: HÔ KINH + Quick Host Draw so Host never scrolls back up! */}
      {loto.phase === 'playing' && (myTickets.length > 0 || canControl) && (
        <div className="sm:hidden fixed inset-x-0 bottom-0 z-30 bg-[#FFFBF0]/95 backdrop-blur-sm border-t border-[#D7C39C] px-3 pt-2 safe-bottom flex items-center gap-2 shadow-[0_-4px_16px_rgba(35,20,13,0.1)]">
          {canControl && (
            <button
              type="button"
              onClick={() => runAction('loto_draw')}
              className="btn-indigo inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl text-xs font-bold shrink-0"
            >
              <Play className="w-4 h-4" />
              Quay ({loto.currentNumber ?? '—'})
            </button>
          )}
          {myTickets.length > 0 && (
            <button
              type="button"
              onClick={() => runAction('loto_claim_kinh')}
              className={`flex-1 py-3 rounded-xl font-display text-base font-extrabold tracking-wide flex items-center justify-center gap-1.5 transition-all ${
                myReadyKinh
                  ? 'bg-[#1B6B45] text-[#FFFBF0] border-2 border-[#E4AE3B] shadow-md'
                  : 'btn-vermilion'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {myReadyKinh ? 'ĐỦ 5 SỐ — HÔ KINH!' : 'HÔ KINH!'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface FullLotoSheetProps {
  ticket: LotoTicket;
  index: number;
  phase: RoomPublicState['loto']['phase'];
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
  drawnSet,
  currentNumber,
  autoHighlight,
  onToggleMark,
  onReroll,
  onRemove,
}) => {
  const style = SHEET_STYLES[ticket.sheetColor] ?? SHEET_STYLES.rose;
  const markedSet = new Set(ticket.marked);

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
          <div className="flex items-center gap-2 min-w-0">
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
              <button
                type="button"
                onClick={onRemove}
                className="inline-flex items-center justify-center p-1.5 rounded-lg bg-black/25 hover:bg-black/35"
                aria-label="Trả vé"
              >
                <Trash2 className="w-3 h-3" />
              </button>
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
