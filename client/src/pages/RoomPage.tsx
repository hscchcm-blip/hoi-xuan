import React, { useEffect, useRef, useState } from 'react';
import {
  QrCode,
  Receipt,
  Volume2,
  VolumeX,
  Crown,
  Bot,
  Trash2,
  Tv,
  Home,
  WifiOff,
  UserCog,
  MessageCircle,
  Lock,
  Unlock,
  Shield,
  UserMinus,
} from 'lucide-react';
import type { GameType, RoomMessage, RoomPublicState } from '@shared/types';
import { formatPoints, formatVndCompact } from '@shared/ledger';
import {
  apiFetchRoomState,
  apiJoinRoom,
  emitRoomAction,
  setRoomStateSink,
} from '../lib/api';
import { subscribeToRoom } from '../lib/realtime';
import { getSavedProfile } from '../lib/session';
import {
  applyDefaultAudioForRole,
  isSoundMuted,
  playChatPop,
  setSoundMuted,
  speakAnnouncement,
  speakGameCueGroup,
} from '../lib/sound';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { InviteModal } from '../components/InviteModal';
import { LedgerModal } from '../components/LedgerModal';
import { ChatDrawer } from '../components/ChatDrawer';
import { BauCuaGame } from '../games/BauCuaGame';
import { LotoGame } from '../games/LotoGame';
import { XiDachGame } from '../games/XiDachGame';
import { BaiCaoGame } from '../games/BaiCaoGame';

interface RoomPageProps {
  roomCode: string;
  initialPlayerId?: string | null;
  onLeave: () => void;
}

const GAMES_META: Array<{
  id: Exclude<GameType, 'lobby'>;
  name: string;
  subtitle: string;
  art: string;
  badge: string;
}> = [
  {
    id: 'baucua',
    name: 'Bầu Cua Tôm Cá',
    subtitle: 'Lắc bát gốm · 6 linh vật Đông Hồ',
    art: '/art/bowl-lid.jpg',
    badge: 'Đông người',
  },
  {
    id: 'loto',
    name: 'Lô Tô Đầy Đủ 9 Hàng',
    subtitle: '45 số / tờ · Ghép cặp đủ 90 số · Hò rao',
    art: '/art/loto-cage.jpg',
    badge: 'Hũ lớn',
  },
  {
    id: 'xidach',
    name: 'Xì Dách',
    subtitle: 'Xì Bàng · Ngũ Linh · Cái xét bài',
    art: '/art/card-back.jpg',
    badge: 'Đấu trí',
  },
  {
    id: 'baicao',
    name: 'Bài Cào 3 Cây',
    subtitle: 'Cào Cái / Gà Chung · Nặn từng lá',
    art: '/art/ga.jpg',
    badge: 'Siêu nhanh',
  },
];

