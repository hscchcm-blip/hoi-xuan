import React, { useEffect, useRef, useState } from 'react';
import { Crown, Trophy, Volume2, VolumeX, BellRing, Sparkles, Music, MessageCircle } from 'lucide-react';
import type { BauCuaMascot, RoomPublicState, ServerNetworkInfo } from '@shared/types';
import { BAU_CUA_MASCOTS, summarizeXiDachRound } from '@shared/games';
import { formatPoints, formatVnd } from '@shared/ledger';
import { apiFetchRoomState, fetchServerInfo } from '../lib/api';
import { subscribeToRoom } from '../lib/realtime';
import {
  applyDefaultAudioForRole,
  isLotoBgmEnabled,
  isSoundMuted,
  playBowlReveal,
  playBowlShake,
  playCardFan,
  playCardShuffle,
  playLotoBall,
  playWinFanfare,
  preloadCardSfx,
  setLotoBgmEnabled,
  setSoundMuted,
  speakAnnouncement,
  speakGameCueGroup,
  speakLotoNumber,
  syncLotoBgmPlayback,
} from '../lib/sound';
import { QrCodeBox } from '../components/QrCodeBox';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayingCard } from '../components/PlayingCard';

interface TvViewProps {
  roomCode: string;
}

export const TvView: React.FC<TvViewProps> = ({ roomCode }) => {
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [netInfo, setNetInfo] = useState<ServerNetworkInfo | null>(null);
  const [muted, setMuted] = useState(isSoundMuted());
  const [bgmOn, setBgmOn] = useState(isLotoBgmEnabled());

  const prevLotoNum = useRef<number | null>(null);
  const prevLotoPhase = useRef<string>('buying');
  const prevLotoApprovedAt = useRef<number>(0);
  const prevBauCuaPhase = useRef<string>('betting');
  const prevXiDachPhase = useRef<string>('betting');
  const prevBaiCaoPhase = useRef<string>('betting');

  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    applyDefaultAudioForRole('tv');
    preloadCardSfx();
    setBgmOn(isLotoBgmEnabled());
    fetchServerInfo().then((d) => {
      if (d) setNetInfo(d);
    });
  }, []);

  useEffect(() => {
    let active = true;
    const upper = roomCode.toUpperCase();

    const loadState = async () => {
      const res = await apiFetchRoomState(upper, 'tv');
      if (!active) return;
      if (res.ok && res.state) {
        setRoom((prev) =>
          prev && res.state!.version < prev.version ? prev : res.state!
        );
        setError(null);
      } else if (!res.ok) {
        setError(res.error || `Không tìm thấy phòng ${upper}.`);
      }
    };

    loadState();

    const unsub = subscribeToRoom(
      upper,
      () => {
        loadState();
      },
      () => {}
    );

    return () => {
      active = false;
      unsub();
    };
  }, [roomCode]);

  // Smoothly stop Bầu Cua shake animation on TV once shakeUntil passes
  useEffect(() => {
    if (!room || room.baucua.phase !== 'shaking' || !room.baucua.shakeUntil) return;
    const delay = room.baucua.shakeUntil - Date.now();
    if (delay <= 0) return;
    const t = setTimeout(() => setNowTick(Date.now()), delay + 40);
    return () => clearTimeout(t);
  }, [room?.baucua.phase, room?.baucua.shakeUntil]);

  // TV audio cues (calls out real player names on living room TV!)
  useEffect(() => {
    if (!room) return;
    if (
      room.activeGame === 'loto' &&
      room.loto.currentNumber !== null &&
      room.loto.currentNumber !== prevLotoNum.current
    ) {
      playLotoBall();
      if (room.loto.currentChant) {
        speakLotoNumber(room.loto.currentNumber, room.loto.currentChant, room.loto.roundNumber);
      }
      prevLotoNum.current = room.loto.currentNumber;
    }
    if (
      room.activeGame === 'loto' &&
      room.loto.lastApproved &&
      room.loto.lastApproved.at !== prevLotoApprovedAt.current &&
      Date.now() - room.loto.lastApproved.at < 8000
    ) {
      prevLotoApprovedAt.current = room.loto.lastApproved.at;
      speakAnnouncement(
        room.code,
        'loto_ticket_approved',
        {
          name: room.loto.lastApproved.playerName,
          count: room.loto.lastApproved.count,
          v: room.loto.roundNumber + room.loto.approvedTicketCount,
        },
        'loto-approved'
      );
    }
    if (room.activeGame === 'loto' && prevLotoPhase.current !== room.loto.phase) {
      if (prevLotoPhase.current === 'buying' && room.loto.phase === 'playing') {
        speakGameCueGroup('start-loto', room.loto.roundNumber);
      }
      if (room.loto.phase === 'won' && room.loto.winners[0]) {
        playWinFanfare();
        speakAnnouncement(
          room.code,
          'loto_kinh',
          {
            name: room.loto.winners[0].playerName,
            payout: room.loto.winners[0].payout,
            v: room.loto.roundNumber,
          },
          'kinh'
        );
      }
      prevLotoPhase.current = room.loto.phase;
    }
    if (room.activeGame === 'baucua' && prevBauCuaPhase.current !== room.baucua.phase) {
      if (room.baucua.phase === 'shaking') {
        playBowlShake();
        speakGameCueGroup('baucua-shake', room.baucua.roundNumber);
      }
      if (room.baucua.phase === 'revealed') {
        playBowlReveal();
        const diceNames = (room.baucua.dice ?? [])
          .map((d) => BAU_CUA_MASCOTS.find((m) => m.id === d)?.name ?? d)
          .join(', ');
        let topName = '';
        let topDelta = 0;
        for (const [pid, delta] of Object.entries(room.baucua.lastPayouts)) {
          if (pid === room.dealerId) continue;
          if (delta > topDelta) {
            topDelta = delta;
            topName = room.players.find((p) => p.id === pid)?.name ?? '';
          }
        }
        const dealerName =
          room.players.find((p) => p.id === room.dealerId)?.name ?? 'Nhà Cái';
        const dealerDelta = room.baucua.lastPayouts[room.dealerId] ?? 0;
        speakAnnouncement(
          room.code,
          'baucua_reveal',
          {
            dice: diceNames,
            winner: topName || undefined,
            dealer: dealerName || undefined,
            dealerNet: dealerDelta,
            delta: topName ? topDelta : dealerDelta > 0 ? dealerDelta : 0,
            v: room.baucua.roundNumber,
          },
          'mo-bat'
        );
      }
      prevBauCuaPhase.current = room.baucua.phase;
    }
    if (room.activeGame === 'xidach' && prevXiDachPhase.current !== room.xidach.phase) {
      if (room.xidach.phase === 'players_turn') {
        playCardShuffle();
        speakGameCueGroup('xidach-deal', room.xidach.roundNumber);
      }
      if (room.xidach.phase === 'settled') {
        playCardFan();
        const dealerName = room.players.find((p) => p.id === room.dealerId)?.name ?? 'Nhà Cái';
        const summary = summarizeXiDachRound(room.xidach.hands, room.xidach.dealerEval);
        const topWinnerName = summary.topWinnerId
          ? room.players.find((p) => p.id === summary.topWinnerId)?.name ?? ''
          : '';
        speakAnnouncement(room.code, 'xidach_settle', {
          dealer: dealerName,
          dealerLabel: room.xidach.dealerEval?.label ?? '',
          outcome: summary.outcome,
          busted: summary.dealerBusted,
          dealerNet: summary.dealerNet,
          dealerWins: summary.dealerWins,
          playerWins: summary.playerWins,
          pushes: summary.pushes,
          winner: topWinnerName || undefined,
          delta: summary.topWinnerDelta,
          v: room.xidach.roundNumber,
        });
      }
      prevXiDachPhase.current = room.xidach.phase;
    }
    if (room.activeGame === 'baicao' && prevBaiCaoPhase.current !== room.baicao.phase) {
      if (room.baicao.phase === 'peeling') {
        playCardShuffle();
        speakGameCueGroup('baicao-deal', room.baicao.roundNumber);
      }
      if (room.baicao.phase === 'revealed') {
        playCardFan();
        let topName = '';
        let topLabel = '';
        let topPayout = 0;
        for (const [pid, h] of Object.entries(room.baicao.hands)) {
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
          v: room.baicao.roundNumber,
        });
      }
      prevBaiCaoPhase.current = room.baicao.phase;
    }
  }, [room]);

  // Play looping Lô Tô remix BGM on TV during active drawing (auto-ducks when MC calls a ball!)
  useEffect(() => {
    const active = Boolean(room && room.activeGame === 'loto' && room.loto.phase === 'playing');
    syncLotoBgmPlayback(active);
    return () => {
      syncLotoBgmPlayback(false);
    };
  }, [room?.activeGame, room?.loto.phase]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  const toggleBgm = () => {
    const next = !bgmOn;
    setBgmOn(next);
    setLotoBgmEnabled(next);
  };

  const isLocalhost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  const lanBase = netInfo?.lanUrls?.[0]
    ? isLocalhost && window.location.port === '5173'
      ? netInfo.lanUrls[0].replace(`:${netInfo.port}`, ':5173')
      : netInfo.lanUrls[0]
    : null;
  const joinUrl =
    isLocalhost && lanBase
      ? `${lanBase}/room/${roomCode.toUpperCase()}`
      : `${window.location.origin}/room/${roomCode.toUpperCase()}`;

  if (error) {
    return (
      <div className="min-h-screen bg-[#FAF3E3] flex items-center justify-center p-8">
        <div className="paper-card p-8 max-w-lg text-center space-y-3">
          <h1 className="font-display text-3xl font-bold text-[#B8221A]">
            Chế Độ Màn Hình Lớn
          </h1>
          <p className="text-base text-[#614938]">{error}</p>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="min-h-screen bg-[#FAF3E3] flex items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-full border-4 border-[#D7C39C] border-t-[#B8221A] animate-spin" />
        <span className="font-display text-xl font-bold text-[#23140D]">
          Đang kết nối phòng {roomCode}...
        </span>
      </div>
    );
  }

  const sortedPlayers = [...room.players].sort((a, b) => b.balance - a.balance);
  const drawnSet = new Set(room.loto.drawnNumbers);

  // Bầu Cua totals for TV
  const bcTotals: Record<BauCuaMascot, number> = {
    nai: 0,
    bau: 0,
    ga: 0,
    ca: 0,
    cua: 0,
    tom: 0,
  };
  for (const pb of Object.values(room.baucua.bets)) {
    for (const m of BAU_CUA_MASCOTS) bcTotals[m.id] += pb?.[m.id] ?? 0;
  }

  return (
    <div className="min-h-screen bg-[#FAF3E3] text-[#23140D] p-4 lg:p-6 flex flex-col gap-4">
      {/* Top TV Header */}
      <header className="flex items-center justify-between px-5 py-3 rounded-2xl bg-[#8C1712] text-[#FFFBF0] shadow-md">
        <div className="flex items-center gap-4">
          <h1 className="font-display text-2xl lg:text-3xl font-extrabold tracking-tight">
            Hội Xuân
          </h1>
          <span className="px-3 py-1 rounded-full bg-[#FFFBF0]/15 text-sm font-bold">
            {room.activeGame === 'lobby'
              ? 'Sảnh Chờ Cả Nhà'
              : room.activeGame === 'baucua'
                ? `Bầu Cua Tôm Cá · Ván ${room.baucua.roundNumber}`
                : room.activeGame === 'loto'
                  ? `Lô Tô 90 Số · Ván ${room.loto.roundNumber}`
                  : room.activeGame === 'xidach'
                    ? `Xì Dách · Ván ${room.xidach.roundNumber}`
                    : `Bài Cào 3 Cây · Ván ${room.baicao.roundNumber}`}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold num opacity-90">
            1 điểm = {formatVnd(room.pointValueVnd)}
          </span>
          {room.activeGame === 'loto' && (
            <button
              type="button"
              onClick={toggleBgm}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold ${
                bgmOn
                  ? 'bg-[#E4AE3B] text-[#23140D]'
                  : 'bg-[#FFFBF0]/15 hover:bg-[#FFFBF0]/25 text-[#FFFBF0]'
              }`}
            >
              <Music className="w-4 h-4" />
              {bgmOn ? 'Nhạc Lô Tô: Bật' : 'Nhạc Lô Tô: Tắt'}
            </button>
          )}
          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFBF0]/15 hover:bg-[#FFFBF0]/25 text-xs font-bold"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {muted ? 'Đang tắt tiếng' : 'Âm thanh TV'}
          </button>
        </div>
      </header>

      {/* Main 16:9 Grid */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-0">
        {/* LEFT STAGE (8 cols) */}
        <section className="lg:col-span-8 paper-card p-5 lg:p-6 flex flex-col justify-between overflow-hidden">
          {room.activeGame === 'lobby' && (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-5">
              <div className="w-full max-w-2xl rounded-2xl overflow-hidden border border-[#D7C39C] shadow-sm">
                <img
                  src="/art/tet-hero-banner.jpg"
                  alt="Hội Xuân Tết"
                  className="w-full aspect-[16/9] object-cover"
                />
              </div>
              <div>
                <h2 className="font-display text-3xl lg:text-4xl font-extrabold text-[#8C1712]">
                  Quét Mã QR Bên Phải Để Vào Sòng!
                </h2>
                <p className="text-base text-[#614938] mt-1">
                  Đang có <strong>{room.players.length}</strong> người sẵn sàng — Chủ phòng chọn trò chơi trên điện thoại để bắt đầu.
                </p>
              </div>
            </div>
          )}

          {room.activeGame === 'baucua' && (
            <div className="flex-1 flex flex-col justify-between gap-5">
              {/* Giant Bát Tràng Dish & Bowl / Dice Stage */}
              <div className="flex items-center justify-center py-4 rounded-2xl bg-[#F5E9CE] border border-[#D7C39C] min-h-[220px]">
                <div className="relative flex flex-col items-center gap-3">
                  <div className="relative w-56 h-56 flex items-center justify-center">
                    <img
                      src="/art/baucua-dish.jpg"
                      alt="Đĩa gốm Bát Tràng"
                      className="absolute inset-0 w-full h-full object-contain rounded-full art-blend"
                    />
                    {room.baucua.phase === 'revealed' && room.baucua.dice ? (
                      <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 w-44">
                        {room.baucua.dice.map((d, idx) => {
                          const info = BAU_CUA_MASCOTS.find((m) => m.id === d)!;
                          return (
                            <div key={idx} className="animate-dice-land w-18 h-18 rounded-xl bg-[#FFFBF0] border-2 border-[#C68616] p-1 shadow-lg">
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
                      <div
                        className={`relative z-10 w-40 h-40 rounded-full overflow-hidden shadow-xl ${
                          room.baucua.phase === 'shaking' &&
                          (!room.baucua.shakeUntil || nowTick < room.baucua.shakeUntil)
                            ? 'animate-bowl-shake'
                            : ''
                        }`}
                      >
                        <img
                          src="/art/bowl-lid.jpg"
                          alt="Bát úp Bầu Cua"
                          className="w-full h-full object-cover scale-105"
                        />
                      </div>
                    )}
                  </div>
                  <div className="font-display text-2xl font-bold text-[#8C1712]">
                    {room.baucua.phase === 'revealed' && room.baucua.dice
                      ? room.baucua.dice
                          .map((d) => BAU_CUA_MASCOTS.find((m) => m.id === d)?.name)
                          .join(' · ')
                      : room.baucua.phase === 'betting'
                        ? 'Cả nhà đặt cửa trên điện thoại!'
                        : room.baucua.phase === 'shaking' &&
                            (!room.baucua.shakeUntil || nowTick < room.baucua.shakeUntil)
                          ? 'Đang lắc Bầu Cua...'
                          : 'Bát đã úp — Chuẩn bị mở bát!'}
                  </div>
                </div>
              </div>

              {/* 6 Mascot Tiles on TV */}
              <div className="grid grid-cols-3 gap-3">
                {BAU_CUA_MASCOTS.map((m) => {
                  const hits = room.baucua.dice
                    ? room.baucua.dice.filter((d) => d === m.id).length
                    : 0;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3 border-2 flex items-center gap-3 ${
                        hits > 0
                          ? 'bg-[#FFF6DC] border-[#C68616] ring-2 ring-[#E4AE3B]'
                          : 'bg-[#FFFBF0] border-[#D7C39C]'
                      }`}
                    >
                      <img
                        src={m.artUrl}
                        alt={m.name}
                        className="w-20 h-20 object-contain rounded-xl bg-[#FAF3E3] p-1 art-blend"
                      />
                      <div>
                        <div className="font-display text-xl font-bold text-[#23140D] flex items-center gap-1.5">
                          {m.name}
                          {hits > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#C68616] text-[#FFFBF0] text-xs font-extrabold">
                              <Sparkles className="w-3 h-3" />x{hits}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-[#B8221A] num mt-1">
                          Cửa đặt: {bcTotals[m.id]} điểm
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {room.activeGame === 'loto' && (
            <div className="flex-1 flex flex-col gap-4">
              {/* Top Current Ball & Chant (or Host QR during buying) */}
              <div className="flex items-center gap-6 p-5 rounded-2xl bg-[#F5E9CE] border border-[#D7C39C]">
                {room.loto.phase === 'buying' && room.hostQrImage ? (
                  <div className="w-36 h-36 rounded-2xl bg-white border-2 border-[#C68616] p-1.5 shadow-md shrink-0 flex items-center justify-center">
                    <img
                      src={room.hostQrImage}
                      alt="Quét QR đóng tiền vé Lô Tô"
                      className="w-full h-full object-contain rounded-lg"
                    />
                  </div>
                ) : (
                  <div
                    key={room.loto.currentNumber ?? 'none'}
                    className="animate-ball-pop w-32 h-32 rounded-full bg-[#B8221A] text-[#FFFBF0] border-4 border-[#E4AE3B] shadow-lg flex items-center justify-center shrink-0"
                  >
                    <span className="font-display text-6xl font-extrabold num">
                      {room.loto.currentNumber ?? '—'}
                    </span>
                  </div>
                )}
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-3 text-sm font-bold text-[#614938] num">
                    {room.loto.phase === 'buying' ? (
                      <span>
                        Đã duyệt {room.loto.approvedTicketCount} tờ
                        {room.loto.pendingTicketCount > 0
                          ? ` · Chờ duyệt ${room.loto.pendingTicketCount} tờ`
                          : ''}
                      </span>
                    ) : (
                      <span>Đã quay {room.loto.drawnNumbers.length} / 90 số</span>
                    )}
                    <span>·</span>
                    <span className="text-[#B8221A]">
                      Hũ thưởng: {room.loto.pot} điểm ({formatVnd(room.loto.pot * room.pointValueVnd)})
                    </span>
                  </div>
                  <div className="font-display text-2xl lg:text-3xl font-extrabold text-[#23140D] leading-snug">
                    {room.loto.phase === 'won' && room.loto.winners.length > 0
                      ? room.loto.winners.length === 1
                        ? `KINH RỒI! ${room.loto.winners[0].playerName} THẮNG TRỌN ${room.loto.winners[0].payout} ĐIỂM!`
                        : `ĐỒNG KINH! ${room.loto.winners.map((w) => w.playerName).join(' & ')} CHIA HŨ ${room.loto.pot} ĐIỂM!`
                      : room.loto.phase === 'kinh_window'
                        ? `ĐỒNG KINH! ${room.loto.winners.map((w) => w.playerName).join(', ')} vừa hô KINH — 5 giây cho người còn lại bấm chia hũ!`
                        : room.loto.phase === 'buying'
                          ? room.hostQrImage
                            ? `Mua vé trên điện thoại & quét QR bên trái để chuyển tiền cho Chủ phòng!${room.hostQrNote ? ` (${room.hostQrNote})` : ''}`
                            : 'Mời cả nhà mua vé trên điện thoại & chờ Chủ phòng duyệt vé!'
                          : room.loto.currentChant || 'Chờ Chủ phòng bấm quay số đầu tiên!'}
                  </div>
                  {room.loto.waitingPlayers.length > 0 && room.loto.phase === 'playing' && (
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFF4D6] border border-[#C68616] text-sm font-bold text-[#B8221A]">
                      <BellRing className="w-4 h-4" />
                      Sắp KINH: {room.loto.waitingPlayers.map((w) => w.playerName).join(', ')}
                    </div>
                  )}
                </div>
              </div>

              {/* Complete 1-90 Illuminated Board */}
              <div className="grid grid-cols-10 gap-1.5 flex-1">
                {Array.from({ length: 90 }, (_, i) => i + 1).map((n) => {
                  const isDrawn = drawnSet.has(n);
                  const isCurrent = room.loto.currentNumber === n;
                  return (
                    <div
                      key={n}
                      className={`rounded-lg flex items-center justify-center text-base lg:text-lg font-extrabold num transition-all ${
                        isCurrent
                          ? 'bg-[#B8221A] text-[#FFFBF0] ring-2 ring-[#E4AE3B] scale-105 shadow-md'
                          : isDrawn
                            ? 'bg-[#1D3A5C] text-[#FFFBF0]'
                            : 'bg-[#FAF3E3] text-[#614938]/45 border border-[#E5D7BC]'
                      }`}
                    >
                      {n}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {room.activeGame === 'xidach' && (
            <div className="flex-1 flex flex-col gap-5">
              <div className="p-5 rounded-2xl bg-[#F5E9CE] border border-[#D7C39C] flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-[#C68616] flex items-center gap-1.5">
                    <Crown className="w-4 h-4" />
                    Nhà Cái: {room.players.find((p) => p.id === room.dealerId)?.name}
                  </div>
                  {room.xidach.dealerEval && (
                    <div className="font-display text-2xl font-extrabold text-[#B8221A] mt-1">
                      {room.xidach.dealerEval.label}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {room.xidach.dealerCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="md" />
                  ))}
                  {Array.from({ length: room.xidach.dealerHiddenCount }).map((_, i) => (
                    <PlayingCard key={`td-${i}`} faceDown size="md" />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-3 gap-3">
                {Object.entries(room.xidach.hands).map(([pid, h]) => {
                  const p = room.players.find((pl) => pl.id === pid);
                  if (!p) return null;
                  return (
                    <div
                      key={pid}
                      className="p-4 rounded-xl bg-[#FAF3E3] border border-[#D7C39C] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-base truncate">{p.name}</span>
                        <span className="text-xs font-bold text-[#B8221A] num">
                          Cược {h.bet}đ
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {h.cards.map((c) => (
                          <PlayingCard key={c.id} card={c} size="sm" />
                        ))}
                        {Array.from({ length: h.hiddenCount }).map((_, i) => (
                          <PlayingCard key={`th-${i}`} faceDown size="sm" />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{h.evalInfo?.label || (h.status === 'playing' ? 'Đang rút...' : 'Đã dằn')}</span>
                        {h.payout !== undefined && (
                          <span className={h.payout >= 0 ? 'text-[#1B6B45]' : 'text-[#B8221A]'}>
                            {formatPoints(h.payout)}đ
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {room.activeGame === 'baicao' && (
            <div className="flex-1 flex flex-col gap-5">
              <div className="flex items-center justify-between p-4 rounded-2xl bg-[#F5E9CE] border border-[#D7C39C]">
                <div className="font-display text-2xl font-bold text-[#23140D]">
                  {room.baicao.mode === 'pot' ? 'Cào Rùa (Gà Chung)' : 'Cào Cái (1 vs Bàn)'}
                </div>
                <div className="text-lg font-extrabold text-[#B8221A] num">
                  {room.baicao.mode === 'pot'
                    ? `Hũ: ${room.baicao.pot} điểm (${formatVnd(room.baicao.pot * room.pointValueVnd)})`
                    : `Nhà Cái: ${room.players.find((p) => p.id === room.dealerId)?.name}`}
                </div>
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-3 gap-3">
                {Object.entries(room.baicao.hands).map(([pid, h]) => {
                  const p = room.players.find((pl) => pl.id === pid);
                  if (!p) return null;
                  return (
                    <div
                      key={pid}
                      className={`p-4 rounded-xl border-2 space-y-2.5 ${
                        h.outcome === 'win'
                          ? 'bg-[#EBF9F1] border-[#1B6B45]'
                          : 'bg-[#FAF3E3] border-[#D7C39C]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-base truncate">{p.name}</span>
                        {h.evalInfo && (
                          <span className="font-display font-extrabold text-base text-[#B8221A]">
                            {h.evalInfo.label}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {h.cards.map((c) => (
                          <PlayingCard key={c.id} card={c} size="sm" />
                        ))}
                        {Array.from({ length: h.hiddenCount }).map((_, i) => (
                          <PlayingCard key={`tbh-${i}`} faceDown size="sm" />
                        ))}
                      </div>
                      {h.payout !== undefined && (
                        <div
                          className={`text-sm font-extrabold num ${
                            h.payout >= 0 ? 'text-[#1B6B45]' : 'text-[#B8221A]'
                          }`}
                        >
                          {h.payout === 0 ? 'Hoà' : `${formatPoints(h.payout)} điểm`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* RIGHT SIDEBAR (4 cols): Persistent QR + Live Leaderboard */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          {/* QR Invite Card */}
          <div className="paper-card p-4 flex items-center gap-4 bg-[#FFF8E7]">
            <QrCodeBox url={joinUrl} size={132} className="shrink-0" />
            <div className="min-w-0 space-y-1.5">
              <div className="text-xs font-bold text-[#614938]">Quét QR vào chơi</div>
              <div className="font-display text-3xl font-extrabold text-[#B8221A] tracking-[0.14em]">
                {room.code}
              </div>
              <div className="text-[11px] text-[#614938] break-all leading-tight">
                {joinUrl}
              </div>
            </div>
          </div>

          {/* Live Leaderboard */}
          <div className="paper-card p-4 flex-1 flex flex-col min-h-0">
            <h2 className="font-display text-xl font-bold text-[#23140D] flex items-center gap-2 mb-3">
              <Trophy className="w-5 h-5 text-[#C68616]" />
              Bảng Phong Thần ({room.players.length})
            </h2>
            <div className="space-y-2 overflow-y-auto pr-1 flex-1">
              {sortedPlayers.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF3E3] border border-[#E5D7BC]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 text-sm font-extrabold text-[#614938] num text-center">
                      {idx + 1}
                    </span>
                    <PlayerAvatar
                      avatarId={p.avatarId}
                      name={p.name}
                      size="sm"
                      isDealer={p.id === room.dealerId}
                      isBot={p.isBot}
                      connected={p.connected}
                    />
                    <span className="text-sm font-bold text-[#23140D] truncate">
                      {p.name}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-extrabold num ${
                        p.balance > 0
                          ? 'text-[#1B6B45]'
                          : p.balance < 0
                            ? 'text-[#B8221A]'
                            : 'text-[#614938]'
                      }`}
                    >
                      {formatPoints(p.balance)}đ
                    </div>
                    <div className="text-[11px] text-[#614938] num">
                      {p.balance > 0 ? '+' : ''}
                      {formatVnd(p.balance * room.pointValueVnd)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {room.history[0] && (
              <div className="mt-3 pt-3 border-t border-[#D7C39C] text-xs text-[#614938]">
                <span className="font-bold text-[#23140D]">Ván vừa rồi: </span>
                {room.history[0].summary}
              </div>
            )}
          </div>

          {/* Live Room Comments Feed on TV */}
          {(room.messages?.length ?? 0) > 0 && (
            <div className="paper-card p-3.5 space-y-2 bg-[#FFFDF7]">
              <h3 className="font-display text-base font-bold text-[#23140D] flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-[#B8221A]" />
                Bình Luận Sòng
              </h3>
              <div className="space-y-1.5">
                {room.messages.slice(-3).map((m, idx, arr) => {
                  const isNewest = idx === arr.length - 1;
                  return (
                    <div
                      key={m.id}
                      className={`flex items-start gap-2 p-2 rounded-xl border text-xs ${
                        isNewest
                          ? 'bg-[#FFF6DC] border-[#C68616]'
                          : 'bg-[#FAF3E3] border-[#E5D7BC]'
                      }`}
                    >
                      <PlayerAvatar
                        avatarId={m.avatarId}
                        name={m.playerName}
                        size="xs"
                        connected
                      />
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-[#B8221A]">{m.playerName}: </span>
                        <span className="font-medium text-[#23140D] break-words">
                          {m.text}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
