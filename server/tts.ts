export type VoiceRegionGroup = 'south' | 'central' | 'north';

export interface TetVoicePreset {
  id: string;
  name: string;
  region: string;
  group: VoiceRegionGroup;
  fun?: boolean;
  style: string;
}

/**
 * 20 verified VieNeu v4 voices spanning North, Central (Huế / Bình Định / Hà Tĩnh),
 * and South (Sài Gòn / Miền Tây) — from classic Lô Tô callers to comedy hype MCs.
 */
export const TET_VOICE_PRESETS: TetVoicePreset[] = [
  // Miền Nam & Miền Tây
  {
    id: 'tram-anh',
    name: 'Trâm Anh',
    region: 'Miền Tây',
    group: 'south',
    style: 'Thân thương, chuẩn rao Lô Tô',
  },
  {
    id: 'mai-be-phuong',
    name: 'Mai Bé Phương',
    region: 'Miền Nam',
    group: 'south',
    fun: true,
    style: 'Vui nhộn, trẻ trung, bắt trend',
  },
  {
    id: 'adam-top-top',
    name: 'Adam Tốp Tốp',
    region: 'Miền Nam',
    group: 'south',
    fun: true,
    style: 'Hoạt náo, tấu hề cực mạnh',
  },
  {
    id: 'adam-2',
    name: 'Adam Hài',
    region: 'Miền Nam',
    group: 'south',
    fun: true,
    style: 'Tấu hài, pha trò sòng bài',
  },
  {
    id: 'the-anh',
    name: 'Thế Anh',
    region: 'Miền Nam',
    group: 'south',
    style: 'Hùng hồn, vang rõ như loa hội chợ',
  },
  {
    id: 'dang-quan',
    name: 'Đăng Quân',
    region: 'Miền Nam',
    group: 'south',
    style: 'Sôi động, truyền cảm, giàu năng lượng',
  },
  {
    id: 'tuong-vy',
    name: 'Tưởng Vy',
    region: 'Miền Nam',
    group: 'south',
    style: 'Ngọt ngào, gần gũi, dễ mến',
  },
  {
    id: 'binh-bon',
    name: 'Bình Bon',
    region: 'Miền Nam',
    group: 'south',
    fun: true,
    style: 'Lầy lội, hài hước cực vui',
  },
  {
    id: 'my-meo',
    name: 'My Méo',
    region: 'Miền Nam',
    group: 'south',
    fun: true,
    style: 'Nhí nhảnh, tinh nghịch, vui tươi',
  },

  // Miền Trung (Huế · Bình Định · Hà Tĩnh)
  {
    id: 'yen-nhi-hue',
    name: 'Yến Nhi',
    region: 'Huế',
    group: 'central',
    style: 'Dịu dàng, ấm áp chuẩn cố đô',
  },
  {
    id: 'trung-anh',
    name: 'Trung Anh',
    region: 'Huế',
    group: 'central',
    style: 'Nhấn nhá có cảm xúc, nhanh nhạy',
  },
  {
    id: 'trung-dung',
    name: 'Trung Dũng',
    region: 'Bình Định',
    group: 'central',
    style: 'Chân chất, gần gũi, mộc mạc',
  },
  {
    id: 'thanh-sen',
    name: 'Thành Sen',
    region: 'Hà Tĩnh',
    group: 'central',
    style: 'Thân quen, giòn giã miền Trung',
  },

  // Miền Bắc
  {
    id: 'chau-thao',
    name: 'Châu Thảo',
    region: 'Miền Bắc',
    group: 'north',
    style: 'Hoạt ngôn, sắc nét, cuốn hút',
  },
  {
    id: 'ban-mai',
    name: 'Ban Mai',
    region: 'Miền Bắc',
    group: 'north',
    style: 'Rõ ràng, sang trọng, chuẩn MC',
  },
  {
    id: 'nho-ngot-ngao',
    name: 'Nhỏ Ngọt Ngào',
    region: 'Miền Bắc',
    group: 'north',
    fun: true,
    style: 'Ngọt ngào, nói chuyện siêu vui',
  },
  {
    id: 'nam-nung-niu',
    name: 'Nam Bựa',
    region: 'Miền Bắc',
    group: 'north',
    fun: true,
    style: 'Vui nhộn, bựa, cà khịa cực gắt',
  },
  {
    id: 'thien-minh',
    name: 'Thiện Minh',
    region: 'Miền Bắc',
    group: 'north',
    style: 'Trầm ấm, truyền cảm, dẫn chuyện hay',
  },
  {
    id: 'thai-duy-binh',
    name: 'Thái Duy Bình',
    region: 'Miền Bắc',
    group: 'north',
    style: 'Hoạt ngôn, khí thế, sôi nổi',
  },
  {
    id: 'ngoc-tuan',
    name: 'Ngọc Tuấn',
    region: 'Miền Bắc',
    group: 'north',
    style: 'Chững chạc, uy tín, sang sòng',
  },
];

