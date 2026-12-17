import React, { useEffect, useRef, useState } from 'react';
import type { BauCuaMascot } from '@shared/types';
import { BAU_CUA_MASCOTS } from '@shared/games';
import { playCardSlide } from '../lib/sound';

interface BauCuaBowlPeekProps {
  dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot];
  roundNumber: number;
  onReveal: () => void;
}

/**
 * Tactile "Hé Bát" (slow bowl-lid drag peek) for Bầu Cua Nhà Cái / Chủ Phòng:
 * Slide the ceramic bowl lid in any direction to peek at the 3 dice underneath;
 * let go early to spring the lid back and tease the table, or drag past ~55% to reveal!
 */
export const BauCuaBowlPeek: React.FC<BauCuaBowlPeekProps> = ({
  dice,
  roundNumber,
  onReveal,
}) => {
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [flyingOff, setFlyingOff] = useState<{ x: number; y: number } | null>(null);
  const [hasDragged, setHasDragged] = useState(false);

  const startRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lidRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setDrag({ x: 0, y: 0, active: false });
    setFlyingOff(null);
    startRef.current = null;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [roundNumber]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const triggerReveal = (fx = 160, fy = -110) => {
    if (flyingOff) return;
    try {
      navigator.vibrate?.(20);
    } catch {
      // ignore
    }
    setDrag({ x: 0, y: 0, active: false });
    setFlyingOff({ x: fx, y: fy });
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      onReveal();
    }, 200);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (flyingOff) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
    setHasDragged(true);
    setDrag({ x: 0, y: 0, active: true });
    playCardSlide();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current || flyingOff) return;
    setDrag({
      x: e.clientX - startRef.current.x,
      y: e.clientY - startRef.current.y,
      active: true,
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start || flyingOff) return;
    startRef.current = null;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(16, performance.now() - start.time);
    const dist = Math.hypot(dx, dy);
    const velocity = dist / dt;

    const lidSize = lidRef.current?.getBoundingClientRect().width || 144;
    const ratio = dist / (lidSize * 0.68);

    if (ratio >= 0.85 || (dist >= 38 && velocity >= 0.65)) {
      const mag = Math.max(1, dist);
      triggerReveal((dx / mag) * 230, (dy / mag) * 230);
    } else {
      setDrag({ x: 0, y: 0, active: false });
    }
  };

  const dist = Math.hypot(drag.x, drag.y);
  const progress = Math.min(1, dist / 98);
  const tx = flyingOff ? flyingOff.x : drag.x;
  const ty = flyingOff ? flyingOff.y : drag.y;
  const rot = Math.max(-18, Math.min(18, tx * 0.1));

  return (
    <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
      {/* Ceramic Dish underneath */}
      <img
        src="/art/baucua-dish.jpg"
        alt="Đĩa gốm Bát Tràng"
        className="absolute inset-0 w-full h-full object-contain rounded-full art-blend pointer-events-none"
        draggable={false}
      />

      {/* 3 Hidden Dice inside the dish — uncovered millimeter by millimeter as bowl slides! */}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-1.5 w-32 sm:w-40 pointer-events-none">
        {dice.map((d, idx) => {
          const info = BAU_CUA_MASCOTS.find((m) => m.id === d)!;
          return (
            <div
              key={`${roundNumber}-peek-${idx}`}
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#FFFBF0] border-2 border-[#C68616] shadow-md p-1 flex items-center justify-center"
            >
              <img
                src={info.artUrl}
                alt={info.name}
                className="w-full h-full object-contain art-blend"
                draggable={false}
              />
            </div>
          );
        })}
      </div>

      {/* Draggable Ceramic Bowl Lid directly on top */}
      <div
        ref={lidRef}
        role="slider"
        tabIndex={0}
        aria-label="Kéo bát gốm để hé xem xí ngầu Bầu Cua"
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
            triggerReveal();
          }
        }}
        style={{
          transform: `translate3d(${tx}px, ${ty}px, 0) rotate(${rot}deg)`,
          opacity: flyingOff ? 0 : 1,
          transition: drag.active
            ? 'none'
            : flyingOff
              ? 'transform 190ms ease-out, opacity 180ms ease-out'
              : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          boxShadow: drag.active
            ? '0 18px 34px rgba(35, 20, 13, 0.45)'
            : '0 10px 22px rgba(35, 20, 13, 0.3)',
        }}
        className={`absolute z-20 w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden border-2 border-[#E4AE3B]/80 touch-none select-none cursor-grab active:cursor-grabbing will-change-transform ${
          progress > 0.7 ? 'ring-3 ring-[#E4AE3B]' : ''
        }`}
      >
        <img
          src="/art/bowl-lid.jpg"
          alt="Bát úp Bầu Cua — kéo để hé bát"
          className="w-full h-full object-cover scale-105 pointer-events-none"
          draggable={false}
        />
        {!drag.active && !flyingOff && (
          <span className="pointer-events-none absolute inset-x-3 bottom-3 px-2 py-0.5 rounded-full bg-[#23140D]/85 border border-[#E4AE3B]/70 text-[10px] font-bold text-[#FFFBF0] text-center">
            {hasDragged ? 'Kéo rộng để mở bát!' : 'Kéo để Hé Bát!'}
          </span>
        )}
      </div>
    </div>
  );
};
