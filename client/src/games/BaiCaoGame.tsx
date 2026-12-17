import React, { useEffect, useRef } from 'react';
import {
  Crown,
  Play,
  Eye,
  RefreshCw,
  Sparkles,
  Check,
  Users,
  Coins,
} from 'lucide-react';
import type { BaiCaoMode, RoomPublicState } from '@shared/types';
import { formatPoints, formatVnd } from '@shared/ledger';
import { emitRoomAction } from '../lib/api';
import {
  playBigHandFanfare,
  playCardBust,
  playCardFan,
  playCardFlip,
  playCardShuffle,
  playCardSlap,
  playChipTap,
  playWinFanfare,
  preloadCardSfx,
  speakAnnouncement,
  speakGameCueGroup,
} from '../lib/sound';
import { PlayingCard } from '../components/PlayingCard';
import { CardSqueezeDeck } from '../components/CardSqueezeDeck';
import { PlayerAvatar } from '../components/PlayerAvatar';

interface BaiCaoGameProps {
  room: RoomPublicState;
  myPlayerId: string;
  onNotify: (msg: string, isError?: boolean) => void;
}

const BET_PRESETS = [0, 5, 10, 20, 50, 100];
const ANTE_PRESETS = [5, 10, 20, 50];

export const BaiCaoGame: React.FC<BaiCaoGameProps> = ({
  room,
  myPlayerId,
  onNotify,
}) => {
  const bc = room.baicao;
  const isHost = room.hostId === myPlayerId;
  const isDealer = room.dealerId === myPlayerId;
  const canControl = isHost || isDealer;
  const dealerName =
    room.players.find((p) => p.id === room.dealerId)?.name ?? 'Nhà Cái';
  const myHand = bc.hands[myPlayerId];

  const prevPhaseRef = useRef(bc.phase);
  const lastPeelSfxRoundRef = useRef<number>(0);

  useEffect(() => {
    preloadCardSfx();
  }, []);

  // Trigger dramatic SFX right when player finishes peeling all 3 cards!
  useEffect(() => {
    if (
      bc.phase !== 'peeling' ||
      !myHand ||
      myHand.peeledCount < 3 ||
      !myHand.evalInfo ||
      lastPeelSfxRoundRef.current === bc.roundNumber
    ) {
      return;
    }
    lastPeelSfxRoundRef.current = bc.roundNumber;
    if (myHand.evalInfo.category === 'sap' || myHand.evalInfo.category === 'ba_tay') {
      playBigHandFanfare();
    } else if (myHand.evalInfo.points === 9) {
      playWinFanfare();
    } else if (myHand.evalInfo.points === 0) {
      playCardBust();
    }
  }, [bc.phase, bc.roundNumber, myHand]);

  useEffect(() => {
    if (prevPhaseRef.current !== bc.phase) {
      if (bc.phase === 'peeling') {
        playCardShuffle();
        speakGameCueGroup('baicao-deal', bc.roundNumber);
      }
      if (bc.phase === 'revealed') {
        if (myHand?.outcome === 'win' && (myHand.evalInfo?.multiplier ?? 1) > 1) {
          playBigHandFanfare();
        } else if (myHand?.outcome === 'win') {
          playWinFanfare();
        } else {
          playCardFan();
        }

        let topName = '';
        let topLabel = '';
        let topPayout = 0;
        for (const [pid, h] of Object.entries(bc.hands)) {
          if ((h.payout ?? 0) > topPayout) {
            topPayout = h.payout ?? 0;
            topName = room.players.find((p) => p.id === pid)?.name ?? '';
            topLabel = h.evalInfo?.label ?? '';
          }
        }
        speakAnnouncement(room.code, 'baicao_reveal', {
          winner: topName || undefined,
          handLabel: topLabel || undefined,
          delta: topPayout,
          v: bc.roundNumber,
        });
      }
      prevPhaseRef.current = bc.phase;
    }
  }, [bc.phase, bc.roundNumber, bc.hands, myHand?.outcome, room.code, room.players]);

  const runAction = async (event: string, extra: Record<string, unknown> = {}) => {
    const res = await emitRoomAction(event, { code: room.code, ...extra });
    if (!res.ok && res.error) onNotify(res.error, true);
  };

  const handlePeelNext = (skipSound = false) => {
    if (!myHand || bc.phase !== 'peeling') return;
    if (myHand.peeledCount < 3) {
      if (!skipSound) playCardFlip();
      runAction('baicao_peel', { count: myHand.peeledCount + 1 });
    }
  };

  const handlePeelAll = () => {
    if (!myHand || bc.phase !== 'peeling') return;
    playCardSlap();
    runAction('baicao_peel', { count: 3 });
  };

  const tableEntries = Object.entries(bc.hands).sort(([, a], [, b]) => {
    if (bc.phase === 'revealed') {
      return (b.evalInfo?.rankScore ?? -1) - (a.evalInfo?.rankScore ?? -1);
    }
    return 0;
  });

  const pendingBaiCaoNames =
    bc.phase === 'peeling'
      ? Object.entries(bc.hands)
          .filter(([, h]) => !h.ready)
          .map(([pid]) => room.players.find((p) => p.id === pid)?.name ?? 'Người chơi')
      : [];

  return (
    <div className="game-split-cards pb-6">
      {/* LEFT / TOP: Dong Ho Lacquer Table (Controls + Interactive Peel Felt) */}
      <div className="space-y-3 ls-sticky">
        <div className="tet-felt p-3.5 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFBF0]">
                Bài Cào 3 Cây · Ván {bc.roundNumber}
              </h2>
              <p className="text-[11px] text-[#F5E2B3]/90 ls-compact-hide">
                Sáp ({room.houseRules?.baiCaoSapThreeHighest ? '3 lớn nhất' : 'Át lớn nhất'}, x2) &gt; Ba Tây (x2) &gt; 9→0 nút
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFFBF0]/18 text-[#FFFBF0] border border-[#E4AE3B]/50 shrink-0">
              {bc.phase === 'betting'
                ? 'Đặt cược'
                : bc.phase === 'peeling'
                  ? 'Nặn bài'
                  : 'Đã lật'}
            </span>
          </div>

          {/* Mode + Pot Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/25 border border-[#E4AE3B]/35 p-2.5">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/25">
              {[
                { id: 'dealer' as BaiCaoMode, label: 'Cào Cái', icon: Crown },
                { id: 'pot' as BaiCaoMode, label: 'Cào Rùa (Hũ)', icon: Coins },
              ].map((m) => {
                const Icon = m.icon;
                const active = bc.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!isHost || bc.phase !== 'betting'}
                    onClick={() => runAction('baicao_config', { mode: m.id })}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[#E4AE3B] text-[#23140D]'
                        : 'text-[#F5E2B3] hover:text-[#FFFBF0]'
                    } disabled:opacity-80`}
                  >
                    <Icon className="w-3 h-3" />
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-bold text-[#F5E2B3] num">
              {bc.mode === 'pot' ? (
                <>
                  Hũ: <strong className="text-[#E4AE3B]">{bc.pot}đ</strong> (
                  {formatVnd(bc.pot * room.pointValueVnd)})
                </>
              ) : (
                <>
                  Cái: <strong className="text-[#E4AE3B]">{dealerName}</strong>
                </>
              )}
            </div>
          </div>

          {/* Ante selector in Pot mode */}
          {bc.mode === 'pot' && isHost && bc.phase === 'betting' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#F5E2B3]">Mức gà:</span>
              {ANTE_PRESETS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => runAction('baicao_config', { ante: a })}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold num ${
                    bc.ante === a
                      ? 'bg-[#E4AE3B] text-[#23140D]'
                      : 'bg-black/25 text-[#FFFBF0] border border-white/20'
                  }`}
                >
                  {a}đ
                </button>
              ))}
            </div>
          )}

          {/* House Rule Sáp 3 vs Sáp Át (Host editable during betting) */}
          {bc.phase === 'betting' && isHost && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#F5E2B3]">Luật Sáp:</span>
              <button
                type="button"
                onClick={() =>
                  runAction('set_house_rules', {
                    baiCaoSapThreeHighest: !room.houseRules?.baiCaoSapThreeHighest,
                  })
                }
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  room.houseRules?.baiCaoSapThreeHighest
                    ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
                    : 'bg-black/25 text-[#F5E2B3] border-white/20'
                }`}
              >
                {room.houseRules?.baiCaoSapThreeHighest
                  ? 'Sáp 3 (3-3-3) lớn nhất'
                  : 'Sáp Át (A-A-A) lớn nhất'}
              </button>
            </div>
          )}

          {/* Live "Who is still peeling" banner */}
          {pendingBaiCaoNames.length > 0 && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF4D6]/95 border border-[#C68616] text-[11px] font-bold text-[#7A4B08]">
              <Sparkles className="w-3.5 h-3.5 text-[#B8221A] shrink-0" />
              <span className="truncate">
                Đang nặn bài: {pendingBaiCaoNames.join(', ')}
              </span>
            </div>
          )}

          {/* Betting selector for my seat */}
          {bc.phase === 'betting' && !(bc.mode === 'dealer' && isDealer) && (
            <div className="space-y-2 rounded-xl bg-black/20 border border-[#E4AE3B]/35 p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#FFFBF0]">
                  {bc.mode === 'pot' ? 'Tham gia góp gà' : 'Mức cược của bạn'}
                </span>
                <span className="font-bold text-[#E4AE3B] num">
                  {myHand?.bet ?? 0}đ ({formatVnd((myHand?.bet ?? 0) * room.pointValueVnd)})
                </span>
              </div>

              {bc.mode === 'pot' ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playChipTap();
                      runAction('baicao_set_bet', { bet: bc.ante });
                    }}
                    className={`py-2 rounded-xl text-xs font-extrabold border-2 ${
                      (myHand?.bet ?? 0) > 0
                        ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
                        : 'bg-black/25 text-[#FFFBF0] border-white/20'
                    }`}
                  >
                    Góp gà {bc.ante}đ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playChipTap();
                      runAction('baicao_set_bet', { bet: 0 });
                    }}
                    className={`py-2 rounded-xl text-xs font-extrabold border-2 ${
                      (myHand?.bet ?? 0) === 0
                        ? 'bg-[#1D3A5C] text-[#FFFBF0] border-[#FFFBF0]'
                        : 'bg-black/25 text-[#FFFBF0] border-white/20'
                    }`}
                  >
                    Nghỉ ván này
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {BET_PRESETS.map((amt) => {
                    const selected = (myHand?.bet ?? 0) === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          playChipTap();
                          runAction('baicao_set_bet', { bet: amt });
                        }}
                        className={`py-2 rounded-xl text-xs font-extrabold num border-2 ${
                          selected
                            ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
                            : 'bg-black/25 text-[#FFFBF0] border-white/20'
                        }`}
                      >
                        {amt === 0 ? 'Nghỉ' : `${amt}đ`}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Interactive Stacked "Nặn Bài" on the Crimson Lacquer Felt */}
          {bc.phase === 'peeling' && myHand && (
            <div className="rounded-xl bg-black/20 border border-[#E4AE3B]/50 p-3.5 space-y-3">
              {myHand.peeledCount < 3 &&
              myHand.squeezeCards &&
              myHand.squeezeCards.length >= 3 ? (
                <>
                  {myHand.cards.length > 0 && (
                    <div className="flex items-center justify-center gap-2 pt-0.5">
                      {myHand.cards.map((card) => (
                        <PlayingCard key={card.id} card={card} size="sm" />
                      ))}
                    </div>
                  )}

                  <CardSqueezeDeck
                    remainingCards={myHand.squeezeCards.slice(myHand.peeledCount)}
                    label={`Nặn lá ${myHand.peeledCount + 1}/3 — kéo lá úp ra từ từ!`}
                    onRevealNext={() => handlePeelNext(true)}
                    onRevealAll={handlePeelAll}
                  />
                </>
              ) : (
                <>
                  <div className="text-center">
                    <h3 className="font-display text-base sm:text-lg font-bold text-[#FFFBF0]">
                      Bài Của Bạn
                    </h3>
                  </div>

                  <div className="flex items-center justify-center gap-2.5 sm:gap-3.5 py-1">
                    {myHand.cards.map((card) => (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        size="md"
                        highlight={(myHand.evalInfo?.multiplier ?? 1) > 1}
                      />
                    ))}
                    {Array.from({ length: myHand.hiddenCount }).map((_, idx) => (
                      <PlayingCard
                        key={`peel-${idx}`}
                        faceDown
                        size="md"
                        onClick={() => handlePeelNext(false)}
                        interactiveHint={idx === 0 ? 'Chạm nặn' : 'Úp'}
                      />
                    ))}
                  </div>
                </>
              )}

              {myHand.evalInfo && myHand.peeledCount >= 3 && (
                <div className="text-center">
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-sm font-extrabold num bg-[#E4AE3B] text-[#23140D]">
                    {myHand.evalInfo.multiplier > 1 && <Sparkles className="w-3.5 h-3.5" />}
                    {myHand.evalInfo.label}
                  </span>
                </div>
              )}

              {myHand.peeledCount >= 3 && (
                <div className="flex gap-2">
                  {!myHand.ready ? (
                    <button
                      type="button"
                      onClick={() => {
                        playCardSlap();
                        runAction('baicao_ready');
                      }}
                      className="btn-gold w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold"
                    >
                      <Check className="w-4 h-4" />
                      Sẵn Sàng Lật Bài So Điểm!
                    </button>
                  ) : (
                    <div className="w-full py-1.5 text-center text-xs font-bold text-[#F5E2B3] flex items-center justify-center gap-1">
                      <Check className="w-4 h-4 text-[#E4AE3B]" />
                      Đã sẵn sàng — chờ cả bàn lật bài!
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Host / Dealer Controls */}
          {canControl && (
            <div className="flex gap-2">
              {bc.phase === 'betting' && (
                <button
                  type="button"
                  onClick={() => runAction('baicao_deal')}
                  className="btn-gold flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-extrabold"
                >
                  <Play className="w-4 h-4" />
                  Chia 3 Lá Bài Cào
                </button>
              )}
              {bc.phase === 'peeling' && (
                <button
                  type="button"
                  onClick={() => runAction('baicao_reveal_all')}
                  className="btn-indigo flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold"
                >
                  <Eye className="w-4 h-4" />
                  Lật Hết Cả Bàn Ngay
                </button>
              )}
              {bc.phase === 'revealed' && (
                <button
                  type="button"
                  onClick={() => runAction('baicao_new_round')}
                  className="btn-gold flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-extrabold"
                >
                  <RefreshCw className="w-4 h-4" />
                  Chia Ván Mới
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT / BOTTOM: Full Table Roster / Revealed Results */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#23140D] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#614938]" />
            Bàn Bài ({tableEntries.length} nhà)
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-2">
          {tableEntries.map(([pid, hand]) => {
            const p = room.players.find((pl) => pl.id === pid);
            if (!p) return null;
            const isSeatDealer = bc.mode === 'dealer' && pid === room.dealerId;
            return (
              <div
                key={pid}
                className={`paper-card p-3 space-y-2 ${
                  hand.outcome === 'win'
                    ? 'border-2 border-[#1B6B45] bg-[#F7FDF9]'
                    : hand.outcome === 'lose'
                      ? 'border-[#B8221A]/40'
                      : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerAvatar
                      avatarId={p.avatarId}
                      name={p.name}
                      size="xs"
                      isDealer={isSeatDealer}
                      isBot={p.isBot}
                      connected={p.connected}
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#23140D] truncate">
                        {p.name}
                        {pid === myPlayerId ? ' (Bạn)' : ''}
                      </div>
                      <div className="text-[10px] text-[#614938] num">
                        {isSeatDealer
                          ? 'Nhà Cái cân bàn'
                          : hand.bet > 0
                            ? `Cược: ${hand.bet}đ`
                            : 'Nghỉ'}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {bc.phase === 'revealed' && hand.evalInfo ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-extrabold text-[#23140D] num">
                          {hand.evalInfo.label}
                        </span>
                        {hand.payout !== undefined && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold num ${
                              hand.payout > 0
                                ? 'bg-[#1B6B45] text-[#FFFBF0]'
                                : hand.payout < 0
                                  ? 'bg-[#B8221A] text-[#FFFBF0]'
                                  : 'bg-[#EFE3C8] text-[#614938]'
                            }`}
                          >
                            {hand.payout === 0
                              ? 'Hoà'
                              : `${formatPoints(hand.payout)}đ`}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          hand.ready
                            ? 'bg-[#E1F3E8] text-[#1B6B45]'
                            : 'bg-[#EFE3C8] text-[#614938]'
                        }`}
                      >
                        {bc.phase === 'betting'
                          ? hand.bet > 0 || isSeatDealer
                            ? 'Vào ván'
                            : 'Nghỉ'
                          : hand.ready
                            ? 'Đã nặn xong'
                            : `Nặn (${hand.peeledCount}/3)`}
                      </span>
                    )}
                  </div>
                </div>

                {bc.phase !== 'betting' && (
                  <div className="flex items-center gap-1.5">
                    {hand.cards.map((card) => (
                      <PlayingCard key={card.id} card={card} size="xs" />
                    ))}
                    {Array.from({ length: hand.hiddenCount }).map((_, idx) => (
                      <PlayingCard key={`bh-${idx}`} faceDown size="xs" />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
