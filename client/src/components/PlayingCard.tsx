import React from 'react';
import type { Card, Suit } from '@shared/types';

export function SuitIcon({ suit, className }: { suit: Suit; className?: string }) {
  switch (suit) {
    case 'hearts':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
      );
    case 'diamonds':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2L20.5 12 12 22 3.5 12 12 2z" />
        </svg>
      );
    case 'spades':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2C9 6.5 3.5 10 3.5 14.2c0 2.7 2.1 4.6 4.6 4.6 1.4 0 2.5-.6 3.2-1.5-.2 1.8-.9 3.1-2.3 4.2h6c-1.4-1.1-2.1-2.4-2.3-4.2.7.9 1.8 1.5 3.2 1.5 2.5 0 4.6-1.9 4.6-4.6C20.5 10 15 6.5 12 2z" />
        </svg>
      );
    case 'clubs':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <circle cx="12" cy="7.2" r="4.1" />
          <circle cx="7.4" cy="13.4" r="4.1" />
          <circle cx="16.6" cy="13.4" r="4.1" />
          <path d="M10.4 15.5h3.2c0 2.6.8 4.4 2.3 5.7H8.1c1.5-1.3 2.3-3.1 2.3-5.7z" />
        </svg>
      );
  }
}

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  onClick?: () => void;
  interactiveHint?: string;
  highlight?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayingCardProps['size']>, string> = {
  xs: 'w-10 h-14 rounded-md text-xs',
  sm: 'w-14 h-20 rounded-lg text-sm',
  md: 'w-20 h-28 rounded-xl text-base',
  lg: 'w-24 h-36 sm:w-28 sm:h-40 rounded-xl text-lg',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  onClick,
  interactiveHint,
  highlight = false,
  className = '',
}) => {
  const sizeCls = SIZE_CLASSES[size];

  if (faceDown || !card) {
    const Wrapper = onClick ? 'button' : 'div';
    return (
      <Wrapper
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        className={`relative shrink-0 overflow-hidden select-none border border-[#8C1712]/50 shadow-[0_4px_12px_rgba(35,20,13,0.18)] bg-[#A91F18] ${sizeCls} ${
          onClick
            ? 'cursor-pointer hover:-translate-y-1 active:scale-95 transition-transform ring-2 ring-[#E4AE3B]/70'
            : ''
        } ${className}`}
        aria-label={interactiveHint || 'Lá bài úp'}
      >
        <img
          src="/art/card-back.jpg"
          alt="Mặt lưng bài Đông Hồ"
          className="w-full h-full object-cover"
          draggable={false}
        />
        {interactiveHint && (
          <span className="absolute inset-x-1 bottom-1.5 rounded bg-[#23140D]/85 px-1 py-0.5 text-[10px] font-semibold text-[#FFFBF0] text-center leading-tight">
            {interactiveHint}
          </span>
        )}
      </Wrapper>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const colorClass = isRed ? 'text-[#B8221A]' : 'text-[#23140D]';
  const cornerSuitSize =
    size === 'xs' ? 'w-2.5 h-2.5' : size === 'sm' ? 'w-3 h-3' : size === 'md' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const centerSuitSize =
    size === 'xs' ? 'w-4 h-4' : size === 'sm' ? 'w-6 h-6' : size === 'md' ? 'w-9 h-9' : 'w-11 h-11';

  return (
    <div
      className={`animate-card-reveal relative shrink-0 flex flex-col justify-between bg-[#FFFDF7] border select-none ${
        highlight
          ? 'border-[#C68616] ring-2 ring-[#E4AE3B] shadow-[0_6px_16px_rgba(198,134,22,0.28)]'
          : 'border-[#D2BFA0] shadow-[0_4px_12px_rgba(35,20,13,0.14)]'
      } ${sizeCls} ${colorClass} p-1.5 ${className}`}
    >
      {/* Top-left rank & suit */}
      <div className="flex flex-col items-center self-start leading-none">
        <span className="font-bold num tracking-tight">{card.rank}</span>
        <SuitIcon suit={card.suit} className={`${cornerSuitSize} mt-0.5`} />
      </div>

      {/* Center crisp emblem */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <SuitIcon suit={card.suit} className={`${centerSuitSize} opacity-90`} />
      </div>

      {/* Bottom-right inverted rank & suit */}
      {size !== 'xs' && (
        <div className="flex flex-col items-center self-end leading-none rotate-180">
          <span className="font-bold num tracking-tight">{card.rank}</span>
          <SuitIcon suit={card.suit} className={`${cornerSuitSize} mt-0.5`} />
        </div>
      )}
    </div>
  );
};
