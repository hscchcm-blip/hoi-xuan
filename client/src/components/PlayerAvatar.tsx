import React from 'react';
import { Crown, Bot } from 'lucide-react';

const VALID_AVATARS = new Set(['nai', 'bau', 'ga', 'ca', 'cua', 'tom']);

interface PlayerAvatarProps {
  avatarId: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isDealer?: boolean;
  isBot?: boolean;
  connected?: boolean;
  className?: string;
}

const SIZES = {
  xs: 'w-7 h-7',
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
};

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  avatarId,
  name,
  size = 'md',
  isDealer = false,
  isBot = false,
  connected = true,
  className = '',
}) => {
  const safeId = VALID_AVATARS.has(avatarId) ? avatarId : 'ga';
  return (
    <div className={`relative inline-flex shrink-0 ${SIZES[size]} ${className}`}>
      <div
        className={`w-full h-full rounded-full overflow-hidden bg-[#FAF3E3] border-2 ${
          isDealer ? 'border-[#C68616]' : 'border-[#D7C39C]'
        } ${!connected ? 'opacity-50 grayscale' : ''}`}
      >
        <img
          src={`/art/${safeId}.jpg`}
          alt={name}
          className="w-full h-full object-cover scale-105"
          draggable={false}
        />
      </div>
      {isDealer && (
        <span
          title="Nhà Cái"
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#C68616] text-[#FFFBF0] flex items-center justify-center shadow-sm border border-[#FFFBF0]"
        >
          <Crown className="w-3 h-3" />
        </span>
      )}
      {isBot && !isDealer && (
        <span
          title="Bot chơi thử"
          className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#1D3A5C] text-[#FFFBF0] flex items-center justify-center border border-[#FFFBF0]"
        >
          <Bot className="w-2.5 h-2.5" />
        </span>
      )}
      {!connected && !isBot && (
        <span
          title="Mất kết nối tạm thời"
          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#9E8B78] border border-[#FFFBF0]"
        />
      )}
    </div>
  );
};
