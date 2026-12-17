export interface TetVoicePreset {
  id: string;
  name: string;
  region: string;
  style: string;
}

/** Curated verified VieNeu v4 voices ideal for Tết Lô Tô & party announcements */
export const TET_VOICE_PRESETS: TetVoicePreset[] = [
  {
    id: 'tram-anh',
    name: 'Trâm Anh',
    region: 'Miền Tây',
    style: 'Thân thương, chuẩn rao Lô Tô',
  },
  {
    id: 'mai-be-phuong',
    name: 'Mai Bé Phương',
    region: 'Miền Nam',
    style: 'Vui nhộn, tự nhiên',
  },
  {
    id: 'adam-top-top',
    name: 'Adam Tốp Tốp',
    region: 'Miền Nam',
    style: 'Hoạt náo, hài hước',
  },
  {
    id: 'the-anh',
    name: 'Thế Anh',
    region: 'Miền Nam',
    style: 'Hùng hồn, vang rõ',
  },
  {
    id: 'chau-thao',
    name: 'Châu Thảo',
    region: 'Miền Bắc',
    style: 'Hoạt ngôn, sắc nét',
  },
  {
    id: 'ban-mai',
    name: 'Ban Mai',
    region: 'Miền Bắc',
    style: 'Rõ ràng, truyền cảm',
  },
];

export const DEFAULT_VIENEU_VOICE = 'tram-anh';
export const DEFAULT_VIENEU_MODEL = 'vieneu-v4';
export const VIENEU_API_BASE = 'https://api.vieneu.io/api/v1';

/** Pre-generated festive cues (0 runtime cost once generated via `npm run generate:voices`) */
export const GAME_AUDIO_CUES: Record<string, string> = {
  'welcome-tet':
    'Chúc mừng năm mới! Chúc cả sòng Hội Xuân vạn sự như ý, đánh đâu thắng đó, lì xì đầy túi!',
  'start-loto':
    'Lồng quay Lô Tô lên nhạc rồi cả nhà ơi! Cầm sẵn bút dò số, chúc cả sòng năm mới đỏ như son!',
  kinh:
    'Kinh rồi! Kinh rồi! Hú hồn chim én, chúc mừng người chiến thắng rinh trọn hũ Lô Tô!',
  'baucua-shake-1':
    'Lắc mạnh tay lên nào! Lạch cạch lạch cạch, đặt đâu trúng đó nha cả nhà!',
  'baucua-shake-2':
    'Bát đã úp rồi, ai còn lăn tăn thì thôi ráng chịu, chuẩn bị mở bát lấy lộc đầu năm!',
  'mo-bat':
    'Mở bát Bầu Cua nào cả nhà ơi! Hồi hộp quá trời quá đất!',
  'xidach-deal-1':
    'Chia bài Xì Dách! Chúc cả nhà lên Xì Bàng, Xì Dách, đừng ai quắc sớm nha!',
  'xidach-deal-2':
    'Bài đã tới tay! Nhớ tính kỹ rồi rút nha, coi chừng quắc cần câu đó!',
  'xidach-instant':
    'Ối giời ơi đỉnh nóc kịch trần! Có người vừa lên hàng khủng ngay từ hai lá đầu tiên!',
  'xidach-ngulinh':
    'Ghê thật sự! Năm lá mà vẫn dưới hai mươi mốt nút, Ngũ Linh ăn gấp đôi luôn!',
  'baicao-deal-1':
    'Chia ba lá bài Cào! Nặn từ từ lấy hên nha, đừng nặn mạnh quá rách bài!',
  'baicao-deal-2':
    'Ba lá định giang sơn! Cả nhà chuẩn bị nặn Sáp với Ba Tây nào!',
};

export type GameAudioCueId = keyof typeof GAME_AUDIO_CUES;

export type AnnouncementTemplate =
  | 'loto_kinh'
  | 'loto_waiting'
  | 'loto_false_kinh'
  | 'baucua_reveal'
  | 'xidach_settle'
  | 'baicao_reveal'
  | 'dealer_changed';

const ALLOWED_VOICES = new Set(TET_VOICE_PRESETS.map((v) => v.id));

// In-process cache + in-flight deduplication so 10 phones in the same room
// requesting the exact same announcement trigger ONLY ONE VieNeu API call!
const audioMemoryCache = new Map<string, Buffer>();
const inFlightRequests = new Map<string, Promise<Buffer>>();