export const VOICE_TROUPE_POOLS: Record<string, string[]> = {
  auto: TET_VOICE_PRESETS.map((v) => v.id),
  'mix-fun': TET_VOICE_PRESETS.filter((v) => v.fun).map((v) => v.id),
  'mix-south': TET_VOICE_PRESETS.filter((v) => v.group === 'south').map((v) => v.id),
  'mix-central': TET_VOICE_PRESETS.filter((v) => v.group === 'central').map((v) => v.id),
  'mix-north': TET_VOICE_PRESETS.filter((v) => v.group === 'north').map((v) => v.id),
};

export const DEFAULT_VIENEU_VOICE = 'tram-anh';
export const DEFAULT_VIENEU_MODEL = 'vieneu-v4';
export const VIENEU_API_BASE = 'https://api.vieneu.io/api/v1';

/**
 * 28 pre-generated festive cues (0 runtime cost once generated via `npm run generate:voices`).
 * Each cue is voiced by a DIFFERENT MC from North/Central/South so even offline/static cues
 * sound like a bustling Tết carnival troupe!
 */
export const GAME_AUDIO_CUES: Record<string, string> = {
  'welcome-tet':
    'Chúc mừng năm mới! Chúc cả sòng Hội Xuân vạn sự như ý, đánh đâu thắng đó, lì xì đầy túi!',
  'welcome-tet-2':
    'Tết đến xuân về, chúc bà con cô bác tiền vô như nước sông Đà, tiền ra nhỏ giọt như cà phê phin!',
  'welcome-tet-3':
    'Chào mừng cả nhà đến với Hội Xuân! Năm mới chúc ai cũng đỏ như son, cầm bài là lên hàng khủng!',
  'welcome-tet-4':
    'Kính chúc đại gia đình an khang thịnh vượng, vạn sự hanh thông, tối nay gom lúa đầy bồ nha!',

  'start-loto':
    'Lồng quay Lô Tô lên nhạc rồi cả nhà ơi! Cầm sẵn bút dò số, chúc cả sòng năm mới đỏ như son!',
  'start-loto-2':
    'Khoá quầy bán vé! Bà con tập trung tinh thần, mở to đôi mắt, lồng quay Lô Tô chính thức khởi động!',
  'start-loto-3':
    'Ổn định chỗ ngồi hết chưa cả nhà ơi! Ai dò hụt số ráng chịu nha, lồng quay bắt đầu lăn bánh!',

  kinh:
    'Kinh rồi! Kinh rồi! Hú hồn chim én, chúc mừng người chiến thắng rinh trọn hũ Lô Tô!',
  'kinh-2':
    'Nổ hũ rồi bà con ơi! Ngừng quay, ngừng quay! Xin chúc mừng chủ nhân giải đặc biệt ván Lô Tô này!',

  'baucua-shake-1':
    'Lắc mạnh tay lên nào! Lạch cạch lạch cạch, đặt đâu trúng đó nha cả nhà!',
  'baucua-shake-2':
    'Bát đã úp rồi, ai còn lăn tăn thì thôi ráng chịu, chuẩn bị mở bát lấy lộc đầu năm!',
  'baucua-shake-3':
    'Xóc đều tay cho ra ba con giống nhau luôn nè! Cả nhà cầu nguyện cho linh vật của mình đi nha!',
  'baucua-shake-4':
    'Tiếng hột xí ngầu nghe giòn rụm luôn! Bầu Cua Tôm Cá Gà Nai, cửa nào nổ nhân ba đây ta?',

  'mo-bat':
    'Mở bát Bầu Cua nào cả nhà ơi! Hồi hộp quá trời quá đất!',
  'mo-bat-2':
    'Tèng teng teng! Đếm tới ba là khui bát nha, một, hai, ba, mở bát lấy hên!',

  'xidach-deal-1':
    'Chia bài Xì Dách! Chúc cả nhà lên Xì Bàng, Xì Dách, đừng ai quắc sớm nha!',
  'xidach-deal-2':
    'Bài đã tới tay! Nhớ tính kỹ rồi rút nha, coi chừng quắc cần câu đó!',
  'xidach-deal-3':
    'Lên bài Xì Dách đầu xuân! Mười sáu đủ tuổi, hai mươi mốt kịch trần, ai gan thì kéo Ngũ Linh luôn!',
  'xidach-deal-4':
    'Bắt đầu đấu trí với Nhà Cái nào! Rút khéo tay kẻo hai mươi hai nút là khóc tiếng Mán nha!',

  'xidach-instant':
    'Ối giời ơi đỉnh nóc kịch trần! Có người vừa lên hàng khủng ngay từ hai lá đầu tiên!',
  'xidach-instant-2':
    'Trời ơi tin được không! Xì Bàng Xì Dách xuất hiện rồi, Nhà Cái chuẩn bị tinh thần chung gấp đôi đi!',

  'xidach-ngulinh':
    'Ghê thật sự! Năm lá mà vẫn dưới hai mươi mốt nút, Ngũ Linh ăn gấp đôi luôn!',
  'xidach-ngulinh-2':
    'Xuất sắc quá trời ơi! Ngũ Linh hạ sơn, tay thơm nhất sòng hôm nay gọi tên chủ nhân bộ năm lá!',

  'baicao-deal-1':
    'Chia ba lá bài Cào! Nặn từ từ lấy hên nha, đừng nặn mạnh quá rách bài!',
  'baicao-deal-2':
    'Ba lá định giang sơn! Cả nhà chuẩn bị nặn Sáp với Ba Tây nào!',
  'baicao-deal-3':
    'Bài Cào ba cây siêu tốc! Chín nút là trùm, bù nút là cười trừ nha cả nhà ơi!',
  'baicao-deal-4':
    'Tới công chuyện rồi! Vuốt nhẹ từng góc bài, cầu cho ra Ba Tây hoặc Sáp Át ăn gấp đôi luôn!',

  'loto-approved':
    'Chủ phòng đã nhận tiền và duyệt vé xong xuôi! Chúc bạn ván này dò đâu trúng đó, Kinh nổ hũ luôn!',
};

