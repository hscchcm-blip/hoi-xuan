import React, { useEffect, useRef, useState } from 'react';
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
import { evaluateXiDachHand, summarizeXiDachRound } from '@shared/games';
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

interface XiDachGameProps {
  room: RoomPublicState;
  myPlayerId: string;
  onNotify: (msg: string, isError?: boolean) => void;
}

const BET_PRESETS = [0, 5, 10, 20, 50, 100];
const SQUEEZE_PREF_KEY = 'hoixuan_xidach_squeeze';

function readSqueezePref(): boolean {
  try {
    const raw = localStorage.getItem(SQUEEZE_PREF_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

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

  const [squeezeMode, setSqueezeMode] = useState<boolean>(readSqueezePref);
  const [myRevealedCount, setMyRevealedCount] = useState<number>(0);
  const [dealerRevealedCount, setDealerRevealedCount] = useState<number>(0);

  const prevPhaseRef = useRef(xd.phase);
  const announcedNguLinhRef = useRef(false);
  const lastMySfxKeyRef = useRef<string>('');
  const lastDealerSfxKeyRef = useRef<string>('');

  useEffect(() => {
    preloadCardSfx();
  }, []);

  const toggleSqueezeMode = () => {
    setSqueezeMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SQUEEZE_PREF_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    if (xd.phase === 'betting') {
      announcedNguLinhRef.current = false;
      lastMySfxKeyRef.current = '';
      lastDealerSfxKeyRef.current = '';
      setMyRevealedCount(0);
      setDealerRevealedCount(0);
    }
  }, [xd.phase, xd.roundNumber]);

  const effectiveMyRevealed =
    !myHand
      ? 0
      : !squeezeMode || xd.phase === 'settled' || Boolean(myHand.outcome)
        ? myHand.cards.length
        : Math.min(myRevealedCount, myHand.cards.length);

  const myUnpeeledCards = myHand ? myHand.cards.slice(effectiveMyRevealed) : [];
  const myVisibleCards = myHand ? myHand.cards.slice(0, effectiveMyRevealed) : [];
  const myIsSqueezing = myUnpeeledCards.length > 0;

  const effectiveDealerRevealed =
    !isDealer || !squeezeMode || xd.phase === 'settled' || xd.dealerRevealed
      ? xd.dealerCards.length
      : Math.min(dealerRevealedCount, xd.dealerCards.length);

  const dealerUnpeeledCards = isDealer
    ? xd.dealerCards.slice(effectiveDealerRevealed)
    : [];
  const dealerVisibleCards = isDealer
    ? xd.dealerCards.slice(0, effectiveDealerRevealed)
    : xd.dealerCards;
  const dealerIsSqueezing = isDealer && dealerUnpeeledCards.length > 0;

  // Partial score while squeezing so we never spoil newly drawn cards before peeling!
  const displayedMyEval =
    myIsSqueezing
      ? myVisibleCards.length >= 2
        ? evaluateXiDachHand(myVisibleCards, false, room.houseRules)
        : undefined
      : myHand?.evalInfo;

  const displayedDealerEval =
    dealerIsSqueezing
      ? dealerVisibleCards.length >= 2
        ? evaluateXiDachHand(dealerVisibleCards, true, room.houseRules)
        : undefined
      : xd.dealerEval;

  useEffect(() => {
    if (
      !announcedNguLinhRef.current &&
      !myIsSqueezing &&
      myHand?.evalInfo?.category === 'ngu_linh'
    ) {
      announcedNguLinhRef.current = true;
      speakGameCueGroup('xidach-ngulinh', xd.roundNumber);
    }
  }, [myHand?.evalInfo?.category, myIsSqueezing, xd.roundNumber]);

  // Trigger celebratory or funny Quắc SFX the moment player finishes squeezing a hand!
  useEffect(() => {
    if (!myHand || myIsSqueezing || !myHand.evalInfo || xd.phase === 'betting') return;
    const key = `${xd.roundNumber}-${myHand.cards.length}-${myHand.evalInfo.category}`;
    if (lastMySfxKeyRef.current === key) return;
    lastMySfxKeyRef.current = key;
    const cat = myHand.evalInfo.category;
    if (cat === 'xi_bang' || cat === 'xi_dach' || cat === 'ngu_linh') {
      playBigHandFanfare();
    } else if (cat === 'quac' || cat === 'quac_nang') {
      playCardBust();
    }
  }, [myHand, myIsSqueezing, xd.phase, xd.roundNumber]);

  useEffect(() => {
    if (!isDealer || dealerIsSqueezing || !xd.dealerEval || xd.phase === 'betting') return;
    const key = `${xd.roundNumber}-${xd.dealerCards.length}-${xd.dealerEval.category}`;
    if (lastDealerSfxKeyRef.current === key) return;
    lastDealerSfxKeyRef.current = key;
    const cat = xd.dealerEval.category;
    if (cat === 'xi_bang' || cat === 'xi_dach' || cat === 'ngu_linh') {
      playBigHandFanfare();
    } else if (cat === 'quac' || cat === 'quac_nang') {
      playCardBust();
    }
  }, [isDealer, dealerIsSqueezing, xd.dealerEval, xd.dealerCards.length, xd.phase, xd.roundNumber]);

  useEffect(() => {
    if (prevPhaseRef.current !== xd.phase) {
      if (xd.phase === 'players_turn') {
        playCardShuffle();
        const hasInstant = Object.values(xd.hands).some((h) => h.status === 'instant');
        speakGameCueGroup(hasInstant ? 'xidach-instant' : 'xidach-deal', xd.roundNumber);
      }
      if (xd.phase === 'settled') {
        const summary = summarizeXiDachRound(xd.hands, xd.dealerEval);

        if (isDealer) {
          if (summary.dealerNet > 0) {
            if (summary.outcome === 'dealer_sweep' && summary.totalHands >= 2) {
              playBigHandFanfare();
            } else {
              playWinFanfare();
            }
          } else if (summary.dealerNet < 0) {
            playCardBust();
          } else {
            playCardFan();
          }
        } else {
          const myWin = myHand?.outcome === 'win';
          const myLost = myHand?.outcome === 'lose';
          if (myWin && (myHand?.evalInfo?.multiplier ?? 1) > 1) playBigHandFanfare();
          else if (myWin) playWinFanfare();
          else if (
            myLost &&
            (myHand?.evalInfo?.category === 'quac' ||
              myHand?.evalInfo?.category === 'quac_nang')
          ) {
            playCardBust();
          } else {
            playCardFan();
          }
        }

        const topWinnerName = summary.topWinnerId
          ? room.players.find((p) => p.id === summary.topWinnerId)?.name ?? ''
          : '';
        speakAnnouncement(room.code, 'xidach_settle', {
          dealer: dealer?.name ?? 'Nhà Cái',
          dealerLabel: xd.dealerEval?.label ?? '',
          outcome: summary.outcome,
          busted: summary.dealerBusted,
          dealerNet: summary.dealerNet,
          dealerWins: summary.dealerWins,
          playerWins: summary.playerWins,
          pushes: summary.pushes,
          winner: topWinnerName || undefined,
          delta: summary.topWinnerDelta,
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
    isDealer,
    myHand?.outcome,
    myHand?.evalInfo?.multiplier,
    myHand?.evalInfo?.category,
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

  const pendingPlayersNames =
    xd.phase === 'players_turn'
      ? Object.entries(xd.hands)
          .filter(([, h]) => h.status === 'playing')
          .map(([pid]) => room.players.find((p) => p.id === pid)?.name ?? 'Người chơi')
      : [];

  const settledSummary =
    xd.phase === 'settled' ? summarizeXiDachRound(xd.hands, xd.dealerEval) : null;

  const dealerTallyParts: string[] = [];
  if (settledSummary) {
    if (settledSummary.dealerWins > 0) dealerTallyParts.push(`Thắng ${settledSummary.dealerWins}`);
    if (settledSummary.pushes > 0) dealerTallyParts.push(`Hoà ${settledSummary.pushes}`);
    if (settledSummary.playerWins > 0) dealerTallyParts.push(`Thua ${settledSummary.playerWins}`);
  }

  const dealerCanCheck =
    xd.phase === 'dealer_turn' &&
    isDealer &&
    !dealerIsSqueezing &&
    (xd.dealerEval?.score ?? 0) >= 15 &&
    xd.dealerEval?.category !== 'quac' &&
    xd.dealerEval?.category !== 'quac_nang';

  return (
    <div className="game-split-cards pb-6">
      {/* LEFT / TOP: Rich Dong Ho Crimson Lacquer Card Table (Dealer + My Hand) */}
      <div className="space-y-3 ls-sticky">
        <div className="tet-felt p-3.5 sm:p-5 space-y-3.5">
          {/* Header Row on Felt */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFBF0] whitespace-nowrap">
                Xì Dách · Ván {xd.roundNumber}
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleSqueezeMode}
                  className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold border transition-colors ${
                    squeezeMode
                      ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
                      : 'bg-black/25 text-[#F5E2B3] border-white/25'
                  }`}
                  title="Bật chế độ kéo từng lá bài chồng lên nhau để nặn từ từ giống ngoài đời"
                >
                  {squeezeMode ? 'Nặn bài: Bật' : 'Mở thẳng'}
                </button>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFFBF0]/18 text-[#FFFBF0] border border-[#E4AE3B]/50">
                  {xd.phase === 'betting'
                    ? 'Đặt cược'
                    : xd.phase === 'players_turn'
                      ? 'Lượt nhà con'
                      : xd.phase === 'dealer_turn'
                        ? 'Lượt Nhà Cái'
                        : 'Đã khui bài'}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#F5E2B3]/90 ls-compact-hide">
              Xì Bàng x{room.houseRules?.xiBangMultiplier ?? 2} · Xì Dách / Ngũ Linh x2 ·{' '}
              {room.houseRules?.xiDachHeavyBustPenalty
                ? 'Quắc >27 bị đền'
                : 'Cùng Quắc Hoà'}
            </p>
          </div>

          {/* House Rules Quick Strip (Host editable during betting) */}
          {xd.phase === 'betting' && isHost && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-black/20 border border-[#E4AE3B]/30 px-2.5 py-2">
              <span className="text-[10px] font-bold text-[#F5E2B3]">Luật sòng:</span>
              <button
                type="button"
                onClick={() =>
                  runAction('set_house_rules', {
                    xiBangMultiplier: room.houseRules?.xiBangMultiplier === 3 ? 2 : 3,
                  })
                }
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  room.houseRules?.xiBangMultiplier === 3
                    ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
                    : 'bg-black/25 text-[#F5E2B3] border-white/20'
                }`}
              >
                Xì Bàng: x{room.houseRules?.xiBangMultiplier ?? 2}
              </button>
              <button
                type="button"
                onClick={() =>
                  runAction('set_house_rules', {
                    xiDachHeavyBustPenalty: !room.houseRules?.xiDachHeavyBustPenalty,
                  })
                }
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  room.houseRules?.xiDachHeavyBustPenalty
                    ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
                    : 'bg-black/25 text-[#F5E2B3] border-white/20'
                }`}
              >
                Quắc &gt;27: {room.houseRules?.xiDachHeavyBustPenalty ? 'Bị đền' : 'Hoà'}
              </button>
            </div>
          )}

          {/* Live "Who is holding the turn" banner */}
          {pendingPlayersNames.length > 0 && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF4D6]/95 border border-[#C68616] text-[11px] font-bold text-[#7A4B08]">
              <AlertTriangle className="w-3.5 h-3.5 text-[#B8221A] shrink-0" />
              <span className="truncate">
                Đang chờ rút/dằn: {pendingPlayersNames.join(', ')}
              </span>
            </div>
          )}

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
              {displayedDealerEval ? (
                <span
                  className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full num shrink-0 ${
                    displayedDealerEval.category === 'quac' ||
                    displayedDealerEval.category === 'quac_nang'
                      ? 'bg-[#B8221A] text-[#FFFBF0] border border-white/30'
                      : 'bg-[#E4AE3B] text-[#23140D]'
                  }`}
                >
                  {displayedDealerEval.label}
                  {dealerIsSqueezing ? ' + ?' : ''}
                </span>
              ) : dealerIsSqueezing ? (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-black/30 text-[#E4AE3B] border border-[#E4AE3B]/50 shrink-0">
                  Đang nặn bài...
                </span>
              ) : null}
            </div>

            {xd.phase === 'betting' ? (
              <p className="text-xs text-[#F5E2B3]/85 py-1">
                Chờ các nhà con chọn mức cược xong rồi Nhà Cái bấm Chia Bài.
              </p>
            ) : dealerIsSqueezing ? (
              <div className="space-y-2">
                {dealerVisibleCards.length > 0 && (
                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    {dealerVisibleCards.map((card) => (
                      <PlayingCard key={card.id} card={card} size="sm" />
                    ))}
                  </div>
                )}
                <CardSqueezeDeck
                  remainingCards={dealerUnpeeledCards}
                  label={
                    dealerVisibleCards.length < 2
                      ? `Nhà Cái nặn bài mở màn (${dealerVisibleCards.length + 1}/2)`
                      : `Nhà Cái nặn lá vừa rút (#${dealerVisibleCards.length + 1})`
                  }
                  onRevealNext={() => setDealerRevealedCount((c) => c + 1)}
                  onRevealAll={() => setDealerRevealedCount(xd.dealerCards.length)}
                />
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                {dealerVisibleCards.map((card) => (
                  <PlayingCard key={card.id} card={card} size="sm" />
                ))}
                {Array.from({ length: xd.dealerHiddenCount }).map((_, idx) => (
                  <PlayingCard key={`dh-${idx}`} faceDown size="sm" />
                ))}
              </div>
            )}

            {/* Clear Dealer Round Result Summary on Settle */}
            {settledSummary && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/30 border border-[#E4AE3B]/30 px-2.5 py-1.5">
                <span className="text-[11px] font-semibold text-[#F5E2B3]">
                  Kết quả Cái:{' '}
                  <strong className="text-[#FFFBF0]">
                    {settledSummary.outcome === 'all_push'
                      ? 'Cả bàn Hoà'
                      : dealerTallyParts.join(' · ')}
                  </strong>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-extrabold num ${
                    settledSummary.dealerNet > 0
                      ? 'bg-[#1B6B45] text-[#FFFBF0]'
                      : settledSummary.dealerNet < 0
                        ? 'bg-[#B8221A] text-[#FFFBF0]'
                        : 'bg-white/20 text-[#FFFBF0]'
                  }`}
                >
                  {settledSummary.dealerNet > 0
                    ? `Lời ${formatPoints(settledSummary.dealerNet)}đ`
                    : settledSummary.dealerNet < 0
                      ? `Lỗ ${formatPoints(settledSummary.dealerNet)}đ`
                      : 'Hoà (0đ)'}
                </span>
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

                {xd.phase === 'dealer_turn' && !dealerIsSqueezing && (
                  <>
                    <button
                      type="button"
                      disabled={xd.dealerCards.length >= 5}
                      onClick={() => {
                        if (!squeezeMode) playCardFlip();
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
                  {myIsSqueezing ? (
                    <div className="space-y-2">
                      {myVisibleCards.length > 0 && (
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {myVisibleCards.map((card) => (
                            <PlayingCard key={card.id} card={card} size="sm" />
                          ))}
                        </div>
                      )}
                      <CardSqueezeDeck
                        remainingCards={myUnpeeledCards}
                        label={
                          myVisibleCards.length < 2
                            ? `Nặn bài mở màn (${myVisibleCards.length + 1}/2) — kéo từ từ ra!`
                            : `Nặn lá vừa rút (#${myVisibleCards.length + 1})!`
                        }
                        onRevealNext={() => setMyRevealedCount((c) => c + 1)}
                        onRevealAll={() => setMyRevealedCount(myHand.cards.length)}
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-2 flex-wrap py-1">
                      {myVisibleCards.map((card) => (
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
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {displayedMyEval ? (
                      <span
                        className={`px-3 py-0.5 rounded-full text-xs sm:text-sm font-extrabold num ${
                          displayedMyEval.category === 'quac' ||
                          displayedMyEval.category === 'quac_nang'
                            ? 'bg-[#B8221A] text-[#FFFBF0] border border-white/30'
                            : 'bg-[#E4AE3B] text-[#23140D]'
                        }`}
                      >
                        {displayedMyEval.label}
                        {myIsSqueezing ? ' · Đang nặn...' : ''}
                      </span>
                    ) : myIsSqueezing ? (
                      <span className="px-3 py-0.5 rounded-full text-xs font-bold bg-black/30 text-[#E4AE3B] border border-[#E4AE3B]/50">
                        Hồi hộp quá — kéo nhẹ lá úp để soi bài!
                      </span>
                    ) : null}
                    {!myIsSqueezing && myHand.outcome && (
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

                  {!myIsSqueezing && myHand.reason && (
                    <p className="text-[11px] text-center text-[#F5E2B3]">
                      {myHand.reason}
                    </p>
                  )}

                  {xd.phase === 'players_turn' &&
                    myHand.status === 'playing' &&
                    !myIsSqueezing &&
                    myHand.evalInfo?.category === 'non' && (
                      <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#F5E2B3]">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#E4AE3B]" />
                        Dưới 16 điểm — nên Rút thêm tránh Dằn non!
                      </div>
                    )}

                  {xd.phase === 'players_turn' &&
                    myHand.status === 'playing' &&
                    !myIsSqueezing && (
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={myHand.cards.length >= 5}
                          onClick={() => {
                            if (!squeezeMode) playCardFlip();
                            runAction('xidach_hit');
                          }}
                          className="btn-gold inline-flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs sm:text-sm font-extrabold"
                        >
                          <PlusSquare className="w-4 h-4" />
                          Rút Bài ({myHand.cards.length}/5)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playCardSlap();
                            runAction('xidach_stand');
                          }}
                          className="btn-indigo inline-flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs sm:text-sm font-bold"
                        >
                          <Hand className="w-4 h-4" />
                          Dằn Bài
                        </button>
                      </div>
                    )}

                  {xd.phase === 'players_turn' &&
                    myHand.status !== 'playing' &&
                    !myIsSqueezing && (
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
