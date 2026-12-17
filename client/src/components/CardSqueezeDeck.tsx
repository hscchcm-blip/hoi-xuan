import React, { useEffect, useRef, useState } from 'react';
import { Crown, Eye, EyeOff, Hand, Sparkles } from 'lucide-react';
import type { Card, Rank } from '@shared/types';
import { SuitIcon } from './PlayingCard';
import { playCardFlip, playCardSlide } from '../lib/sound';

interface CardSqueezeDeckProps {
  /** Cards still stacked & waiting to be squeezed (index 0 is the next card to reveal) */
  remainingCards: Card[];
  /** Optional header caption, e.g. "Nặn lá 2/3" or "Nặn lá vừa rút (#3)" */
  label?: string;
  /** Called once the user drags past the reveal threshold (or taps quick-reveal) */
  onRevealNext: () => void;
  /** Optional 1-tap reveal all remaining cards */
  onRevealAll?: () => void;
}

type PipCoord = [number, number, boolean?];

/** Traditional Bicycle / Vietnamese Western playing card pip coordinates (x%, y%, inverted?) */
const PIP_LAYOUTS: Partial<Record<Rank, PipCoord[]>> = {
  '2': [
    [50, 20],
    [50, 80, true],
  ],
  '3': [
    [50, 19],
    [50, 50],
    [50, 81, true],
  ],
  '4': [
    [32, 20],
    [68, 20],
    [32, 80, true],
    [68, 80, true],
  ],
  '5': [
    [32, 20],
    [68, 20],
    [50, 50],
    [32, 80, true],
    [68, 80, true],
  ],
  '6': [
    [32, 19],
    [68, 19],
    [32, 50],
    [68, 50],
    [32, 81, true],
    [68, 81, true],
  ],
  '7': [
    [32, 19],
    [68, 19],
    [50, 34],
    [32, 50],
    [68, 50],
    [32, 81, true],
    [68, 81, true],
  ],
  '8': [
    [32, 19],
    [68, 19],
    [50, 34],
    [32, 50],
    [68, 50],
    [50, 66, true],
    [32, 81, true],
    [68, 81, true],
  ],
  '9': [
    [32, 17],
    [68, 17],
    [32, 39],
    [68, 39],
    [50, 50],
    [32, 61, true],
    [68, 61, true],
    [32, 83, true],
    [68, 83, true],
  ],
  '10': [
    [32, 17],
    [68, 17],
    [50, 28],
    [32, 39],
    [68, 39],
    [32, 61, true],
    [68, 61, true],
    [50, 72, true],
    [32, 83, true],
    [68, 83, true],
  ],
};

const COURT_TITLES: Partial<Record<Rank, string>> = {
  J: 'Bồi',
  Q: 'Đầm',
  K: 'Già',
};