export const RoomPage: React.FC<RoomPageProps> = ({
  roomCode,
  initialPlayerId = null,
  onLeave,
}) => {
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(initialPlayerId);
  const [connected, setConnected] = useState<boolean>(true);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [showInvite, setShowInvite] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [liveBubble, setLiveBubble] = useState<RoomMessage | null>(null);
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  const [confirmHostId, setConfirmHostId] = useState<string | null>(null);
  const [ledgerTab, setLedgerTab] = useState<'settle' | 'history' | 'profile' | null>(null);
  const [muted, setMuted] = useState(isSoundMuted());
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const prevDealerRef = useRef<string | null>(null);
  const welcomeTapRef = useRef<number>(0);
  const lastSeenMsgIdRef = useRef<string | null>(null);
  const chatInitDoneRef = useRef<boolean>(false);

  useEffect(() => {
    if (!room || !myPlayerId) return;
    applyDefaultAudioForRole(room.hostId === myPlayerId ? 'host' : 'guest');
  }, [room?.hostId, myPlayerId]);

  useEffect(() => {
    if (!room) return;
    if (prevDealerRef.current && prevDealerRef.current !== room.dealerId) {
      const nextDealer = room.players.find((p) => p.id === room.dealerId);
      if (nextDealer) {
        speakAnnouncement(room.code, 'dealer_changed', {
          name: nextDealer.name,
          v: room.version,
        });
      }
    }
    prevDealerRef.current = room.dealerId;
  }, [room?.dealerId, room?.code, room?.players, room?.version]);

  const notify = (msg: string, isError = false) => {
    setToast({ msg, isError });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Live comment bubble + unread badge tracking
  useEffect(() => {
    if (!room || !myPlayerId) return;
    applyDefaultAudioForRole(room.hostId === myPlayerId ? 'host' : 'guest');
  }, [room?.hostId, myPlayerId]);

  useEffect(() => {
    if (!room) return;
    const msgs = room.messages ?? [];
    const latest = msgs[msgs.length - 1] ?? null;

    if (!chatInitDoneRef.current) {
      chatInitDoneRef.current = true;
      lastSeenMsgIdRef.current = latest?.id ?? null;
      return;
    }

    if (!latest || latest.id === lastSeenMsgIdRef.current) return;

    const prevIdx = lastSeenMsgIdRef.current
      ? msgs.findIndex((m) => m.id === lastSeenMsgIdRef.current)
      : -1;
    const freshList = prevIdx >= 0 ? msgs.slice(prevIdx + 1) : [latest];
    lastSeenMsgIdRef.current = latest.id;

    if (showChat) {
      setUnreadChat(0);
      return;
    }

    const fromOthers = freshList.filter((m) => m.playerId !== myPlayerId);
    if (fromOthers.length > 0) {
      setUnreadChat((c) => Math.min(99, c + fromOthers.length));
      playChatPop();
      setLiveBubble(fromOthers[fromOthers.length - 1]);
    }
  }, [room?.messages, showChat, myPlayerId, room]);

  useEffect(() => {
    if (!liveBubble) return;
    const t = setTimeout(() => setLiveBubble(null), 4200);
    return () => clearTimeout(t);
  }, [liveBubble]);

  const openChat = () => {
    setShowChat(true);
    setUnreadChat(0);
    setLiveBubble(null);
  };

  // Join room, register instant local state sink, and subscribe to Supabase Realtime / SSE
  useEffect(() => {
    let active = true;
    const upper = roomCode.toUpperCase();
    const profile = getSavedProfile();

    const applyIncoming = (incoming: RoomPublicState) => {
      if (!active || incoming.code.toUpperCase() !== upper) return;
      setRoom((prev) => {
        if (prev && incoming.version < prev.version) return prev;
        return incoming;
      });
    };

    setRoomStateSink(applyIncoming);

    const refreshState = async () => {
      const res = await apiFetchRoomState(upper, 'player');
      if (!active) return;
      if (res.ok && res.state) {
        if (res.playerId) setMyPlayerId(res.playerId);
        applyIncoming(res.state);
        setJoinError(null);
      }
    };

    const doJoin = async () => {
      const res = await apiJoinRoom(upper, {
        name: profile.name || 'Khách Xuân',
        avatarId: profile.avatarId || 'ga',
        bankInfo: profile.bankInfo,
      });
      if (!active) return;
      if (res.ok && res.playerId && res.state) {
        setMyPlayerId(res.playerId);
        applyIncoming(res.state);
        setJoinError(null);
      } else {
        setJoinError(res.error || `Không tìm thấy phòng ${upper}.`);
      }
    };

    doJoin();

    const unsub = subscribeToRoom(
      upper,
      () => {
        refreshState();
      },
      (ok) => {
        if (active) setConnected(ok);
      }
    );

    return () => {
      active = false;
      setRoomStateSink(null);
      unsub();
    };
  }, [roomCode]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  const runAction = async (event: string, extra: Record<string, unknown> = {}) => {
    const res = await emitRoomAction(event, { code: roomCode.toUpperCase(), ...extra });
    if (!res.ok && res.error) notify(res.error, true);
  };

  if (joinError) {
    return (
      <div className="min-h-screen bg-[#FAF3E3] flex items-center justify-center p-4">
        <div className="paper-card max-w-md w-full p-6 text-center space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#B8221A]">
            Không vào được phòng {roomCode}
          </h2>
          <p className="text-sm text-[#614938]">{joinError}</p>
          <button
            type="button"
            onClick={onLeave}
            className="btn-vermilion w-full py-3 rounded-xl text-sm font-bold"
          >
            Quay về trang chủ
          </button>
        </div>
      </div>
    );
  }

  if (!room || !myPlayerId) {
    return (
      <div className="min-h-screen bg-[#FAF3E3] flex flex-col items-center justify-center p-4 gap-3">
        <div className="w-12 h-12 rounded-full border-4 border-[#D7C39C] border-t-[#B8221A] animate-spin" />
        <p className="text-sm font-semibold text-[#614938]">
          Đang vào sòng {roomCode}...
        </p>
      </div>
    );
  }

  const me = room.players.find((p) => p.id === myPlayerId);
  const isHost = room.hostId === myPlayerId;
  const myBalance = me?.balance ?? 0;
  const myVnd = myBalance * room.pointValueVnd;

  return (
    <div className="min-h-screen bg-[#FAF3E3] text-[#23140D] flex flex-col">
      {/* Compact Sticky Top Bar (collapses into 1 slim bar in mobile landscape!) */}
      <header className="sticky top-0 z-30 bg-[#FFFBF0]/95 backdrop-blur-sm border-b border-[#D7C39C] safe-top">
        <div className="max-w-5xl mx-auto safe-x py-2 room-header-inner">
          <div className="room-header-top">
            {/* Left: Home + Room Code / Invite */}
            <div className="flex items-center gap-1.5 room-header-left shrink-0">
              <button
                type="button"
                onClick={
                  room.activeGame !== 'lobby' && isHost
                    ? () => runAction('select_game', { game: 'lobby' })
                    : onLeave
                }
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#FAF3E3] border border-[#D7C39C] flex items-center justify-center text-[#23140D] hover:bg-[#EFE3C8]"
                title={room.activeGame !== 'lobby' && isHost ? 'Về Sảnh Phòng' : 'Rời phòng'}
                aria-label="Về sảnh"
              >
                <Home className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowInvite(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#B8221A] text-[#FFFBF0] text-xs font-extrabold tracking-wider shadow-xs"
                title="Mở mã QR & Link mời bạn"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{room.code}</span>
              </button>
            </div>

            {/* Right: Balance + Actions */}
            <div className="flex items-center gap-1.5 room-header-right shrink-0">
              <button
                type="button"
                onClick={() => setLedgerTab('settle')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold num transition-colors ${
                  myBalance > 0
                    ? 'bg-[#E1F3E8] border-[#1B6B45]/40 text-[#1B6B45]'
                    : myBalance < 0
                      ? 'bg-[#FCE8E6] border-[#B8221A]/40 text-[#B8221A]'
                      : 'bg-[#FAF3E3] border-[#D7C39C] text-[#23140D]'
                }`}
                title="Mở Sổ Điểm & Chia Tiền"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{formatPoints(myBalance)}đ</span>
                <span className="hidden md:inline opacity-80">
                  ({formatVndCompact(myVnd)})
                </span>
              </button>

              <button
                type="button"
                onClick={openChat}
                className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#FAF3E3] border border-[#D7C39C] flex items-center justify-center text-[#23140D] hover:bg-[#EFE3C8]"
                title="Bình luận & cà khịa trong phòng"
                aria-label="Bình luận"
              >
                <MessageCircle className="w-4 h-4 text-[#B8221A]" />
                {unreadChat > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B8221A] text-[#FFFBF0] text-[10px] font-extrabold flex items-center justify-center num shadow-xs">
                    {unreadChat > 9 ? '9+' : unreadChat}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setLedgerTab('profile')}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#FAF3E3] border border-[#D7C39C] flex items-center justify-center text-[#23140D] hover:bg-[#EFE3C8]"
                title="Hồ sơ & Số tài khoản VietQR"
                aria-label="Hồ sơ"
              >
                <UserCog className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleMute}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#FAF3E3] border border-[#D7C39C] flex items-center justify-center text-[#23140D] hover:bg-[#EFE3C8]"
                title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                aria-label="Âm thanh"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-[#614938]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#B8221A]" />
                )}
              </button>
            </div>
          </div>

          {/* Game Switcher Strip */}
          <div className="room-header-tabs">
            {[
              { id: 'lobby' as GameType, label: 'Sảnh Chờ', shortLabel: 'Sảnh' },
              { id: 'baucua' as GameType, label: 'Bầu Cua', shortLabel: 'Bầu Cua' },
              { id: 'loto' as GameType, label: 'Lô Tô', shortLabel: 'Lô Tô' },
              { id: 'xidach' as GameType, label: 'Xì Dách', shortLabel: 'Xì Dách' },
              { id: 'baicao' as GameType, label: 'Bài Cào', shortLabel: 'Bài Cào' },
            ].map((g) => {
              const active = room.activeGame === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  disabled={!isHost && !active}
                  onClick={() => isHost && runAction('select_game', { game: g.id })}
                  className={`px-1.5 sm:px-3 py-1.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold text-center truncate transition-colors ${
                    active
                      ? 'bg-[#23140D] text-[#FFFBF0]'
                      : isHost
                        ? 'bg-[#EFE3C8] text-[#614938] hover:text-[#23140D]'
                        : 'bg-transparent text-[#614938]/55 cursor-default'
                  }`}
                >
                  <span className="lg:hidden">{g.shortLabel}</span>
                  <span className="hidden lg:inline">{g.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Disconnect Banner */}
      {!connected && (
        <div className="bg-[#B8221A] text-[#FFFBF0] text-xs font-semibold py-2 px-4 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5" />
          Đang kết nối lại với phòng... Điểm và bài của bạn vẫn được giữ nguyên.
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto safe-x pt-3 sm:pt-4 room-main safe-bottom">
        {room.activeGame === 'lobby' && (
          <div className="space-y-5 pb-10">
            {/* Quick Invite & TV Strip */}
            <div className="paper-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FFF8E7]">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-2xl font-extrabold text-[#8C1712]">
                    Sòng Hội Xuân · {room.code}
                  </h1>
                  {room.locked && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#23140D] text-[#FFFBF0] text-[10px] font-bold">
                      <Lock className="w-3 h-3" />
                      Đã khoá phòng
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#614938] mt-0.5 num">
                  {room.players.length} người trong phòng · 1 điểm ={' '}
                  {room.pointValueVnd.toLocaleString('vi-VN')}đ
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {isHost && (
                  <button
                    type="button"
                    onClick={async () => {
                      await runAction('set_room_locked', { locked: !room.locked });
                      notify(
                        room.locked
                          ? 'Đã mở khoá phòng — người mới có thể vào.'
                          : 'Đã khoá phòng — người lạ không thể vào thêm.'
                      );
                    }}
                    className={`btn-paper inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold ${
                      room.locked ? 'border-[#23140D] text-[#23140D]' : 'text-[#614938]'
                    }`}
                    title="Khoá/Mở khoá phòng chống người lạ vào nhầm"
                  >
                    {room.locked ? (
                      <Unlock className="w-3.5 h-3.5 text-[#1B6B45]" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    {room.locked ? 'Mở khoá' : 'Khoá phòng'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => speakGameCueGroup('welcome', welcomeTapRef.current++)}
                  className="btn-paper inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[#B8221A]"
                  title="Phát lời chúc Tết xoay tua nhiều MC VieNeu"
                >
                  <Volume2 className="w-4 h-4" />
                  Chúc Tết!
                </button>
                <button
                  type="button"
                  onClick={openChat}
                  className="btn-paper inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[#23140D]"
                >
                  <MessageCircle className="w-4 h-4 text-[#B8221A]" />
                  Bình Luận{(room.messages?.length ?? 0) > 0 ? ` (${room.messages.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setShowInvite(true)}
                  className="btn-vermilion inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold"
                >
                  <QrCode className="w-4 h-4" />
                  Mời QR / Link
                </button>
                <a
                  href={`/tv/${room.code}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-indigo inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold no-underline"
                >
                  <Tv className="w-4 h-4" />
                  Màn Hình TV
                </a>
              </div>
            </div>

            {/* 4 Games Selector */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-xl font-bold text-[#23140D]">
                  Chọn Trò Chơi
                </h2>
                {!isHost && (
                  <span className="text-xs text-[#614938]">
                    Chờ Chủ Phòng chọn trò chơi...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GAMES_META.map((game) => (
                  <button
                    key={game.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => runAction('select_game', { game: game.id })}
                    className={`paper-card p-3.5 text-left flex items-center gap-3.5 transition-all ${
                      isHost
                        ? 'cursor-pointer hover:border-[#B8221A] hover:-translate-y-0.5 active:scale-[0.99]'
                        : 'opacity-85 cursor-default'
                    }`}
                  >
                    <div className="w-16 h-16 rounded-xl bg-[#FAF3E3] border border-[#D7C39C] overflow-hidden shrink-0 p-1">
                      <img
                        src={game.art}
                        alt={game.name}
                        className="w-full h-full object-cover rounded-lg"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-lg font-bold text-[#23140D]">
                          {game.name}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F5E2B3] text-[#7A4B08] shrink-0">
                          {game.badge}
                        </span>
                      </div>
                      <p className="text-xs text-[#614938] mt-0.5">{game.subtitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Players Roster & Dealer Rotation */}
            <section className="paper-card p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#23140D]">
                    Người Chơi Trong Sòng ({room.players.length})
                  </h2>
                  <p className="text-xs text-[#614938]">
                    {isHost
                      ? 'Bấm nút Vương Miện để trao quyền Nhà Cái cho bất kỳ ai.'
                      : 'Điểm số được cộng dồn tự động qua mọi trò chơi.'}
                  </p>
                </div>

                {isHost && (
                  <button
                    type="button"
                    onClick={() => runAction('add_bot')}
                    className="btn-paper inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold"
                  >
                    <Bot className="w-3.5 h-3.5 text-[#1D3A5C]" />
                    Thêm Bot chơi thử
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {room.players.map((p) => {
                  const isDealer = p.id === room.dealerId;
                  const isMe = p.id === myPlayerId;
                  const isRowHost = p.id === room.hostId;
                  const confirmingKick = confirmKickId === p.id;
                  const confirmingTransfer = confirmHostId === p.id;
                  return (
                    <div
                      key={p.id}
                      className="p-2.5 rounded-xl bg-[#FAF3E3] border border-[#E5D7BC] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PlayerAvatar
                            avatarId={p.avatarId}
                            name={p.name}
                            size="sm"
                            isDealer={isDealer}
                            isBot={p.isBot}
                            connected={p.connected}
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#23140D] truncate flex items-center gap-1.5">
                              {p.name}
                              {isMe && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFE3C8] text-[#614938]">
                                  Bạn
                                </span>
                              )}
                              {isRowHost && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#B8221A]/12 text-[#B8221A]">
                                  Chủ phòng
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold num text-[#614938]">
                              {formatPoints(p.balance)} điểm (
                              {formatVndCompact(p.balance * room.pointValueVnd)})
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isHost && !isDealer && !p.isBot && (
                            <button
                              type="button"
                              onClick={() =>
                                runAction('set_dealer', { targetDealerId: p.id })
                              }
                              className="btn-paper inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold"
                              title="Chuyển quyền Nhà Cái"
                            >
                              <Crown className="w-3.5 h-3.5 text-[#C68616]" />
                              <span className="hidden sm:inline">Làm Cái</span>
                            </button>
                          )}
                          {isDealer && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#F5E2B3] text-[#7A4B08] text-[11px] font-bold">
                              <Crown className="w-3 h-3" />
                              Nhà Cái
                            </span>
                          )}
                          {isHost && !isRowHost && !p.isBot && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmKickId(null);
                                  setConfirmHostId(confirmingTransfer ? null : p.id);
                                }}
                                className="p-1.5 rounded-lg hover:bg-[#EFE3C8] text-[#1D3A5C]"
                                title="Giao quyền Chủ Phòng cho người này"
                                aria-label={`Giao Chủ Phòng cho ${p.name}`}
                              >
                                <Shield className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmHostId(null);
                                  setConfirmKickId(confirmingKick ? null : p.id);
                                }}
                                className="p-1.5 rounded-lg hover:bg-[#FCE8E6] text-[#B8221A]"
                                title="Xoá người chơi về sớm / vào trùng nick"
                                aria-label={`Xoá ${p.name}`}
                              >
                                <UserMinus className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {isHost && p.isBot && (
                            <button
                              type="button"
                              onClick={() => runAction('remove_bot', { botId: p.id })}
                              className="p-1.5 rounded-lg hover:bg-[#FCE8E6] text-[#B8221A]"
                              title="Xoá Bot"
                              aria-label="Xoá Bot"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inline Transfer Host Confirmation */}
                      {isHost && confirmingTransfer && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5D7BC] text-xs">
                          <span className="font-semibold text-[#1D3A5C]">
                            Giao toàn bộ quyền Chủ Phòng cho <strong>{p.name}</strong>?
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                setConfirmHostId(null);
                                await runAction('transfer_host', { targetPlayerId: p.id });
                                notify(`Đã chuyển quyền Chủ Phòng sang ${p.name}.`);
                              }}
                              className="btn-indigo px-2.5 py-1 rounded-lg text-[11px] font-bold"
                            >
                              Xác nhận giao Chủ
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmHostId(null)}
                              className="btn-paper px-2 py-1 rounded-lg text-[11px] font-semibold"
                            >
                              Huỷ
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Inline Zero-Sum Safe Kick/Remove Player Confirmation */}
                      {isHost && confirmingKick && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5D7BC] text-xs">
                          <span className="font-semibold text-[#8C1712]">
                            {p.balance === 0
                              ? `Xoá ${p.name} (0đ) khỏi phòng?`
                              : `${p.name} đang có ${formatPoints(p.balance)}đ — xoá và gộp số dư về sổ Chủ phòng?`}
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                setConfirmKickId(null);
                                await runAction('remove_player', {
                                  targetPlayerId: p.id,
                                  transferBalanceToHost: p.balance !== 0,
                                });
                                notify(`Đã xoá ${p.name} khỏi phòng.`);
                              }}
                              className="btn-vermilion px-2.5 py-1 rounded-lg text-[11px] font-bold"
                            >
                              Xoá khỏi phòng
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmKickId(null)}
                              className="btn-paper px-2 py-1 rounded-lg text-[11px] font-semibold"
                            >
                              Huỷ
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {room.activeGame === 'baucua' && (
          <BauCuaGame room={room} myPlayerId={myPlayerId} onNotify={notify} />
        )}
        {room.activeGame === 'loto' && (
          <LotoGame
            room={room}
            myPlayerId={myPlayerId}
            onNotify={notify}
            onOpenProfile={() => setLedgerTab('profile')}
          />
        )}
        {room.activeGame === 'xidach' && (
          <XiDachGame room={room} myPlayerId={myPlayerId} onNotify={notify} />
        )}
        {room.activeGame === 'baicao' && (
          <BaiCaoGame room={room} myPlayerId={myPlayerId} onNotify={notify} />
        )}
      </main>

      {/* Modals */}
      {showInvite && (
        <InviteModal roomCode={room.code} onClose={() => setShowInvite(false)} />
      )}
      {showChat && (
        <ChatDrawer
          room={room}
          myPlayerId={myPlayerId}
          onClose={() => setShowChat(false)}
          onNotify={notify}
        />
      )}
      {ledgerTab && (
        <LedgerModal
          room={room}
          myPlayerId={myPlayerId}
          initialTab={ledgerTab}
          onClose={() => setLedgerTab(null)}
          onNotify={notify}
        />
      )}

      {/* Floating Live Comment Bubble (non-blocking, tap to open full chat!) */}
      {liveBubble && !showChat && (
        <div className="fixed top-[88px] sm:top-[68px] right-3 z-40 max-w-[290px] sm:max-w-xs">
          <button
            type="button"
            onClick={openChat}
            className="w-full text-left flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#FFFBF0]/95 backdrop-blur-sm border-2 border-[#C68616] shadow-[0_6px_20px_rgba(35,20,13,0.2)] animate-ball-pop"
          >
            <PlayerAvatar
              avatarId={liveBubble.avatarId}
              name={liveBubble.playerName}
              size="xs"
              connected
            />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold text-[#B8221A] truncate">
                {liveBubble.playerName}
              </div>
              <div className="text-xs font-semibold text-[#23140D] line-clamp-2 leading-snug">
                {liveBubble.text}
              </div>
            </div>
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 px-4 max-w-sm w-full pointer-events-none">
          <div
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-center shadow-lg border ${
              toast.isError
                ? 'bg-[#B8221A] text-[#FFFBF0] border-[#8C1712]'
                : 'bg-[#23140D] text-[#FFFBF0] border-[#C68616]'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
};
