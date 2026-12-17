import React, { useState } from 'react';
import {
  Sparkles,
  ArrowRight,
  Users,
  Smartphone,
  Receipt,
  Tv,
} from 'lucide-react';
import { BAU_CUA_MASCOTS } from '@shared/games';
import { POINT_RATE_PRESETS, formatVnd } from '@shared/ledger';
import { getSavedProfile, saveProfile } from '../lib/session';
import { apiCreateRoom, apiJoinRoom } from '../lib/api';

interface HomePageProps {
  prefillCode?: string;
  onEnterRoom: (code: string, playerId: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  prefillCode = '',
  onEnterRoom,
}) => {
  const saved = getSavedProfile();
  const [mode, setMode] = useState<'create' | 'join'>(
    prefillCode ? 'join' : 'create'
  );
  const [name, setName] = useState(saved.name);
  const [avatarId, setAvatarId] = useState(saved.avatarId || 'ga');
  const [roomCode, setRoomCode] = useState(prefillCode.toUpperCase());
  const [pointValueVnd, setPointValueVnd] = useState<number>(1000);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Hãy nhập tên của bạn để cả nhà dễ nhận ra nhé.');
      return;
    }
    if (mode === 'join' && roomCode.trim().length < 3) {
      setError('Hãy nhập mã phòng (4 ký tự) từ người mời.');
      return;
    }

    setLoading(true);
    setError(null);
    saveProfile({
      name: cleanName,
      avatarId,
      bankInfo: saved.bankInfo,
    });

    const res =
      mode === 'create'
        ? await apiCreateRoom({
            name: cleanName,
            avatarId,
            pointValueVnd,
            bankInfo: saved.bankInfo,
          })
        : await apiJoinRoom(roomCode.trim().toUpperCase(), {
            name: cleanName,
            avatarId,
            bankInfo: saved.bankInfo,
          });

    setLoading(false);

    if (res.ok && res.code && res.playerId) {
      onEnterRoom(res.code, res.playerId);
    } else {
      setError(res.error || 'Không thể kết nối phòng. Hãy thử lại.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF3E3] text-[#23140D] flex flex-col">
      {/* Hero Dong Ho Banner (compact on mobile so form stays above the fold!) */}
      <header className="relative w-full overflow-hidden border-b border-[#D7C39C] bg-[#F5E9CE] safe-top">
        <div className="relative max-w-5xl mx-auto">
          <div className="relative aspect-[21/9] sm:aspect-[24/9] max-h-[240px] w-full overflow-hidden">
            <img
              src="/art/tet-hero-banner.jpg"
              alt="Hội Xuân Đông Hồ ngày Tết"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#FAF3E3]/25 via-[#FAF3E3]/45 to-[#FAF3E3]" />

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pb-1">
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-[#8C1712] drop-shadow-[0_2px_12px_rgba(250,243,227,0.95)]">
                Hội Xuân
              </h1>
              <p className="mt-1.5 max-w-lg text-xs sm:text-sm font-semibold text-[#23140D] bg-[#FAF3E3]/85 backdrop-blur-[2px] px-3.5 py-1 rounded-full border border-[#D7C39C]">
                Bầu Cua · Lô Tô 9 Hàng · Xì Dách · Bài Cào 3 Cây
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Entry Form & Overview */}
      <main className="flex-1 max-w-5xl w-full mx-auto safe-x py-4 sm:py-7 safe-bottom">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Action Card (Create / Join) */}
          <section className="lg:col-span-7 paper-card overflow-hidden">
            {/* Tabs */}
            <div className="grid grid-cols-2 border-b border-[#D7C39C] bg-[#F5E9CE]">
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  setError(null);
                }}
                className={`py-3.5 text-sm font-bold border-b-2 transition-colors ${
                  mode === 'create'
                    ? 'border-[#B8221A] text-[#B8221A] bg-[#FFFBF0]'
                    : 'border-transparent text-[#614938] hover:text-[#23140D]'
                }`}
              >
                Tạo Sòng Mới
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('join');
                  setError(null);
                }}
                className={`py-3.5 text-sm font-bold border-b-2 transition-colors ${
                  mode === 'join'
                    ? 'border-[#B8221A] text-[#B8221A] bg-[#FFFBF0]'
                    : 'border-transparent text-[#614938] hover:text-[#23140D]'
                }`}
              >
                Vào Phòng Có Sẵn
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
              {mode === 'join' && (
                <div>
                  <label className="block text-xs font-bold text-[#614938] mb-1.5">
                    Mã phòng (4 ký tự)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="VD: TET8"
                    className="w-full rounded-xl bg-[#FAF3E3] border-2 border-[#D7C39C] focus:border-[#B8221A] px-4 py-3 font-display text-2xl font-extrabold tracking-[0.2em] uppercase text-center outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#614938] mb-1.5">
                  Tên của bạn trên bàn
                </label>
                <input
                  type="text"
                  maxLength={24}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Anh Minh, Bé Na, Chú Tư..."
                  className="w-full rounded-xl bg-[#FAF3E3] border border-[#D7C39C] focus:border-[#B8221A] px-4 py-3 text-base font-semibold outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#614938] mb-2">
                  Chọn linh vật Đông Hồ đại diện
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {BAU_CUA_MASCOTS.map((m) => {
                    const selected = avatarId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAvatarId(m.id)}
                        className={`flex flex-col items-center p-1.5 rounded-xl border-2 transition-all bg-[#FAF3E3] ${
                          selected
                            ? 'border-[#B8221A] ring-2 ring-[#B8221A]/20 -translate-y-0.5'
                            : 'border-[#D7C39C] hover:border-[#B8221A]/50'
                        }`}
                      >
                        <img
                          src={m.artUrl}
                          alt={m.name}
                          className="w-full aspect-square object-contain rounded-lg art-blend"
                        />
                        <span className="text-[10px] font-bold mt-0.5 text-[#23140D]">
                          {m.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {mode === 'create' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-[#614938]">
                      Mức quy đổi điểm ban đầu
                    </label>
                    <span className="text-xs font-bold text-[#B8221A] num">
                      1 điểm = {formatVnd(pointValueVnd)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {POINT_RATE_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setPointValueVnd(preset.value)}
                        className={`py-2 px-1 rounded-xl text-xs font-bold num border transition-colors ${
                          pointValueVnd === preset.value
                            ? 'bg-[#B8221A] text-[#FFFBF0] border-[#8C1712]'
                            : 'bg-[#FAF3E3] text-[#23140D] border-[#D7C39C] hover:border-[#B8221A]'
                        }`}
                      >
                        {preset.value / 1000}k
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-[#FCE8E6] border border-[#B8221A]/35 text-xs font-semibold text-[#B8221A]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-vermilion w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl text-base font-bold"
              >
                {loading
                  ? 'Đang mở sòng...'
                  : mode === 'create'
                    ? 'Mở Sòng Hội Xuân'
                    : `Vào Phòng ${roomCode || ''}`}
                <ArrowRight className="w-5 h-5" />
              </button>
            </form>
          </section>

          {/* Right: 4 Games Showcase & Practical Highlights */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="paper-card p-5 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#23140D]">
                Đủ 4 Món Ăn Chơi Ngày Tết
              </h2>

              <div className="space-y-3">
                {[
                  {
                    art: '/art/bowl-lid.jpg',
                    title: 'Bầu Cua Tôm Cá',
                    desc: 'Đặt cửa 6 linh vật Đông Hồ, lắc bát gốm Bát Tràng, tự cộng trừ x1/x2/x3.',
                  },
                  {
                    art: '/art/loto-cage.jpg',
                    title: 'Lô Tô Đầy Đủ 9 Hàng (45 & 90 Số)',
                    desc: 'Vé 3 khung chuẩn chợ Tết (ghép cặp đủ trọn 90 số), giọng Trâm Anh rao đủ 90 câu và gọi tên người thắng.',
                  },
                  {
                    art: '/art/card-back.jpg',
                    title: 'Xì Dách & Bài Cào 3 Cây',
                    desc: 'Đủ Xì Bàng, Ngũ Linh, Cái xét bài từng nhà; Bài Cào có chế độ nặn từng lá cực hồi hộp.',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="flex items-start gap-3 p-2.5 rounded-xl bg-[#FAF3E3] border border-[#E5D7BC]"
                  >
                    <img
                      src={item.art}
                      alt={item.title}
                      className="w-12 h-12 rounded-lg object-cover border border-[#D7C39C] shrink-0"
                    />
                    <div>
                      <div className="text-sm font-bold text-[#23140D]">{item.title}</div>
                      <p className="text-xs text-[#614938] mt-0.5 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="paper-recessed p-4 grid grid-cols-2 gap-3 text-xs text-[#23140D]">
              <div className="flex items-start gap-2">
                <Smartphone className="w-4 h-4 text-[#B8221A] shrink-0 mt-0.5" />
                <span>Vào bằng link hoặc quét QR ngay trên điện thoại</span>
              </div>
              <div className="flex items-start gap-2">
                <Receipt className="w-4 h-4 text-[#1B6B45] shrink-0 mt-0.5" />
                <span>Tự tính cách chuyển khoản ít lượt nhất + VietQR</span>
              </div>
              <div className="flex items-start gap-2">
                <Tv className="w-4 h-4 text-[#1D3A5C] shrink-0 mt-0.5" />
                <span>Có chế độ chiếu TV / Laptop chung cả nhà</span>
              </div>
              <div className="flex items-start gap-2">
                <Users className="w-4 h-4 text-[#C68616] shrink-0 mt-0.5" />
                <span>Chuyển Nhà Cái, đổi trò chơi vẫn giữ nguyên sổ điểm</span>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};
