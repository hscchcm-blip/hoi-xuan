import React, { useRef, useState } from 'react';
import {
  X,
  Copy,
  Check,
  QrCode,
  ArrowRight,
  RotateCcw,
  PlusCircle,
  History,
  UserCog,
  Receipt,
  Crown,
  Volume2,
  Upload,
  Trash2,
  Download,
} from 'lucide-react';
import type { BankInfo, RoomPublicState, SettlementTransfer } from '@shared/types';
import {
  POINT_RATE_PRESETS,
  VIET_BANKS,
  buildSettlementSummaryText,
  buildVietQrUrl,
  formatPoints,
  formatVnd,
} from '@shared/ledger';
import { BAU_CUA_MASCOTS } from '@shared/games';
import { emitRoomAction } from '../lib/api';
import { compressQrImageFile } from '../lib/imageCompress';
import { saveProfile } from '../lib/session';
import {
  VOICE_OPTIONS,
  getSelectedVoiceId,
  previewSelectedVoice,
  setSelectedVoiceId,
} from '../lib/sound';
import { PlayerAvatar } from './PlayerAvatar';

interface LedgerModalProps {
  room: RoomPublicState;
  myPlayerId: string;
  initialTab?: 'settle' | 'history' | 'profile';
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const GAME_NAMES: Record<string, string> = {
  baucua: 'Bầu Cua',
  loto: 'Lô Tô',
  xidach: 'Xì Dách',
  baicao: 'Bài Cào',
};

export const LedgerModal: React.FC<LedgerModalProps> = ({
  room,
  myPlayerId,
  initialTab = 'settle',
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'settle' | 'history' | 'profile'>(initialTab);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [activeQrTransfer, setActiveQrTransfer] = useState<SettlementTransfer | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Manual transfer state (Host)
  const [showManual, setShowManual] = useState(false);
  const [fromId, setFromId] = useState(room.players[0]?.id || '');
  const [toId, setToId] = useState(room.players[1]?.id || room.players[0]?.id || '');
  const [manualPoints, setManualPoints] = useState('10');
  const [manualNote, setManualNote] = useState('');

  // Profile / Bank editor state
  const me = room.players.find((p) => p.id === myPlayerId);
  const [editName, setEditName] = useState(me?.name || '');
  const [editAvatar, setEditAvatar] = useState(me?.avatarId || 'ga');
  const [bankCode, setBankCode] = useState(me?.bankInfo?.bankCode || 'VCB');
  const [accountNumber, setAccountNumber] = useState(me?.bankInfo?.accountNumber || '');
  const [accountName, setAccountName] = useState(me?.bankInfo?.accountName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<string>(() => getSelectedVoiceId());
  const [qrNoteInput, setQrNoteInput] = useState(room.hostQrNote ?? '');
  const [uploadingHostQr, setUploadingHostQr] = useState(false);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);

  const isHost = room.hostId === myPlayerId;
  const sortedPlayers = [...room.players].sort((a, b) => b.balance - a.balance);

  const handleUploadHostQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingHostQr(true);
    try {
      const compressed = await compressQrImageFile(file);
      const res = await emitRoomAction('set_host_qr', {
        code: room.code,
        imageDataUrl: compressed,
        note: qrNoteInput.trim() || undefined,
      });
      if (res.ok) {
        onNotify('Đã tải ảnh QR nhận tiền lên phòng!');
      } else if (res.error) {
        onNotify(res.error, true);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không xử lý được ảnh QR.', true);
    } finally {
      setUploadingHostQr(false);
    }
  };

  const handleRemoveHostQr = async () => {
    const res = await emitRoomAction('set_host_qr', {
      code: room.code,
      imageDataUrl: null,
      note: null,
    });
    if (res.ok) {
      setQrNoteInput('');
      onNotify('Đã gỡ ảnh QR của phòng.');
    } else if (res.error) {
      onNotify(res.error, true);
    }
  };

  const handleRateChange = async (rate: number) => {
    const res = await emitRoomAction('set_point_value', {
      code: room.code,
      pointValueVnd: rate,
    });
    if (!res.ok && res.error) onNotify(res.error, true);
  };

  const handleCopySummary = async () => {
    const text = buildSettlementSummaryText(
      room.code,
      room.players,
      room.settlements,
      room.pointValueVnd
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      onNotify('Đã sao chép bảng chốt sổ để dán vào Zalo!');
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      onNotify('Không sao chép được, hãy thử lại.', true);
    }
  };

  const handleManualTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const pts = parseInt(manualPoints, 10);
    if (!pts || pts <= 0 || fromId === toId) {
      onNotify('Chọn 2 người khác nhau và số điểm lớn hơn 0.', true);
      return;
    }
    const res = await emitRoomAction('manual_transfer', {
      code: room.code,
      fromId,
      toId,
      points: pts,
      note: manualNote,
    });
    if (res.ok) {
      onNotify('Đã ghi nhận điều chỉnh điểm vào sổ.');
      setShowManual(false);
      setManualNote('');
    } else if (res.error) {
      onNotify(res.error, true);
    }
  };

  const handleResetScores = async () => {
    const res = await emitRoomAction('reset_scores', { code: room.code });
    if (res.ok) {
      setConfirmReset(false);
      onNotify('Đã chốt sổ và đưa toàn bộ điểm về 0.');
    } else if (res.error) {
      onNotify(res.error, true);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const bankInfo: BankInfo | null = accountNumber.trim()
      ? {
          bankCode,
          accountNumber: accountNumber.trim(),
          accountName: accountName.trim() || editName.trim(),
        }
      : null;

    const res = await emitRoomAction('update_profile', {
      code: room.code,
      name: editName.trim(),
      avatarId: editAvatar,
      bankInfo,
    });
    setSavingProfile(false);
    if (res.ok) {
      saveProfile({
        name: editName.trim() || me?.name || 'Khách',
        avatarId: editAvatar,
        bankInfo: bankInfo ?? undefined,
      });
      onNotify('Đã cập nhật hồ sơ và thông tin nhận VietQR.');
    } else if (res.error) {
      onNotify(res.error, true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#23140D]/60 sm:p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="paper-card w-full sm:max-w-xl max-h-[90vh] flex flex-col overflow-hidden rounded-b-none sm:rounded-b-[14px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#D7C39C] bg-[#F5E9CE] shrink-0">
          <div>
            <h2 className="font-display text-xl font-bold text-[#23140D]">
              Sổ Điểm & Chia Tiền Tết
            </h2>
            <p className="text-xs text-[#614938] mt-0.5 num">
              Quy đổi hiện tại: 1 điểm = {formatVnd(room.pointValueVnd)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#E5D3AF] text-[#614938]"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation tabs */}
        <div className="grid grid-cols-3 border-b border-[#D7C39C] bg-[#FAF3E3] px-3 pt-2 gap-1.5 shrink-0">
          {[
            { id: 'settle' as const, label: 'Chốt Sổ', icon: Receipt },
            { id: 'history' as const, label: `Lịch Sử (${room.history.length})`, icon: History },
            { id: 'profile' as const, label: 'Hồ Sơ / STK', icon: UserCog },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 text-xs sm:text-sm font-semibold rounded-t-lg border-b-2 transition-colors ${
                  active
                    ? 'border-[#B8221A] text-[#B8221A] bg-[#FFFBF0]'
                    : 'border-transparent text-[#614938] hover:text-[#23140D]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {tab === 'settle' && (
            <>
              {/* Exchange Rate selector (Host) */}
              <div className="paper-recessed p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-[#614938]">
                    Mức quy đổi tiền (VNĐ / điểm)
                  </span>
                  {!isHost && (
                    <span className="text-[11px] text-[#614938]">
                      Do Chủ Phòng thiết lập
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {POINT_RATE_PRESETS.map((preset) => {
                    const selected = room.pointValueVnd === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        disabled={!isHost}
                        onClick={() => handleRateChange(preset.value)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold num transition-colors ${
                          selected
                            ? 'bg-[#B8221A] text-[#FFFBF0]'
                            : 'bg-[#FFFBF0] text-[#23140D] border border-[#D7C39C] hover:border-[#B8221A]'
                        } disabled:opacity-70`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optimized Transfers (Min-Cash-Flow) */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="font-display text-lg font-bold text-[#23140D]">
                    Cách Chuyển Tiền Gọn Nhất
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="btn-paper inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                  >
                    {copiedSummary ? (
                      <Check className="w-3.5 h-3.5 text-[#1B6B45]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedSummary ? 'Đã chép' : 'Chép gửi Zalo'}
                  </button>
                </div>

                {room.settlements.length === 0 ? (
                  <div className="paper-recessed p-4 text-center text-sm text-[#614938]">
                    Cả sòng đang huề vốn (0đ) — chưa phát sinh khoản cần chuyển.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {room.settlements.map((t) => {
                      const hasVietQr = Boolean(t.toBankInfo?.accountNumber);
                      const hasHostUploadedQr =
                        t.toId === room.hostId && Boolean(room.hostQrImage);
                      const hasQr = hasVietQr || hasHostUploadedQr;
                      return (
                        <div
                          key={`${t.fromId}-${t.toId}`}
                          className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#FFFBF0] border border-[#D7C39C]"
                        >
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-bold text-[#B8221A]">{t.fromName}</span>
                            <ArrowRight className="w-4 h-4 text-[#614938]" />
                            <span className="font-bold text-[#1B6B45]">{t.toName}</span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <div className="text-right">
                              <div className="font-bold text-sm num text-[#23140D]">
                                {formatVnd(t.vnd)}
                              </div>
                              <div className="text-[11px] text-[#614938] num">
                                {t.points} điểm
                              </div>
                            </div>
                            {hasQr ? (
                              <button
                                type="button"
                                onClick={() => setActiveQrTransfer(t)}
                                className="btn-indigo inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                {hasVietQr ? 'VietQR' : 'Ảnh QR'}
                              </button>
                            ) : (
                              <span
                                title="Người nhận chưa nhập số tài khoản hoặc ảnh QR trong mục Hồ Sơ"
                                className="text-[11px] px-2 py-1 rounded-md bg-[#EFE3C8] text-[#614938]"
                              >
                                Chưa có STK
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Active VietQR or Host Uploaded QR Display */}
                {activeQrTransfer &&
                  (activeQrTransfer.toBankInfo ||
                    (activeQrTransfer.toId === room.hostId && room.hostQrImage)) && (
                    <div className="mt-3 p-4 rounded-xl bg-[#FFFDF7] border-2 border-[#1D3A5C] flex flex-col items-center gap-2.5">
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-bold text-[#1D3A5C]">
                          Chuyển khoản: {activeQrTransfer.fromName} → {activeQrTransfer.toName}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveQrTransfer(null)}
                          className="text-xs text-[#614938] underline"
                        >
                          Ẩn mã
                        </button>
                      </div>
                      {activeQrTransfer.toBankInfo ? (
                        <>
                          <img
                            src={buildVietQrUrl(
                              activeQrTransfer.toBankInfo,
                              activeQrTransfer.vnd,
                              `Chot so Hoi Xuan ${room.code} ${activeQrTransfer.fromName}`
                            )}
                            alt="Mã chuyển khoản VietQR"
                            className="w-56 h-auto rounded-lg border border-[#D7C39C]"
                          />
                          <div className="text-xs text-center text-[#614938] num">
                            {activeQrTransfer.toBankInfo.bankCode} ·{' '}
                            <strong>{activeQrTransfer.toBankInfo.accountNumber}</strong> ·{' '}
                            <strong className="text-[#B8221A]">
                              {formatVnd(activeQrTransfer.vnd)}
                            </strong>
                          </div>
                        </>
                      ) : room.hostQrImage ? (
                        <>
                          <img
                            src={room.hostQrImage}
                            alt="Ảnh QR nhận tiền Chủ phòng"
                            className="w-56 max-h-64 object-contain rounded-lg border border-[#D7C39C] bg-white p-1"
                          />
                          <div className="text-xs text-center text-[#614938] num">
                            Số tiền cần chuyển:{' '}
                            <strong className="text-[#B8221A]">
                              {formatVnd(activeQrTransfer.vnd)}
                            </strong>
                            {room.hostQrNote ? ` · ${room.hostQrNote}` : ''}
                          </div>
                          <a
                            href={room.hostQrImage}
                            download={`QR-HoiXuan-${room.code}.jpg`}
                            className="btn-paper inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold no-underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Lưu ảnh QR
                          </a>
                        </>
                      ) : null}
                    </div>
                  )}
              </div>

              {/* Leaderboard */}
              <div>
                <h3 className="font-display text-lg font-bold text-[#23140D] mb-2.5">
                  Bảng Xếp Hạng Đại Gia
                </h3>
                <div className="space-y-1.5">
                  {sortedPlayers.map((p, idx) => {
                    const vnd = p.balance * room.pointValueVnd;
                    const isPositive = p.balance > 0;
                    const isNegative = p.balance < 0;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-[#FFFBF0] border border-[#E3D3B3]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 text-xs font-bold text-[#614938] num text-center">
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
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#23140D] truncate flex items-center gap-1.5">
                              {p.name}
                              {p.id === myPlayerId && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFE3C8] text-[#614938]">
                                  Bạn
                                </span>
                              )}
                            </div>
                            {p.id === room.dealerId && (
                              <div className="text-[11px] text-[#C68616] font-medium flex items-center gap-1">
                                <Crown className="w-3 h-3" /> Đang làm Nhà Cái
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`text-sm font-bold num ${
                              isPositive
                                ? 'text-[#1B6B45]'
                                : isNegative
                                  ? 'text-[#B8221A]'
                                  : 'text-[#614938]'
                            }`}
                          >
                            {formatPoints(p.balance)} điểm
                          </div>
                          <div className="text-[11px] text-[#614938] num">
                            {vnd > 0 ? '+' : ''}
                            {formatVnd(vnd)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Host Ledger Utilities */}
              {isHost && (
                <div className="pt-2 border-t border-[#D7C39C] space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setShowManual((v) => !v)}
                      className="btn-paper inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      Ghi sổ thủ công (ngoài ván)
                    </button>
                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="btn-paper inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#B8221A]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Xoá sổ về 0
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleResetScores}
                          className="btn-vermilion px-3 py-2 rounded-lg text-xs font-semibold"
                        >
                          Xác nhận xoá toàn bộ điểm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="btn-paper px-3 py-2 rounded-lg text-xs font-semibold"
                        >
                          Huỷ
                        </button>
                      </div>
                    )}
                  </div>

                  {showManual && (
                    <form
                      onSubmit={handleManualTransfer}
                      className="paper-recessed p-3.5 space-y-2.5"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#614938] mb-1">
                            Người trả điểm
                          </label>
                          <select
                            value={fromId}
                            onChange={(e) => setFromId(e.target.value)}
                            className="w-full rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-2.5 py-2 text-xs"
                          >
                            {room.players.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#614938] mb-1">
                            Người nhận điểm
                          </label>
                          <select
                            value={toId}
                            onChange={(e) => setToId(e.target.value)}
                            className="w-full rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-2.5 py-2 text-xs"
                          >
                            {room.players.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={1}
                          value={manualPoints}
                          onChange={(e) => setManualPoints(e.target.value)}
                          placeholder="Số điểm"
                          className="rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-3 py-2 text-xs num"
                        />
                        <input
                          type="text"
                          value={manualNote}
                          onChange={(e) => setManualNote(e.target.value)}
                          placeholder="Ghi chú (tuỳ chọn)"
                          className="rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-3 py-2 text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn-vermilion w-full py-2 rounded-lg text-xs font-semibold"
                      >
                        Ghi vào sổ điểm
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'history' && (
            <div className="space-y-2.5">
              {room.history.length === 0 ? (
                <div className="paper-recessed p-6 text-center text-sm text-[#614938]">
                  Chưa có ván nào được chốt điểm. Hãy bắt đầu chơi để sổ tự động ghi lại từng ván!
                </div>
              ) : (
                room.history.map((rec) => {
                  const timeStr = new Date(rec.timestamp).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-xl bg-[#FFFBF0] border border-[#D7C39C] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#F5E2B3] text-[#7A4B08]">
                          {GAME_NAMES[rec.game] ?? rec.game}
                        </span>
                        <span className="text-[11px] text-[#614938] num">{timeStr}</span>
                      </div>
                      <div className="text-sm font-semibold text-[#23140D]">
                        {rec.summary}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {Object.entries(rec.deltas).map(([pid, delta]) => {
                          const pName =
                            room.players.find((p) => p.id === pid)?.name ?? 'Người chơi';
                          return (
                            <span
                              key={pid}
                              className={`text-xs font-semibold px-2 py-0.5 rounded-full num ${
                                delta > 0
                                  ? 'bg-[#E1F3E8] text-[#1B6B45]'
                                  : 'bg-[#FCE8E6] text-[#B8221A]'
                              }`}
                            >
                              {pName}: {formatPoints(delta)}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#614938] mb-1.5">
                  Tên hiển thị trong phòng
                </label>
                <input
                  type="text"
                  maxLength={24}
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFBF0] border border-[#D7C39C] px-3.5 py-2.5 text-sm font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#614938] mb-2">
                  Linh vật đại diện Đông Hồ
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {BAU_CUA_MASCOTS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setEditAvatar(m.id)}
                      className={`p-1 rounded-xl border-2 transition-all bg-[#FAF3E3] ${
                        editAvatar === m.id
                          ? 'border-[#B8221A] ring-2 ring-[#B8221A]/25 scale-105'
                          : 'border-[#D7C39C]'
                      }`}
                    >
                      <img
                        src={m.artUrl}
                        alt={m.name}
                        className="w-full aspect-square object-cover rounded-lg"
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Voice Picker for all 4 games */}
              <div className="paper-recessed p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-[#23140D] flex items-center gap-1.5">
                      <Volume2 className="w-4 h-4 text-[#B8221A]" />
                      Giọng MC Hội Xuân (20 Giọng 3 Miền)
                    </h4>
                    <p className="text-xs text-[#614938] mt-0.5">
                      Chế độ Tự động xoay tua 20 MC Bắc – Trung – Nam & câu rao đổi liên tục không ngán!
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <select
                    value={selectedVoice}
                    onChange={(e) => {
                      setSelectedVoice(e.target.value);
                      setSelectedVoiceId(e.target.value);
                    }}
                    className="flex-1 min-w-0 rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-3 py-2 text-xs sm:text-sm font-semibold text-[#23140D]"
                  >
                    <optgroup label="Xoay tua nhiều MC (Khuyên dùng)">
                      {VOICE_OPTIONS.filter((o) => o.group === 'troupe').map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Miền Nam & Miền Tây">
                      {VOICE_OPTIONS.filter((o) => o.group === 'south').map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Miền Trung & Huế">
                      {VOICE_OPTIONS.filter((o) => o.group === 'central').map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Miền Bắc">
                      {VOICE_OPTIONS.filter((o) => o.group === 'north').map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    onClick={() => previewSelectedVoice()}
                    className="btn-paper inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-bold text-[#B8221A] shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Nghe thử
                  </button>
                </div>
              </div>

              {/* Host QR Upload right inside Profile as well */}
              {isHost && (
                <div className="paper-recessed p-4 space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#23140D] flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-[#B8221A]" />
                      Ảnh Mã QR Nhận Tiền Của Chủ Phòng
                    </h4>
                    <p className="text-xs text-[#614938] mt-0.5">
                      Tải ảnh QR ngân hàng / MoMo lên phòng để người mua vé Lô Tô hoặc chốt sổ quét chuyển trực tiếp.
                    </p>
                  </div>
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadHostQr}
                    className="hidden"
                  />
                  {room.hostQrImage ? (
                    <div className="flex items-start gap-3">
                      <img
                        src={room.hostQrImage}
                        alt="Ảnh QR Chủ phòng"
                        className="w-24 h-24 rounded-xl bg-white border border-[#D7C39C] p-1 object-contain shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-2">
                        <input
                          type="text"
                          maxLength={90}
                          value={qrNoteInput}
                          onChange={(e) => setQrNoteInput(e.target.value)}
                          placeholder="Ghi chú (VD: VCB / MoMo - Minh)"
                          className="w-full rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={uploadingHostQr}
                            onClick={() => qrFileInputRef.current?.click()}
                            className="btn-paper inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {uploadingHostQr ? 'Đang nén...' : 'Đổi ảnh'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await emitRoomAction('set_host_qr', {
                                code: room.code,
                                note: qrNoteInput.trim() || null,
                              });
                              if (res.ok) onNotify('Đã lưu ghi chú QR.');
                            }}
                            className="btn-paper px-2.5 py-1.5 rounded-lg text-xs font-bold"
                          >
                            Lưu ghi chú
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveHostQr}
                            className="btn-paper inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#B8221A]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Gỡ
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingHostQr}
                      onClick={() => qrFileInputRef.current?.click()}
                      className="btn-indigo inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold"
                    >
                      <Upload className="w-4 h-4" />
                      {uploadingHostQr ? 'Đang xử lý ảnh...' : 'Chọn Ảnh QR Ngân Hàng / MoMo'}
                    </button>
                  )}
                </div>
              )}

              <div className="paper-recessed p-4 space-y-3">
                <div>
                  <h4 className="text-sm font-bold text-[#23140D]">
                    Thông tin nhận tiền VietQR (Tuỳ chọn)
                  </h4>
                  <p className="text-xs text-[#614938] mt-0.5">
                    Nhập số tài khoản để cuối buổi ai thua chỉ cần quét VietQR chuyển đúng số tiền cho bạn.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#614938] mb-1">
                    Ngân hàng
                  </label>
                  <select
                    value={bankCode}
                    onChange={(e) => setBankCode(e.target.value)}
                    className="w-full rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-3 py-2 text-sm"
                  >
                    {VIET_BANKS.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.shortName} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#614938] mb-1">
                      Số tài khoản
                    </label>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="VD: 0123456789"
                      className="w-full rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-3 py-2 text-sm num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#614938] mb-1">
                      Tên chủ tài khoản
                    </label>
                    <input
                      type="text"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                      placeholder="NGUYEN VAN A"
                      className="w-full rounded-lg bg-[#FFFBF0] border border-[#D7C39C] px-3 py-2 text-sm uppercase"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="btn-vermilion w-full py-3 rounded-xl text-sm font-bold"
              >
                {savingProfile ? 'Đang lưu...' : 'Lưu Hồ Sơ & Tài Khoản'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
