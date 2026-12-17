import React, { useEffect, useRef } from 'react';
import {
  Crown,
  Hand,
  PlusSquare,
  Play,
  Eye,
  RefreshCw,
  SkipForward,
  Check,
  AlertTriangle,
} from 'lucide-react';
import type { RoomPublicState } from '@shared/types';
import { formatPoints, formatVnd } from '@shared/ledger';
import { emitRoomAction } from '../lib/api';
import {
  playCardFlip,
  playChipTap,
  playWinFanfare,
  speakAnnouncement,
  speakGameCue,
} from '../lib/sound';
import { PlayingCard } from '../components/PlayingCard';
import { PlayerAvatar } from '../components/PlayerAvatar';

interface XiDachGameProps {
  room: RoomPublicState;
  myPlayerId: string;
  onNotify: (msg: string, isError?: boolean) => void;
}

const BET_PRESETS = [0, 5, 10, 20, 50, 100];

export const XiDachGame: React.FC<XiDachGameProps> = ({
  room,
  myPlayerId,
  onNotify,
}) => {
  const xd = room.xidach;
  const isDealer = room.dealerId === myPlayerId;
  const isHost = room.hostId === myPlayerId;
  const canControl = isDealer || isHost;
  const dealer = room.players.find((p) => p.id === room.dealerId);
  const myHand = xd.hands[myPlayerId];

  const prevPhaseRef = useRef(xd.phase);
  const announcedNguLinhRef = useRef(false);

  useEffect(() => {
    if (xd.phase === 'betting') announcedNguLinhRef.current = false;
  }, [xd.phase, xd.roundNumber]);

  useEffect(() => {
    if (!announcedNguLinhRef.current && myHand?.evalInfo?.category === 'ngu_linh') {
      announcedNguLinhRef.current = true;
      speakGameCue('xidach-ngulinh');
    }
  }, [myHand?.evalInfo?.category]);

  useEffect(() => {
    if (prevPhaseRef.current !== xd.phase) {
      if (xd.phase === 'players_turn') {
        playCardFlip();
        const hasInstant = Object.values(xd.hands).some((h) => h.status === 'instant');
        speakGameCue(
          hasInstant
            ? 'xidach-instant'
            : xd.roundNumber % 2 === 0
              ? 'xidach-deal-2'
              : 'xidach-deal-1'
        );
      }
      if (xd.phase === 'settled') {
        const myWin = myHand?.outcome === 'win';
        if (myWin) playWinFanfare();
        else playCardFlip();

        const busted =
          xd.dealerEval?.category === 'quac' ||
          xd.dealerEval?.category === 'quac_nang';
        let topName = '';
        let topDelta = 0;
        for (const [pid, h] of Object.entries(xd.hands)) {
          if ((h.payout ?? 0) > topDelta) {
            topDelta = h.payout ?? 0;
            topName = room.players.find((p) => p.id === pid)?.name ?? '';
          }
        }
        speakAnnouncement(room.code, 'xidach_settle', {
          dealer: dealer?.name ?? 'Nhà Cái',
          dealerLabel: xd.dealerEval?.label ?? '',
          busted,
          winner: topName || undefined,
          delta: topDelta,
          v: xd.roundNumber,
        });
      }
      prevPhaseRef.current = xd.phase;
    }
  }, [
    xd.phase,
    xd.roundNumber,
    xd.dealerEval,
    xd.hands,
    dealer?.name,
    myHand?.outcome,
    room.code,
    room.players,
  ]);

  const runAction = async (event: string, extra: Record<string, unknown> = {}) => {
    const res = await emitRoomAction(event, { code: room.code, ...extra });
    if (!res.ok && res.error) onNotify(res.error, true);
  };

  const otherPlayerEntries = Object.entries(xd.hands).filter(
    ([pid]) => pid !== myPlayerId
  );

  const dealerCanCheck =
    xd.phase === 'dealer_turn' &&
    isDealer &&
    (xd.dealerEval?.score ?? 0) >= 15 &&
    xd.dealerEval?.category !== 'quac' &&
    xd.dealerEval?.category !== 'quac_nang';

  return (
    <div className="game-split-cards pb-6">
      {/* LEFT / TOP: Rich Dong Ho Crimson Lacquer Card Table (Dealer + My Hand) */}
      <div className="space-y-3 ls-sticky">
        <div className="tet-felt p-3.5 sm:p-5 space-y-3.5">
          {/* Header Row on Felt */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFBF0]">
                Xì Dách · Ván {xd.roundNumber}
              </h2>
              <p className="text-[11px] text-[#F5E2B3]/90 ls-compact-hide">
                Xì Bàng / Xì Dách / Ngũ Linh x2 · Con ≥ 16đ, Cái ≥ 15đ
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFFBF0]/18 text-[#FFFBF0] border border-[#E4AE3B]/50 shrink-0">
              {xd.phase === 'betting'
                ? 'Đặt cược'
                : xd.phase === 'players_turn'
                  ? 'Lượt nhà con'
                  : xd.phase === 'dealer_turn'
                    ? 'Lượt Nhà Cái'
                    : 'Đã khui bài'}
            </span>
          </div>

          {/* Dealer Hand Zone */}
          <div className="rounded-xl bg-black/25 border border-[#E4AE3B]/35 p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                {dealer && (
                  <PlayerAvatar
                    avatarId={dealer.avatarId}
                    name={dealer.name}
                    size="xs"
                    isDealer
                    isBot={dealer.isBot}
                    connected={dealer.connected}
                  />
                )}
                <span className="text-xs sm:text-sm font-bold text-[#FFFBF0] truncate">
                  Nhà Cái: {dealer?.name ?? 'Nhà Cái'}
                  {isDealer ? ' (Bạn)' : ''}
                </span>
              </div>
              {xd.dealerEval && (
                <span
                  className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full num shrink-0 ${
                    xd.dealerEval.category === 'quac' ||
                    xd.dealerEval.category === 'quac_nang'
                      ? 'bg-[#B8221A] text-[#FFFBF0] border border-white/30'
                      : 'bg-[#E4AE3B] text-[#23140D]'
                  }`}
                >
                  {xd.dealerEval.label}
                </span>
              )}
            </div>

            {xd.phase === 'betting' ? (
              <p className="text-xs text-[#F5E2B3]/85 py-1">
                Chờ các nhà con chọn mức cược xong rồi Nhà Cái bấm Chia Bài.
              </p>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                {xd.dealerCards.map((card) => (
                  <PlayingCard key={card.id} card={card} size="sm" />
                ))}
                {Array.from({ length: xd.dealerHiddenCount }).map((_, idx) => (
                  <PlayingCard key={`dh-${idx}`} faceDown size="sm" />
                ))}
              </div>
            )}

            {/* Dealer Main Action Bar */}
            {canControl && (
              <div className="mt-3 flex flex-wrap gap-2">
                {xd.phase === 'betting' && (
                  <button
                    type="button"
                    onClick={() => runAction('xidach_deal')}
                    className="btn-gold flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold"
                  >
                    <Play className="w-4 h-4" />
                    Chia Bài Xì Dách
                  </button>
                )}

                {xd.phase === 'players_turn' && (
                  <button
                    type="button"
                    onClick={() => runAction('xidach_force_dealer')}
                    className="bg-white/15 hover:bg-white/25 text-[#FFFBF0] border border-white/25 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    Khoá lượt nhà con
                  </button>
                )}

                {xd.phase === 'dealer_turn' && (
                  <>
                    <button
                      type="button"
                      disabled={xd.dealerCards.length >= 5}
                      onClick={() => {
                        playCardFlip();
                        runAction('xidach_dealer_hit');
                      }}
                      className="btn-indigo flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold"
                    >
                      <PlusSquare className="w-4 h-4" />
                      Cái Rút ({xd.dealerCards.length}/5)
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction('xidach_dealer_settle')}
                      className="btn-gold flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold"
                    >
                      <Eye className="w-4 h-4" />
                      Khui Cả Bàn
                    </button>
                  </>
                )}

                {xd.phase === 'settled' && (
                  <button
                    type="button"
                    onClick={() => runAction('xidach_new_round')}
                    className="btn-gold flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Ván Mới
                  </button>
                )}
              </div>
            )}
          </div>

          {/* My Hand Zone (right on the crimson felt for maximum immersion!) */}
          {!isDealer && (
            <div className="rounded-xl bg-black/20 border border-[#E4AE3B]/45 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-[#FFFBF0]">
                  Bài Của Bạn
                </span>
                <span className="text-xs font-bold text-[#F5E2B3] num">
                  Cược: {myHand?.bet ?? 0}đ (
                  {formatVnd((myHand?.bet ?? 0) * room.pointValueVnd)})
                </span>
              </div>

              {xd.phase === 'betting' ? (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {BET_PRESETS.map((amt) => {
                    const selected = (myHand?.bet ?? 0) === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          playChipTap();
                          runAction('xidach_set_bet', { bet: amt });
                        }}
                        className={`py-2 rounded-xl text-xs font-extrabold num border-2 transition-all ${
                          selected
                            ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
                            : 'bg-black/25 text-[#FFFBF0] border-white/20 hover:border-[#E4AE3B]'
                        }`}
                      >
                        {amt === 0 ? 'Nghỉ' : `${amt}đ`}
                      </button>
                    );
                  })}
                </div>
              ) : !myHand ? (
                <p className="text-xs text-[#F5E2B3]/85">
                  Bạn đang nghỉ ván này — chờ ván sau để đặt cược nhé!
                </p>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-2 flex-wrap py-1">
                    {myHand.cards.map((card) => (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        size="md"
                        highlight={
                          myHand.outcome === 'win' ||
                          (myHand.evalInfo?.multiplier ?? 1) > 1
                        }
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {myHand.evalInfo && (
                      <span
                        className={`px-3 py-0.5 rounded-full text-xs sm:text-sm font-extrabold num ${
                          myHand.evalInfo.category === 'quac' ||
                          myHand.evalInfo.category === 'quac_nang'
                            ? 'bg-[#B8221A] text-[#FFFBF0] border border-white/30'
                            : 'bg-[#E4AE3B] text-[#23140D]'
                        }`}
                      >
                        {myHand.evalInfo.label}
                      </span>
                    )}
                    {myHand.outcome && (
                      <span
                        className={`px-3 py-0.5 rounded-full text-xs sm:text-sm font-extrabold num ${
                          myHand.outcome === 'win'
                            ? 'bg-[#1B6B45] text-[#FFFBF0]'
                            : myHand.outcome === 'lose'
                              ? 'bg-[#23140D] text-[#FFFBF0]'
                              : 'bg-white/20 text-[#FFFBF0]'
                        }`}
                      >
                        {myHand.outcome === 'win'
                          ? `Thắng ${formatPoints(myHand.payout ?? 0)}đ`
                          : myHand.outcome === 'lose'
                            ? `Thua ${formatPoints(myHand.payout ?? 0)}đ`
                            : 'Hoà (0đ)'}
                      </span>
                    )}
                  </div>

                  {myHand.reason && (
                    <p className="text-[11px] text-center text-[#F5E2B3]">
                      {myHand.reason}
                    </p>
                  )}

                  {xd.phase === 'players_turn' &&
                    myHand.status === 'playing' &&
                    myHand.evalInfo?.category === 'non' && (
                      <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#F5E2B3]">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#E4AE3B]" />
                        Dưới 16 điểm — nên Rút thêm tránh Dằn non!
                      </div>
                    )}

                  {xd.phase === 'players_turn' && myHand.status === 'playing' && (
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={myHand.cards.length >= 5}
                        onClick={() => {
                          playCardFlip();
                          runAction('xidach_hit');
                        }}
                        className="btn-gold inline-flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs sm:text-sm font-extrabold"
                      >
                        <PlusSquare className="w-4 h-4" />
                        Rút Bài ({myHand.cards.length}/5)
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction('xidach_stand')}
                        className="btn-indigo inline-flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs sm:text-sm font-bold"
                      >
                        <Hand className="w-4 h-4" />
                        Dằn Bài
                      </button>
                    </div>
                  )}

                  {xd.phase === 'players_turn' && myHand.status !== 'playing' && (
                    <div className="text-center text-xs font-semibold text-[#F5E2B3] flex items-center justify-center gap-1">
                      <Check className="w-4 h-4 text-[#E4AE3B]" />
                      Đã chốt bài — chờ Nhà Cái xét!
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT / BOTTOM: Other Players Grid */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#23140D]">
            {isDealer ? 'Các Nhà Con' : 'Nhà Khác Trên Bàn'} ({otherPlayerEntries.length})
          </h3>
          {dealerCanCheck && (
            <span className="text-[11px] font-bold text-[#B8221A]">
              Đủ 15đ · Có thể xét lẻ!
            </span>
          )}
        </div>

        {otherPlayerEntries.length === 0 ? (
          <div className="paper-recessed p-4 text-center text-xs text-[#614938]">
            Chưa có nhà con nào đặt cược. Chủ phòng có thể thêm Bot chơi thử ở Sảnh!
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2">
            {otherPlayerEntries.map(([pid, hand]) => {
              const p = room.players.find((pl) => pl.id === pid);
              if (!p) return null;
              return (
                <div
                  key={pid}
                  className={`paper-card p-3 space-y-2 ${
                    hand.outcome === 'win'
                      ? 'border-[#1B6B45]'
                      : hand.outcome === 'lose'
                        ? 'border-[#B8221A]/50'
                        : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar
                        avatarId={p.avatarId}
                        name={p.name}
                        size="xs"
                        isBot={p.isBot}
                        connected={p.connected}
                      />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-[#23140D] truncate">
                          {p.name}
                        </div>
                        <div className="text-[10px] text-[#614938] num">
                          Cược: <strong>{hand.bet}đ</strong>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {hand.outcome ? (
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold num ${
                            hand.outcome === 'win'
                              ? 'bg-[#E1F3E8] text-[#1B6B45]'
                              : hand.outcome === 'lose'
                                ? 'bg-[#FCE8E6] text-[#B8221A]'
                                : 'bg-[#EFE3C8] text-[#614938]'
                          }`}
                        >
                          {hand.outcome === 'push'
                            ? 'Hoà'
                            : formatPoints(hand.payout ?? 0) + 'đ'}
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EFE3C8] text-[#614938]">
                          {hand.status === 'betting'
                            ? hand.bet > 0
                              ? 'Sẵn sàng'
                              : 'Nghỉ'
                            : hand.status === 'playing'
                              ? 'Đang rút...'
                              : hand.status === 'instant'
                                ? hand.evalInfo?.label ?? 'Tới trắng'
                                : hand.status === 'ngu_linh'
                                  ? 'Ngũ Linh!'
                                  : 'Đã dằn'}
                        </span>
                      )}
                    </div>
                  </div>

                  {xd.phase !== 'betting' && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {hand.cards.map((card) => (
                        <PlayingCard key={card.id} card={card} size="xs" />
                      ))}
                      {Array.from({ length: hand.hiddenCount }).map((_, idx) => (
                        <PlayingCard key={`h-${idx}`} faceDown size="xs" />
                      ))}
                      {hand.evalInfo && (
                        <span className="ml-auto text-xs font-bold text-[#23140D] num">
                          {hand.evalInfo.label}
                        </span>
                      )}
                    </div>
                  )}

                  {hand.reason && (
                    <div className="text-[11px] text-[#614938]">{hand.reason}</div>
                  )}

                  {dealerCanCheck && hand.status !== 'checked' && (
                    <button
                      type="button"
                      onClick={() => {
                        playCardFlip();
                        runAction('xidach_dealer_check', { targetPlayerId: pid });
                      }}
                      className="btn-paper w-full py-1.5 rounded-lg text-xs font-bold text-[#B8221A] border-[#B8221A]/40"
                    >
                      Xét bài {p.name} ({hand.cards.length + hand.hiddenCount} lá)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
