import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, Sparkles, X } from 'lucide-react';
import type { GameType, RoomPublicState } from '@shared/types';
import { emitRoomAction } from '../lib/api';
import { PlayerAvatar } from './PlayerAvatar';

interface ChatDrawerProps {
  room: RoomPublicState;
  myPlayerId: string;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const QUICK_BANTER: Record<GameType, string[]> = {
  lobby: [
    'Chúc mừng năm mới cả nhà!',
    'Vô sòng lẹ đi mọi người ơi!',
    'Tối nay ai bao trà sữa đây?',
    'Đầu năm lì xì nhẹ tay thôi nha!',
    'Hôm nay tay thơm dữ thần!',
    'Bắt đầu chơi đi Chủ phòng ơi!',
  ],
  baucua: [
    'Lắc mạnh tay lên Nhà Cái!',
    'Mở bát đi hồi hộp quá!',
    'Ra 3 con giống nhau ăn x3 đi!',
    'Nhà Cái phát lì xì sớm nào!',
    'Đặt đâu trúng đó nha cả nhà!',
    'Cửa này chắc chắn nổ!',
  ],
  loto: [
    'Quay lẹ đi Chủ phòng ơi!',
    'Còn đúng 1 số nữa là KINH!!',
    'Chờ nãy giờ chưa thấy số nào!',
    'Đừng ai Kinh trước tui nha!',
    'Trời ơi mém nữa là Kinh hụt!',
    'Duyệt vé lẹ đi Chủ phòng ơi!',
  ],
  xidach: [
    'Xì Bàng Xì Dách đâu lên tiếng!',
    'Coi chừng quắc cần câu đó!',
    'Rút thêm đi sợ gì!',
    'Nhà Cái dằn non đúng không?',
    'Xin nhẹ 5 lá Ngũ Linh nè!',
    'Khui bài đi Nhà Cái ơi!',
  ],
  baicao: [
    'Nặn từ từ kẻo rách bài nha!',
    'Xin nhẹ 9 nút ăn cả sòng!',
    'Ba Tây hay Sáp đây trời ơi!',
    'Bù nút rồi cười trừ thôi!',
    'Lật bài đi hồi hộp quá!',
    'Góp gà mạnh tay lên cả nhà!',
  ],
};

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  room,
  myPlayerId,
  onClose,
  onNotify,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const messages = room.messages ?? [];
  const quickLines = QUICK_BANTER[room.activeGame] ?? QUICK_BANTER.lobby;

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendText = async (raw: string) => {
    const text = raw.trim();
    if (!text || sending) return;
    setSending(true);
    const res = await emitRoomAction('send_message', {
      code: room.code,
      text,
    });
    setSending(false);
    if (res.ok) {
      setDraft('');
    } else if (res.error) {
      onNotify(res.error, true);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendText(draft);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#23140D]/55 sm:p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="paper-card w-full sm:max-w-md h-[82vh] sm:h-[78vh] max-h-[680px] flex flex-col overflow-hidden rounded-b-none sm:rounded-b-[14px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#D7C39C] bg-[#F5E9CE] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#B8221A] text-[#FFFBF0] flex items-center justify-center shrink-0 shadow-xs">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#23140D] leading-tight">
                Bình Luận Sòng · {room.code}
              </h2>
              <p className="text-[11px] text-[#614938]">
                Cà khịa vui vẻ · hiện trực tiếp trên điện thoại & TV
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#E5D3AF] text-[#614938] shrink-0"
            aria-label="Đóng bình luận"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#FAF3E3]/70">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 space-y-2">
              <div className="w-11 h-11 rounded-full bg-[#F5E2B3] text-[#8C1712] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <p className="font-display text-base font-bold text-[#23140D]">
                Chưa có ai mở hàng cà khịa!
              </p>
              <p className="text-xs text-[#614938] max-w-xs">
                Bấm nhanh câu gợi ý bên dưới hoặc gõ lời chúc Tết / chọc ghẹo cả sòng cho rôm rả nha!
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const isMe = m.playerId === myPlayerId;
              const isHostSender = m.playerId === room.hostId;
              const isDealerSender = m.playerId === room.dealerId;
              const timeStr = new Date(m.timestamp).toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={m.id}
                  className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  <PlayerAvatar
                    avatarId={m.avatarId}
                    name={m.playerName}
                    size="xs"
                    isDealer={isDealerSender}
                    connected
                  />
                  <div
                    className={`max-w-[78%] space-y-0.5 ${
                      isMe ? 'items-end text-right' : 'items-start text-left'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-1 text-[10px] font-bold text-[#614938] px-1 ${
                        isMe ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <span className="truncate max-w-[140px]">
                        {isMe ? 'Bạn' : m.playerName}
                      </span>
                      {isHostSender && (
                        <span className="px-1 py-0.2 rounded bg-[#B8221A]/12 text-[#B8221A]">
                          Chủ phòng
                        </span>
                      )}
                      <span className="font-normal opacity-75 num">{timeStr}</span>
                    </div>
                    <div
                      className={`inline-block rounded-2xl px-3 py-2 text-xs sm:text-sm font-medium leading-snug break-words text-left shadow-xs ${
                        isMe
                          ? 'bg-[#B8221A] text-[#FFFBF0] rounded-br-sm'
                          : 'bg-[#FFFBF0] text-[#23140D] border border-[#D7C39C] rounded-bl-sm'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Contextual 1-Tap Tết Banter Chips */}
        <div className="border-t border-[#E5D7BC] bg-[#F5E9CE]/70 px-3 pt-2 pb-1.5 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {quickLines.map((line) => (
              <button
                key={line}
                type="button"
                disabled={sending}
                onClick={() => sendText(line)}
                className="shrink-0 px-2.5 py-1 rounded-full bg-[#FFFBF0] hover:bg-[#FFF3CC] border border-[#D7C39C] hover:border-[#C68616] text-[11px] font-semibold text-[#23140D] transition-colors active:scale-95"
              >
                {line}
              </button>
            ))}
          </div>
        </div>

        {/* Message Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 p-3 border-t border-[#D7C39C] bg-[#FFFBF0] safe-bottom shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            maxLength={120}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Gõ bình luận, cà khịa cả sòng..."
            className="flex-1 min-w-0 rounded-xl bg-[#FAF3E3] border border-[#D7C39C] focus:border-[#B8221A] focus:outline-none px-3.5 py-2.5 text-sm text-[#23140D]"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="Gửi bình luận"
            className="btn-vermilion w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