function cleanShort(val: unknown, maxLen = 32): string {
  return String(val ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>`]/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanNum(val: unknown): number {
  const n = Math.round(Number(val) || 0);
  return Math.max(0, Math.min(10_000_000, Math.abs(n)));
}

function pickVariant(variants: string[], rawV: unknown): string {
  const idx = Math.abs(Math.round(Number(rawV) || 0)) % variants.length;
  return variants[idx];
}

/**
 * Builds natural, witty Vietnamese Tết announcements from strict allow-listed templates.
 * Deterministic `v` variant index keeps CDN cache hits identical across all phones in a room!
 */
export function buildAnnouncementText(
  template: string,
  params: Record<string, unknown>
): string {
  const v = params.v;

  switch (template as AnnouncementTemplate) {
    case 'loto_kinh': {
      const name = cleanShort(params.name, 26) || 'người chơi';
      const payout = cleanNum(params.payout);
      if (payout <= 0) {
        return `Kinh rồi! Kinh rồi! Chúc mừng ${name} đã chiến thắng ván Lô Tô này!`;
      }
      return pickVariant(
        [
          `Kinh rồi! Kinh rồi! Chúc mừng ${name} hô Kinh đỉnh cao, ẵm trọn ${payout} điểm hũ Lô Tô, tối nay bao trà sữa cả nhà nha!`,
          `Ôi trời ơi quá hên! ${name} vừa hô Kinh chuẩn không cần chỉnh, hốt trọn ${payout} điểm đầu năm!`,
          `Đầu năm lộc lá đầy tay! Chúc mừng ${name} phá đảo hũ Lô Tô ${payout} điểm, vỗ tay cả nhà ơi!`,
        ],
        v
      );
    }

    case 'loto_waiting': {
      const name = cleanShort(params.name, 26) || 'Một nhà';
      return pickVariant(
        [
          `Căng thẳng quá cả nhà ơi! ${name} chỉ còn thiếu đúng một con số nữa là Kinh rồi!`,
          `Báo động đỏ! ${name} đang đứng tim chờ đúng một số cuối cùng để hốt hũ!`,
          `Coi chừng nha cả sòng! ${name} sát nút lắm rồi, thiếu đúng một em nữa thôi!`,
        ],
        v
      );
    }

    case 'loto_false_kinh': {
      const name = cleanShort(params.name, 26) || 'Ai đó';
      return pickVariant(
        [
          `Úi giời ơi! ${name} vội quá hô Kinh hụt rồi, đeo kính vô dò kỹ lại nha!`,
          `Bắt quả tang ${name} hô Kinh nhầm nha! Làm cả sòng hú hồn chim én!`,
          `Chưa tới số đâu ${name} ơi, Kinh hụt rồi, bình tĩnh hít thở sâu dò tiếp nè!`,
        ],
        v
      );
    }

    case 'baucua_reveal': {
      const dice = cleanShort(params.dice, 40);
      const winner = cleanShort(params.winner, 26);
      const delta = cleanNum(params.delta);
      const dealer = cleanShort(params.dealer, 26);
      const diceStr = dice || 'ba linh vật may mắn';

      if (winner && delta > 0) {
        return pickVariant(
          [
            `Mở bát Bầu Cua! Ra ${diceStr}! Chúc mừng ${winner} trúng đậm ${delta} điểm, quá là có lộc!`,
            `Tèng teng teng! Ra ${diceStr}! ${winner} hốt gọn ${delta} điểm, đầu năm tay thơm dữ thần!`,
            `Mở bát rồi nha! Kết quả là ${diceStr}! ${winner} ăn lớn ${delta} điểm, Nhà Cái khóc thét!`,
          ],
          v
        );
      }
      if (dealer && delta > 0) {
        return pickVariant(
          [
            `Mở bát Bầu Cua! Ra ${diceStr}! Nhà cái ${dealer} cười tít mắt hốt trọn ${delta} điểm!`,
            `Ái chà chà! Ra ${diceStr}! Cửa này Nhà cái ${dealer} cân hết, gom gọn ${delta} điểm!`,
            `Ra ${diceStr} rồi cả nhà ơi! Nhà cái ${dealer} hốt đậm ${delta} điểm, ai gỡ ván sau nhanh lên!`,
          ],
          v
        );
      }
      return `Mở bát Bầu Cua! Kết quả là ${diceStr}! Ván này cả nhà huề nhau vui vẻ!`;
    }

    case 'xidach_settle': {
      const dealer = cleanShort(params.dealer, 26) || 'Nhà Cái';
      const dealerLabel = cleanShort(params.dealerLabel, 30) || 'đủ tuổi';
      const busted = params.busted === '1' || params.busted === true;
      const winner = cleanShort(params.winner, 26);
      const delta = cleanNum(params.delta);

      if (busted) {
        return pickVariant(
          [
            `Khui bài Xì Dách! Nhà cái ${dealer} quắc cần câu rồi, cả làng vỗ tay ăn tiền thôi!`,
            `Toang rồi ông giáo ơi! Nhà cái ${dealer} quắc nặng, phát lì xì sớm cho cả sòng luôn!`,
            `Úi chà! Nhà cái ${dealer} rút lố tay quắc rồi, cả nhà mở cờ trong bụng!`,
          ],
          v
        );
      }
      if (winner && delta > 0) {
        return pickVariant(
          [
            `Khui bài Xì Dách! Nhà cái ${dealer} được ${dealerLabel}. Chúc mừng ${winner} thắng giòn giã ${delta} điểm!`,
            `Lật bài nào! Nhà cái ${dealer} có ${dealerLabel}, nhưng ${winner} cao tay hơn hốt gọn ${delta} điểm!`,
            `Xét bài xong xuôi! Nhà cái ${dealer} cầm ${dealerLabel}, riêng ${winner} bứt phá ăn ${delta} điểm!`,
          ],
          v
        );
      }
      return pickVariant(
        [
          `Khui bài Xì Dách! Nhà cái ${dealer} cầm ${dealerLabel}, hốt trọn cả bàn không trượt phát nào!`,
          `Ghê quá đi thôi! Nhà cái ${dealer} lên ${dealerLabel}, cả sòng ngoan ngoãn nộp điểm!`,
          `Nhà cái ${dealer} vững như bàn thạch với ${dealerLabel}, ai muốn gỡ thì tăng cược ván sau nha!`,
        ],
        v
      );
    }

    case 'baicao_reveal': {
      const winner = cleanShort(params.winner, 26);
      const handLabel = cleanShort(params.handLabel, 24);
      const delta = cleanNum(params.delta);
      if (winner && delta > 0) {
        const handPart = handLabel ? ` cầm ${handLabel},` : '';
        return pickVariant(
          [
            `Lật bài Cào ba cây! Chúc mừng ${winner}${handPart} ăn gọn ${delta} điểm, quá đỉnh!`,
            `Ngửa bài nào cả nhà ơi! ${winner}${handPart} lật kèo ngoạn mục, bỏ túi ${delta} điểm!`,
            `Tay vàng trong làng nặn bài! ${winner}${handPart} hốt trọn ${delta} điểm đầu xuân!`,
          ],
          v
        );
      }
      return 'Lật bài Cào ba cây! Ván này cả bàn hoà nhau vui vẻ, chia lại làm ván mới!';
    }

    case 'dealer_changed': {
      const name = cleanShort(params.name, 26) || 'Chủ sòng mới';
      return pickVariant(
        [
          `Bàn giao ngôi vương! Từ ván này ${name} chính thức lên làm Nhà Cái cân cả sòng nha!`,
          `Đổi gió đầu năm! Mời ${name} lên ghế Nhà Cái, chuẩn bị bao lì xì cho cả nhà nha!`,
        ],
        v
      );
    }

    default:
      throw new Error('Mẫu thông báo giọng đọc không hợp lệ.');
  }
}

export function getVieNeuConfig() {
  const apiKey = (process.env.VIENEU_API_KEY || '').trim();
  const defaultVoice = (process.env.VIENEU_VOICE || DEFAULT_VIENEU_VOICE).trim();
  const model = (process.env.VIENEU_MODEL || DEFAULT_VIENEU_MODEL).trim();
  const baseUrl = (process.env.VIENEU_API_BASE || VIENEU_API_BASE).trim().replace(/\/$/, '');

  return {
    enabled: Boolean(apiKey),
    apiKey,
    defaultVoice,
    model,
    baseUrl,
  };
}

export function sanitizeVoiceId(requested?: string): string {
  const cfg = getVieNeuConfig();
  if (!requested) return cfg.defaultVoice;
  const clean = requested.trim();
  if (ALLOWED_VOICES.has(clean) || clean === cfg.defaultVoice) {
    return clean;
  }
  return cfg.defaultVoice;
}

export async function synthesizeVieNeuMp3(
  text: string,
  voiceId?: string
): Promise<Buffer> {
  const cfg = getVieNeuConfig();
  if (!cfg.enabled) {
    throw new Error('Chưa cấu hình VIENEU_API_KEY trên server.');
  }

  const voice = sanitizeVoiceId(voiceId);
  const cacheKey = `${cfg.model}|${voice}|${text}`;

  const cached = audioMemoryCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightRequests.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const response = await fetch(`${cfg.baseUrl}/audio/speech`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: cfg.model,
        voice,
        input: text,
        response_format: 'mp3',
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(
        `VieNeu API lỗi (${response.status}): ${errText.slice(0, 180) || response.statusText}`
      );
    }

    const arrayBuf = await response.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length < 100) {
      throw new Error('VieNeu trả về file âm thanh rỗng.');
    }

    if (audioMemoryCache.size > 200) {
      const firstKey = audioMemoryCache.keys().next().value;
      if (firstKey) audioMemoryCache.delete(firstKey);
    }
    audioMemoryCache.set(cacheKey, buf);
    return buf;
  })();

  inFlightRequests.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}