const DetailedCardFace: React.FC<{
  card: Card;
  hideCorners: boolean;
}> = ({ card, hideCorners }) => {
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const colorClass = isRed ? 'text-[#B8221A]' : 'text-[#23140D]';
  const pips = PIP_LAYOUTS[card.rank];
  const isCourt = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';
  const isAce = card.rank === 'A';

  return (
    <div
      className={`relative w-full h-full rounded-2xl bg-[#FFFDF7] border-2 border-[#D2BFA0] shadow-[0_8px_22px_rgba(20,10,6,0.34)] select-none overflow-hidden ${colorClass}`}
    >
      {/* Subtle paper inner trim */}
      <div className="pointer-events-none absolute inset-[5px] rounded-xl border border-[#E6D8BE]/80" />

      {/* Top-left Corner Rank & Suit */}
      <div
        className={`absolute top-2 left-2.5 flex flex-col items-center leading-none transition-opacity duration-200 ${
          hideCorners ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="font-extrabold text-xl sm:text-2xl num tracking-tighter">
          {card.rank}
        </span>
        <SuitIcon suit={card.suit} className="w-4 h-4 mt-0.5" />
      </div>

      {/* Bottom-right Inverted Corner Rank & Suit */}
      <div
        className={`absolute bottom-2 right-2.5 flex flex-col items-center leading-none rotate-180 transition-opacity duration-200 ${
          hideCorners ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="font-extrabold text-xl sm:text-2xl num tracking-tighter">
          {card.rank}
        </span>
        <SuitIcon suit={card.suit} className="w-4 h-4 mt-0.5" />
      </div>

      {/* Center Authentic Pip Pattern / Royal Court Frame / Ace Medallion */}
      {isAce && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-24 h-24 rounded-full border-2 border-[#C68616]/45 bg-[#FAF3E3]/55 flex items-center justify-center shadow-inner">
            <SuitIcon suit={card.suit} className="w-16 h-16 drop-shadow-xs" />
          </div>
        </div>
      )}

      {pips && (
        <div className="absolute inset-x-3 inset-y-4 pointer-events-none">
          {pips.map(([x, y, flip], idx) => (
            <div
              key={idx}
              style={{ left: `${x}%`, top: `${y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                flip ? 'rotate-180' : ''
              }`}
            >
              <SuitIcon
                suit={card.suit}
                className={
                  pips.length >= 9
                    ? 'w-5 h-5 sm:w-6 sm:h-6'
                    : pips.length >= 6
                      ? 'w-6 h-6 sm:w-7 sm:h-7'
                      : 'w-7 h-7 sm:w-8 sm:h-8'
                }
              />
            </div>
          ))}
        </div>
      )}

      {isCourt && (
        <div className="absolute inset-x-6 inset-y-7 rounded-xl border-2 border-[#C68616] bg-gradient-to-b from-[#FAF0D7] via-[#FFFDF7] to-[#F5E4BE] flex flex-col items-center justify-center gap-1.5 pointer-events-none shadow-inner">
          <div className="flex items-center gap-1 text-[#C68616]">
            <Crown className="w-5 h-5" />
          </div>
          <span className="font-display text-5xl sm:text-6xl font-extrabold leading-none">
            {card.rank}
          </span>
          <div className="flex items-center gap-1">
            <SuitIcon suit={card.suit} className="w-4 h-4" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest opacity-80">
              {COURT_TITLES[card.rank]}
            </span>
            <SuitIcon suit={card.suit} className="w-4 h-4" />
          </div>
        </div>
      )}
    </div>
  );
};

export const CardSqueezeDeck: React.FC<CardSqueezeDeckProps> = ({
  remainingCards,
  label,
  onRevealNext,
  onRevealAll,
}) => {
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [flyingOff, setFlyingOff] = useState<{ cardId: string; x: number; y: number } | null>(
    null
  );
  const [hideCornersMode, setHideCornersMode] = useState(false);
  const [hasDraggedOnce, setHasDraggedOnce] = useState(false);

  const dragStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    pointerId: number;
  } | null>(null);
  const cardBoxRef = useRef<HTMLDivElement | null>(null);
  const revealTimeoutRef = useRef<number | null>(null);

  const currentCard = remainingCards[0];

  // Reset cover position cleanly whenever the active card changes
  useEffect(() => {
    setDrag({ x: 0, y: 0, active: false });
    setFlyingOff(null);
    dragStartRef.current = null;
    if (revealTimeoutRef.current !== null) {
      window.clearTimeout(revealTimeoutRef.current);
      revealTimeoutRef.current = null;
    }
  }, [currentCard?.id]);

  useEffect(() => {
    return () => {
      if (revealTimeoutRef.current !== null) {
        window.clearTimeout(revealTimeoutRef.current);
      }
    };
  }, []);

  if (!currentCard) return null;

  const isFlyingThisCard = Boolean(flyingOff && flyingOff.cardId === currentCard.id);

  const triggerAnimatedReveal = (vx = 180, vy = -40) => {
    if (isFlyingThisCard) return;
    playCardFlip();
    try {
      navigator.vibrate?.(18);
    } catch {
      // ignore if vibration API unavailable
    }
    setDrag({ x: 0, y: 0, active: false });
    setFlyingOff({ cardId: currentCard.id, x: vx, y: vy });
    revealTimeoutRef.current = window.setTimeout(() => {
      revealTimeoutRef.current = null;
      onRevealNext();
    }, 210);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isFlyingThisCard) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      pointerId: e.pointerId,
    };
    setHasDraggedOnce(true);
    setDrag({ x: 0, y: 0, active: true });
    playCardSlide();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || isFlyingThisCard) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setDrag({ x: dx, y: dy, active: true });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || isFlyingThisCard) return;
    dragStartRef.current = null;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(16, performance.now() - start.time);
    const dist = Math.hypot(dx, dy);
    const velocity = dist / dt; // px/ms

    const box = cardBoxRef.current?.getBoundingClientRect();
    const w = box?.width || 160;
    const h = box?.height || 228;
    const ratio = Math.max(Math.abs(dx) / (w * 0.56), Math.abs(dy) / (h * 0.5));

    if (ratio >= 0.85 || (dist >= 36 && velocity >= 0.65)) {
      const mag = Math.max(1, dist);
      const flyX = (dx / mag) * 260;
      const flyY = (dy / mag) * 260;
      triggerAnimatedReveal(flyX, flyY);
    } else {
      // Elastic spring-back so player can tease / peek from another edge!
      setDrag({ x: 0, y: 0, active: false });
    }
  };

  const boxW = 160;
  const boxH = 228;
  const progress = Math.min(
    1,
    Math.max(Math.abs(drag.x) / (boxW * 0.56), Math.abs(drag.y) / (boxH * 0.5))
  );
  const coverX = isFlyingThisCard && flyingOff ? flyingOff.x : drag.x;
  const coverY = isFlyingThisCard && flyingOff ? flyingOff.y : drag.y;
  const coverRot = Math.max(-18, Math.min(18, coverX * 0.08));
  const hideCornersNow = hideCornersMode && !isFlyingThisCard && progress < 0.72;

  const extraStackLayers = Math.min(2, remainingCards.length - 1);

  return (
    <div className="flex flex-col items-center gap-2.5 py-1">
      {label && (
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#F5E2B3]">
          <Hand className="w-3.5 h-3.5 text-[#E4AE3B]" />
          <span>{label}</span>
          {remainingCards.length > 1 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#E4AE3B]/20 border border-[#E4AE3B]/50 text-[10px] text-[#E4AE3B] num">
              Còn {remainingCards.length} lá chồng
            </span>
          )}
        </div>
      )}

      {/* Interactive Stacked Squeeze Stage */}
      <div className="relative py-2 px-6 flex items-center justify-center">
        {/* Stacked card thickness layers underneath (visual stack of unpeeled cards) */}
        {Array.from({ length: extraStackLayers }).map((_, idx) => {
          const depth = extraStackLayers - idx;
          return (
            <div
              key={depth}
              aria-hidden="true"
              style={{
                transform: `translate(${depth * 5}px, ${depth * 5}px) rotate(${depth * 1.8}deg)`,
              }}
              className="pointer-events-none absolute w-[152px] h-[218px] sm:w-[168px] sm:h-[240px] rounded-2xl overflow-hidden border border-[#8C1712]/60 bg-[#8C1712] shadow-md opacity-90"
            >
              <img
                src="/art/card-back.jpg"
                alt=""
                className="w-full h-full object-cover brightness-90"
                draggable={false}
              />
            </div>
          );
        })}

        {/* Active Card Container */}
        <div
          ref={cardBoxRef}
          className={`relative w-[152px] h-[218px] sm:w-[168px] sm:h-[240px] rounded-2xl transition-shadow ${
            progress > 0.7
              ? 'ring-3 ring-[#E4AE3B] shadow-[0_0_24px_rgba(228,174,59,0.45)]'
              : ''
          }`}
        >
          {/* Face-up Real Card Underneath (uncovered millimeter-by-millimeter!) */}
          <DetailedCardFace card={currentCard} hideCorners={hideCornersNow} />

          {/* Draggable Dong Ho Card Back Cover Directly On Top (key resets instantly per card with zero flash!) */}
          <div
            key={currentCard.id}
            role="slider"
            tabIndex={0}
            aria-label="Kéo lá bài úp để nặn bài từ từ"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                triggerAnimatedReveal();
              }
            }}
            style={{
              transform: `translate3d(${coverX}px, ${coverY}px, 0) rotate(${coverRot}deg)`,
              opacity: isFlyingThisCard ? 0 : 1,
              transition: drag.active
                ? 'none'
                : isFlyingThisCard
                  ? 'transform 200ms ease-out, opacity 190ms ease-out'
                  : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
              boxShadow: drag.active
                ? '0 18px 34px rgba(18, 8, 4, 0.5)'
                : '0 6px 16px rgba(18, 8, 4, 0.35)',
            }}
            className="absolute inset-0 rounded-2xl overflow-hidden border-2 border-[#E4AE3B]/80 bg-[#A91F18] touch-none select-none cursor-grab active:cursor-grabbing will-change-transform"
          >
            <img
              src="/art/card-back.jpg"
              alt="Lá bài úp — kéo để nặn"
              className="w-full h-full object-cover pointer-events-none"
              draggable={false}
            />

            {/* Subtle top/bottom swipe cue before first drag */}
            {!drag.active && !isFlyingThisCard && (
              <div className="pointer-events-none absolute inset-x-2 bottom-2.5 flex flex-col items-center gap-1">
                <span className="px-2.5 py-1 rounded-full bg-[#23140D]/88 border border-[#E4AE3B]/70 text-[10px] sm:text-[11px] font-bold text-[#FFFBF0] shadow-md backdrop-blur-xs">
                  {hasDraggedOnce ? 'Kéo tiếp để lật!' : 'Giữ & kéo từ từ để nặn'}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Controls below the Squeeze Deck */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          type="button"
          onClick={() => setHideCornersMode((v) => !v)}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
            hideCornersMode
              ? 'bg-[#E4AE3B] text-[#23140D] border-[#FFFBF0]'
              : 'bg-black/25 text-[#F5E2B3] border-white/20 hover:border-[#E4AE3B]/60'
          }`}
          title="Che số ở 2 góc khi đang kéo để tự đếm chân bài giống ngoài đời!"
        >
          {hideCornersMode ? (
            <EyeOff className="w-3.5 h-3.5" />
          ) : (
            <Eye className="w-3.5 h-3.5" />
          )}
          Soi chân bài
        </button>

        <button
          type="button"
          onClick={() => triggerAnimatedReveal(190, -30)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white/15 hover:bg-white/25 text-[#FFFBF0] border border-white/25"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#E4AE3B]" />
          Lật lá này
        </button>

        {onRevealAll && remainingCards.length > 1 && (
          <button
            type="button"
            onClick={onRevealAll}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-black/25 hover:bg-black/35 text-[#F5E2B3] border border-white/20"
          >
            Mở hết
          </button>
        )}
      </div>
    </div>
  );
};