/** Diverse MC voice assignment per static cue so every event feels alive with North/Central/South accents */
export const GAME_AUDIO_CUE_VOICES: Record<string, string> = {
  'welcome-tet': 'tram-anh',
  'welcome-tet-2': 'adam-top-top',
  'welcome-tet-3': 'chau-thao',
  'welcome-tet-4': 'yen-nhi-hue',
  'start-loto': 'tram-anh',
  'start-loto-2': 'the-anh',
  'start-loto-3': 'mai-be-phuong',
  kinh: 'tram-anh',
  'kinh-2': 'thai-duy-binh',
  'baucua-shake-1': 'tram-anh',
  'baucua-shake-2': 'adam-top-top',
  'baucua-shake-3': 'nam-nung-niu',
  'baucua-shake-4': 'trung-dung',
  'mo-bat': 'tram-anh',
  'mo-bat-2': 'binh-bon',
  'xidach-deal-1': 'tram-anh',
  'xidach-deal-2': 'chau-thao',
  'xidach-deal-3': 'dang-quan',
  'xidach-deal-4': 'nho-ngot-ngao',
  'xidach-instant': 'tram-anh',
  'xidach-instant-2': 'adam-2',
  'xidach-ngulinh': 'tram-anh',
  'xidach-ngulinh-2': 'my-meo',
  'baicao-deal-1': 'tram-anh',
  'baicao-deal-2': 'trung-anh',
  'baicao-deal-3': 'ban-mai',
  'baicao-deal-4': 'tuong-vy',
  'loto-approved': 'thanh-sen',
};

export type GameAudioCueId = keyof typeof GAME_AUDIO_CUES;

