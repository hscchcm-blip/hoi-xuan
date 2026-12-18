import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCcw,
  Trash2,
  Sparkles,
  Crown,
  Dices,
  Eye,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import type { BauCuaMascot, RoomPublicState } from '@shared/types';
import { BAU_CUA_MASCOTS } from '@shared/games';
import { formatPoints, formatVnd } from '@shared/ledger';
import { emitRoomAction } from '../lib/api';
import { BauCuaBowlPeek } from '../components/BauCuaBowlPeek';
import {
  playBowlReveal,
  playBowlShake,
  playChipTap,
  playWinFanfare,
  preloadCardSfx,
  speakAnnouncement,
  speakGameCueGroup,
} from '../lib/sound';

interface BauCuaGameProps {
  room: RoomPublicState;
  myPlayerId: string;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CHIP_VALUES = [1, 5, 10, 20, 50];

export const BauCuaGame: React.FC<BauCuaGameProps> = ({
  room,
  myPlayerId,
  onNotify,
}) => {
  const [selectedChip, setSelectedChip] = useState<number>(10);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const prevPhaseRef = useRef(room.baucua.phase);

  useEffect(() => {
    preloadCardSfx();
  }, []);

  const isDealer = room.dealerId === myPlayerId;
  const isHost = room.hostId === myPlayerId;
  const canControl = isDealer || isHost;
  const bc = room.baucua;
  const dealerName =
    room.players.find((p) => p.id === room.dealerId)?.name ?? 'Nhà Cái';

  const isActivelyShaking =
    bc.phase === 'shaking' && (!bc.shakeUntil || nowTick < bc.shakeUntil);

  useEffect(() => {
    if (bc.phase !== 'shaking' || !bc.shakeUntil) return;
    const delay = bc.shakeUntil - Date.now();
    if (delay <= 0) {
      setNowTick(Date.now());
      return;
    }
    const timer = setTimeout(() => setNowTick(Date.now()), delay + 40);
    return () => clearTimeout(timer);
  }, [bc.phase, bc.shakeUntil]);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    if (prev !== bc.phase) {
      if (bc.phase === 'shaking') {
        playBowlShake();
        speakGameCueGroup('baucua-shake', bc.roundNumber);
      }
      if (bc.phase === 'revealed') {
        const myDelta = bc.lastPayouts[myPlayerId] ?? 0;
        if (myDelta > 0) playWinFanfare();
        else playBowlReveal();

        const diceNames = (bc.dice ?? [])
          .map((d) => BAU_CUA_MASCOTS.find((m) => m.id === d)?.name ?? d)
          .join(', ');
        let topWinnerName = '';
        let topWinnerDelta = 0;
        for (const [pid, delta] of Object.entries(bc.lastPayouts)) {
          if (pid === room.dealerId) continue;
          if (delta > topWinnerDelta) {
            topWinnerDelta = delta;
            topWinnerName = room.players.find((p) => p.id === pid)?.name ?? '';
          }
        }
        const dealerDelta = bc.lastPayouts[room.dealerId] ?? 0;
        speakAnnouncement(
          room.code,
          'baucua_reveal',
          {
            dice: diceNames,
            winner: topWinnerName || undefined,
            dealer: dealerName || undefined,
            dealerNet: dealerDelta,
            delta: topWinnerName ? topWinnerDelta : dealerDelta > 0 ? dealerDelta : 0,
            v: bc.roundNumber,
          },
          'mo-bat'
        );
      }
      prevPhaseRef.current = bc.phase;
    }
  }, [
    bc.phase,
    bc.roundNumber,
    bc.dice,
    bc.lastPayouts,
    dealerName,
    myPlayerId,
    room.code,
    room.dealerId,
    room.players,
  ]);

  const myBets = bc.bets[myPlayerId] ?? {};
  const myTotalBet = Object.values(myBets).reduce((s, v) => s + (v ?? 0), 0);

  const tableTotals: Record<BauCuaMascot, number> = {
    nai: 0,
    bau: 0,
    ga: 0,
    ca: 0,
    cua: 0,
    tom: 0,
  };
  const bettorsByMascot: Record<BauCuaMascot, Array<{ id: string; name: string; avatarId: string }>> = {
    nai: [],
    bau: [],
    ga: [],
    ca: [],
    cua: [],
    tom: [],
  };
  let grandTotalBet = 0;
  for (const [pid, playerBets] of Object.entries(bc.bets)) {
    const p = room.players.find((pl) => pl.id === pid);
    for (const m of BAU_CUA_MASCOTS) {
      const v = playerBets?.[m.id] ?? 0;
      if (v > 0) {
        tableTotals[m.id] += v;
        grandTotalBet += v;
        if (p) bettorsByMascot[m.id].push({ id: p.id, name: p.name, avatarId: p.avatarId });
      }
    }
  }

  const hitCounts: Record<BauCuaMascot, number> = {
    nai: 0,
    bau: 0,
    ga: 0,
    ca: 0,
    cua: 0,
    tom: 0,
  };
  if (bc.dice) {
    for (const d of bc.dice) hitCounts[d] += 1;
  }

  const handleBet = async (mascot: BauCuaMascot) => {
    if (bc.phase !== 'betting' || isDealer) return;
    playChipTap();
    const res = await emitRoomAction('baucua_bet', {
      code: room.code,
      mascot,
      amount: selectedChip,
    });
    if (!res.ok && res.error) onNotify(res.error, true);
  };

  const handleAction = async (event: string) => {
    const res = await emitRoomAction(event, { code: room.code });
    if (!res.ok && res.error) onNotify(res.error, true);
  };

  const myPayout = bc.lastPayouts[myPlayerId] ?? 0;

  return (
    <div className="game-split pb-4">
      {/* LEFT / TOP: Bát Tràng Dish + Bowl Stage & Controls */}
      <div className="space-y-3 ls-sticky">
        <div className="paper-card p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#23140D] truncate">
                Bầu Cua · Ván {bc.roundNumber}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#614938] flex items-center gap-1 flex-wrap">
                <Crown className="w-3 h-3 text-[#C68616] shrink-0" />
                <span className="truncate">
                  Cái: <strong className="text-[#23140D]">{dealerName}</strong>
                  {isDealer ? ' (Bạn)' : ''}
                </span>
                <span>·</span>
                <span className="num">Bàn: {grandTotalBet}đ</span>
              </p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                bc.phase === 'betting'
                  ? 'bg-[#E1F3E8] text-[#1B6B45]'
                  : bc.phase === 'revealed'
                    ? 'bg-[#F5E2B3] text-[#7A4B08]'
                    : 'bg-[#FCE8E6] text-[#B8221A]'
              }`}
            >
              {bc.phase === 'betting'
                ? 'Nhận cược'
                : isActivelyShaking
                  ? 'Đang lắc...'
                  : bc.phase === 'shaking' || bc.phase === 'peeking'
                    ? 'Chờ mở bát'
                    : 'Đã mở bát'}
            </span>
          </div>

          {/* Authentic Bát Tràng Ceramic Dish + Bowl Lid Stage (supports tactile Hé Bát for Nhà Cái!) */}
          <div className="relative flex flex-col items-center justify-center py-2.5 px-2 rounded-xl bg-[#F5E9CE] border border-[#D7C39C]">
            {canControl &&
            !isActivelyShaking &&
            (bc.phase === 'peeking' || bc.phase === 'shaking') &&
            bc.peekDice ? (
              <BauCuaBowlPeek
                dice={bc.peekDice}
                roundNumber={bc.roundNumber}
                onReveal={() => handleAction('baucua_reveal')}
              />
            ) : (
              <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
                {/* Ceramic Dish underneath */}
                <img
                  src="/art/baucua-dish.jpg"
                  alt="Đĩa gốm Bát Tràng"
                  className="absolute inset-0 w-full h-full object-contain rounded-full art-blend"
                  draggable={false}
                />

                {bc.phase === 'revealed' && bc.dice ? (
                  /* 3 Dong Ho Dice arranged cleanly inside the dish! */
                  <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 w-36 sm:w-44">
                    {bc.dice.map((d, idx) => {
                      const info = BAU_CUA_MASCOTS.find((m) => m.id === d)!;
                      return (
                        <div
                          key={`${bc.roundNumber}-${idx}`}
                          style={{ animationDelay: `${idx * 85}ms` }}
                          className="animate-dice-land w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#FFFBF0] border-2 border-[#C68616] shadow-[0_5px_12px_rgba(35,20,13,0.22)] p-1 flex flex-col items-center justify-center"
                        >
                          <img
                            src={info.artUrl}
                            alt={info.name}
                            className="w-full h-full object-contain art-blend"
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Inverted Ceramic Bowl sitting on the dish */
                  <div
                    className={`relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-full overflow-hidden shadow-[0_10px_22px_rgba(35,20,13,0.28)] ${
                      isActivelyShaking ? 'animate-bowl-shake' : ''
                    }`}
                  >
                    <img
                      src="/art/bowl-lid.jpg"
                      alt="Bát úp Bầu Cua Bát Tràng"
                      className="w-full h-full object-cover scale-105"
                      draggable={false}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Status / Payout Caption */}
            {bc.phase === 'revealed' && bc.dice ? (
              <div className="mt-1.5 flex flex-col items-center gap-1">
                <div className="text-xs font-extrabold text-[#23140D]">
                  {bc.dice
                    .map((d) => BAU_CUA_MASCOTS.find((m) => m.id === d)?.name)
                    .join(' · ')}
                </div>
                {myPayout !== 0 ? (
                  <div
                    className={`px-3 py-1 rounded-full text-xs font-bold num ${
                      myPayout > 0
                        ? 'bg-[#1B6B45] text-[#FFFBF0]'
                        : 'bg-[#B8221A] text-[#FFFBF0]'
                    }`}
                  >
                    {myPayout > 0 ? 'Trúng ' : 'Ván này '}
                    {formatPoints(myPayout)}đ ({myPayout > 0 ? '+' : ''}
                    {formatVnd(myPayout * room.pointValueVnd)})
                  </div>
                ) : (
                  <div className="text-[11px] font-medium text-[#614938]">
                    Ván này bạn huề (0đ)
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-1 text-[11px] sm:text-xs font-semibold text-[#614938] text-center px-2">
                {bc.phase === 'betting'
                  ? isDealer
                    ? 'Chờ cả nhà đặt cửa xong, bấm Lắc Bầu Cua!'
                    : 'Chạm vào linh vật để đặt phỉnh.'
                  : isActivelyShaking
                    ? 'Lạch cạch... Hồi hộp chờ mở bát!'
                    : canControl
                      ? 'Kéo bát gốm để Hé Bát hoặc bấm Mở Bát công bố!'
                      : `Chờ ${dealerName} hé bát công bố...`}
              </p>
            )}
          </div>

          {/* Dealer Controls */}
          {canControl && (
            <div className="mt-3 flex gap-2">
              {bc.phase === 'betting' && (
                <button
                  type="button"
                  onClick={() => handleAction('baucua_shake')}
                  className="btn-vermilion flex-1 inline-flex items-center justify-center gap-2 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold"
                >
                  <Dices className="w-4 h-4" />
                  Khoá Sổ & Lắc Bầu Cua
                </button>
              )}
              {(bc.phase === 'peeking' || bc.phase === 'shaking') && (
                <button
                  type="button"
                  onClick={() => handleAction('baucua_reveal')}
                  className="btn-vermilion flex-1 inline-flex items-center justify-center gap-2 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold"
                >
                  <Eye className="w-4 h-4" />
                  Mở Bát Công Bố!
                </button>
              )}
              {bc.phase === 'revealed' && (
                <button
                  type="button"
                  onClick={() => handleAction('baucua_new_round')}
                  className="btn-indigo flex-1 inline-flex items-center justify-center gap-2 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold"
                >
                  <RefreshCw className="w-4 h-4" />
                  Mở Ván Mới
                </button>
              )}
            </div>
          )}
        </div>

        {/* Chip Selector (stays in left rail on landscape/desktop, compact sticky on portrait) */}
        {!isDealer && (
          <div className="paper-card p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] sm:text-xs">
              <span className="font-semibold text-[#614938]">Chọn phỉnh</span>
              <span className="font-bold text-[#23140D] num">
                Đặt: {myTotalBet}đ ({formatVnd(myTotalBet * room.pointValueVnd)})
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {CHIP_VALUES.map((val) => {
                const active = selectedChip === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      playChipTap();
                      setSelectedChip(val);
                    }}
                    className={`py-2 rounded-full text-xs font-extrabold num border-2 transition-all ${
                      active
                        ? 'bg-[#B8221A] text-[#FFFBF0] border-[#8C1712] shadow-sm'
                        : 'bg-[#FAF3E3] text-[#23140D] border-[#D7C39C]'
                    }`}
                  >
                    +{val}
                  </button>
                );
              })}
            </div>

            {bc.phase === 'betting' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!bc.canUndo}
                  onClick={() => {
                    playChipTap();
                    handleAction('baucua_undo');
                  }}
                  className="btn-paper inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold disabled:opacity-45"
                  title="Hoàn tác lần đặt phỉnh vừa rồi"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Hoàn tác
                </button>
                <button
                  type="button"
                  onClick={() => handleAction('baucua_repeat')}
                  className="btn-paper flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Đặt lại
                </button>
                <button
                  type="button"
                  disabled={myTotalBet === 0}
                  onClick={() => handleAction('baucua_clear')}
                  className="btn-paper inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#B8221A]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xoá
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* RIGHT / BOTTOM: 3x2 Grid of All 6 Dong Ho Mascots (fits on 1 phone screen!) */}
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {BAU_CUA_MASCOTS.map((mascot) => {
            const myWager = myBets[mascot.id] ?? 0;
            const totalWager = tableTotals[mascot.id];
            const bettors = bettorsByMascot[mascot.id];
            const hits = hitCounts[mascot.id];
            const isWinner = bc.phase === 'revealed' && hits > 0;
            const clickable = bc.phase === 'betting' && !isDealer;

            return (
              <button
                key={mascot.id}
                type="button"
                disabled={!clickable}
                onClick={() => handleBet(mascot.id)}
                className={`relative text-left rounded-2xl p-2 sm:p-2.5 transition-all border-2 select-none ${
                  isWinner
                    ? 'bg-[#FFF9E6] border-[#C68616] ring-2 ring-[#E4AE3B]/60 shadow-[0_6px_16px_rgba(198,134,22,0.24)]'
                    : myWager > 0
                      ? 'bg-[#FFFBF0] border-[#B8221A] shadow-[0_4px_10px_rgba(184,34,26,0.14)]'
                      : 'bg-[#FFFBF0] border-[#D7C39C]'
                } ${
                  clickable
                    ? 'cursor-pointer active:scale-[0.96] hover:border-[#B8221A]'
                    : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="font-display text-sm sm:text-base font-bold text-[#23140D]">
                    {mascot.name}
                  </span>
                  {isWinner && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#C68616] text-[#FFFBF0] text-[10px] font-extrabold num">
                      <Sparkles className="w-2.5 h-2.5" />x{hits}
                    </span>
                  )}
                </div>

                <div className="relative w-full aspect-square rounded-xl bg-[#FAF3E3] overflow-hidden flex items-center justify-center p-0.5">
                  <img
                    src={mascot.artUrl}
                    alt={mascot.name}
                    className="w-full h-full object-contain art-blend"
                    draggable={false}
                  />
                  {bettors.length > 0 && (
                    <div
                      title={bettors.map((b) => b.name).join(', ')}
                      className="absolute bottom-1 left-1 flex items-center -space-x-1.5 bg-[#FFFBF0]/90 rounded-full px-1 py-0.5 border border-[#D7C39C] shadow-xs"
                    >
                      {bettors.slice(0, 3).map((b) => (
                        <img
                          key={b.id}
                          src={`/art/${b.avatarId}.jpg`}
                          alt={b.name}
                          className="w-4 h-4 rounded-full object-cover border border-[#FFFBF0]"
                        />
                      ))}
                      {bettors.length > 3 && (
                        <span className="pl-1.5 pr-0.5 text-[9px] font-extrabold text-[#23140D] num">
                          +{bettors.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-1 min-h-[20px]">
                  {myWager > 0 ? (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#B8221A] text-[#FFFBF0] text-[10px] sm:text-xs font-bold num">
                      {myWager}đ
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#614938]">
                      {clickable ? `+${selectedChip}` : '—'}
                    </span>
                  )}
                  {totalWager > 0 && (
                    <span className="text-[10px] font-semibold text-[#614938] num truncate">
                      Bàn {totalWager}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Recent Dice History */}
        {bc.history.length > 0 && (
          <div className="paper-card p-3">
            <div className="text-[11px] font-bold text-[#614938] mb-1.5">
              Soi cầu ván trước
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {bc.history.slice(0, 10).map((item) => (
                <div
                  key={item.round}
                  className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF3E3] border border-[#D7C39C]"
                >
                  <span className="text-[10px] font-bold text-[#614938] num">
                    #{item.round}
                  </span>
                  {item.dice.map((d, i) => (
                    <img
                      key={i}
                      src={`/art/${d}.jpg`}
                      alt={d}
                      className="w-5 h-5 rounded object-cover border border-[#D7C39C]"
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