export type AnnouncementTemplate =
  | 'loto_kinh'
  | 'loto_waiting'
  | 'loto_false_kinh'
  | 'loto_ticket_approved'
  | 'loto_paid_claimed'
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
          `Nổ hũ tưng bừng! ${name} tay thơm hết phần thiên hạ, rinh gọn ${payout} điểm về ăn Tết lớn luôn!`,
          `Hú hồn chim én! Chúc mừng ${name} chốt đơn thành công ${payout} điểm, cả sòng ngưỡng mộ quá trời!`,
          `Trời ơi đỉnh nóc kịch trần! ${name} vừa hô Kinh vang dội cả xóm, bỏ túi ${payout} điểm ngon ơ!`,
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
          `Ái chà chà! ${name} đang lăm le giật hũ rồi, bà con cầu cho số khác ra lẹ lên!`,
          `Hồi hộp muốn rớt tim luôn! ${name} chỉ cách chiến thắng đúng một con số nữa thôi cả nhà ơi!`,
          `Khẩn cấp khẩn cấp! ${name} sắp nổ hũ tới nơi rồi, mọi người dò kỹ kẻo bị hớt tay trên nha!`,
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
          `Trời đất ơi ${name} làm hết hồn hết vía! Dò thiếu rồi nha, phạt uống một ngụm trà đi!`,
          `Hô Kinh sớm quá ${name} ơi! Bình tĩnh tự tin, chưa đủ năm số cùng hàng đâu nha!`,
        ],
        v
      );
    }

    case 'loto_ticket_approved': {
      const name = cleanShort(params.name, 26) || 'người chơi';
      const count = cleanNum(params.count) || 1;
      return pickVariant(
        [
          `Ting ting! Chủ phòng đã duyệt ${count} tờ vé cho ${name}, chúc ${name} ván này Kinh nổ hũ nha!`,
          `Xác nhận đã thu lúa từ ${name}! ${count} tờ vé đã lên nòng, chuẩn bị dò số lấy hên thôi!`,
          `Chủ phòng chốt đơn ${count} tờ vé cho ${name} rồi nha! Đầu năm đầu tư là có lời liền!`,
          `Quá uy tín! ${name} đã hoàn tất đóng tiền ${count} tờ vé, chúc ${name} tay thơm giật giải!`,
          `Đã duyệt xong ${count} tờ vé may mắn của ${name}! Ván này mà Kinh là nhớ khao cả phòng đó nha!`,
        ],
        v
      );
    }

    case 'loto_paid_claimed': {
      const name = cleanShort(params.name, 26) || 'Một người chơi';
      return pickVariant(
        [
          `Chủ phòng ơi check điện thoại kìa! ${name} báo đã chuyển tiền mua vé Lô Tô rồi nha!`,
          `Ting ting! ${name} vừa báo đã đóng tiền vé, Chủ phòng kiểm tra rồi bấm duyệt cho ${name} liền đi!`,
          `Báo cáo Chủ phòng! ${name} đã gửi tiền vé xong xuôi, đang hóng được duyệt để vô trận nè!`,
          `Khách VIP ${name} đã thanh toán rồi Chủ phòng ơi, mau duyệt vé kẻo nguội tay!`,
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
            `Quá dữ luôn! Ba hột ra ${diceStr}! ${winner} phất lên như diều gặp gió, cộng ngay ${delta} điểm!`,
            `Ối giời ơi đỉnh thật! Ra ${diceStr}! ${winner} đặt đâu trúng đó, rinh ${delta} điểm nhẹ tênh!`,
            `Khui bát lấy lộc! Ra ${diceStr}! Thần Tài vừa gõ cửa ${winner} với ${delta} điểm nóng hổi!`,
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
            `Lộc về tay Cái rồi! Ra ${diceStr}! Nhà cái ${dealer} lắc quá khéo, thu gọn ${delta} điểm!`,
            `Tới công chuyện! Ra ${diceStr}! Nhà cái ${dealer} gom sạch bàn ${delta} điểm, cả nhà phục sát đất!`,
          ],
          v
        );
      }
      return pickVariant(
        [
          `Mở bát Bầu Cua! Kết quả là ${diceStr}! Ván này cả nhà huề nhau vui vẻ!`,
          `Khui bát rồi! Ra ${diceStr}! Ván này hoà khí sinh tài, không ai mất đồng nào!`,
        ],
        v
      );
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
            `Bùng nổ rồi cả nhà ơi! Nhà cái ${dealer} lố điểm quắc luôn, ván này phát tài tập thể!`,
            `Rất tiếc cho Nhà cái ${dealer}, rút quá tay bị quắc rồi, mời cả làng nhận lộc đầu xuân!`,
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
            `Kịch tính quá trời! Dù Nhà cái ${dealer} có ${dealerLabel}, ${winner} vẫn xuất sắc rinh ${delta} điểm!`,
            `Chúc mừng cao thủ ${winner}! Đánh bại ${dealerLabel} của Nhà cái ${dealer}, bỏ túi ${delta} điểm!`,
          ],
          v
        );
      }
      return pickVariant(
        [
          `Khui bài Xì Dách! Nhà cái ${dealer} cầm ${dealerLabel}, hốt trọn cả bàn không trượt phát nào!`,
          `Ghê quá đi thôi! Nhà cái ${dealer} lên ${dealerLabel}, cả sòng ngoan ngoãn nộp điểm!`,
          `Nhà cái ${dealer} vững như bàn thạch với ${dealerLabel}, ai muốn gỡ thì tăng cược ván sau nha!`,
          `Không thể cản nổi Nhà cái ${dealer}! Với ${dealerLabel}, toàn bộ tiền cược đã về một mối!`,
          `Quá khét! Nhà cái ${dealer} chốt hạ ${dealerLabel}, cả làng lắc đầu chịu thua!`,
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
            `Đỉnh của chóp! ${winner}${handPart} đè bẹp cả sòng, cộng thẳng ${delta} điểm vào tài khoản!`,
            `Nặn bài quá mát tay! Chúc mừng ${winner}${handPart} thu về ${delta} điểm ngon lành cành đào!`,
            `Quá dữ dằn! ${winner}${handPart} lên ngôi vương ván này, rinh trọn ${delta} điểm!`,
          ],
          v
        );
      }
      return pickVariant(
        [
          'Lật bài Cào ba cây! Ván này cả bàn hoà nhau vui vẻ, chia lại làm ván mới!',
          'Bất phân thắng bại! Cả sòng huề tiền, chia nhanh ván mới phân thắng thua nào!',
        ],
        v
      );
    }

    case 'dealer_changed': {
      const name = cleanShort(params.name, 26) || 'Chủ sòng mới';
      return pickVariant(
        [
          `Bàn giao ngôi vương! Từ ván này ${name} chính thức lên làm Nhà Cái cân cả sòng nha!`,
          `Đổi gió đầu năm! Mời ${name} lên ghế Nhà Cái, chuẩn bị bao lì xì cho cả nhà nha!`,
          `Chào mừng tân Nhà Cái ${name}! Chúc ${name} lắc đâu trúng đó, cân hết cả làng!`,
          `Lên ngôi rồi ${name} ơi! Giờ ${name} làm Nhà Cái, anh em cứ tự tin đặt mạnh tay vào!`,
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

/**
 * Resolves a requested voice ID or troupe pool (`auto`, `mix-fun`, `mix-south`, `mix-central`, `mix-north`)
 * deterministically using `seed` so all phones & TV in the room get the exact same MC voice per event!
 */
export function sanitizeVoiceId(requested?: string, seed = 0): string {
  const cfg = getVieNeuConfig();
  if (!requested) return cfg.defaultVoice;
  const clean = requested.trim();

  const pool = VOICE_TROUPE_POOLS[clean];
  if (pool && pool.length > 0) {
    const idx = Math.abs(Math.round(Number(seed) || 0)) % pool.length;
    return pool[idx];
  }

  if (ALLOWED_VOICES.has(clean) || clean === cfg.defaultVoice) {
    return clean;
  }
  return cfg.defaultVoice;
}

export async function synthesizeVieNeuMp3(
  text: string,
  voiceId?: string,
  seed = 0
): Promise<Buffer> {
  const cfg = getVieNeuConfig();
  if (!cfg.enabled) {
    throw new Error('Chưa cấu hình VIENEU_API_KEY trên server.');
  }

  const voice = sanitizeVoiceId(voiceId, seed);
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

    if (audioMemoryCache.size > 260) {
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
