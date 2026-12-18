import type {
  BaiCaoEval,
  BauCuaMascot,
  Card,
  LotoSheetColor,
  LotoTicket,
  Rank,
  RoomHouseRules,
  Suit,
  XiDachEval,
  XiDachPlayerHand,
} from './types.js';

export const DEFAULT_HOUSE_RULES: RoomHouseRules = {
  xiBangMultiplier: 2,
  xiDachHeavyBustPenalty: false,
  baiCaoSapThreeHighest: false,
};

/* =========================================================
 * 1. BẦU CUA TÔM CÁ
 * ========================================================= */

export interface BauCuaMascotInfo {
  id: BauCuaMascot;
  name: string;
  shortName: string;
  artUrl: string;
  rhyme: string;
  accentHex: string;
}

export const BAU_CUA_MASCOTS: BauCuaMascotInfo[] = [
  {
    id: 'nai',
    name: 'Nai',
    shortName: 'Nai',
    artUrl: '/art/nai.jpg',
    rhyme: 'Nai vàng ngơ ngác đón xuân sang',
    accentHex: '#B87616',
  },
  {
    id: 'bau',
    name: 'Bầu',
    shortName: 'Bầu',
    artUrl: '/art/bau.jpg',
    rhyme: 'Bầu bí thương nhau chung một giàn',
    accentHex: '#1E6B47',
  },
  {
    id: 'ga',
    name: 'Gà',
    shortName: 'Gà',
    artUrl: '/art/ga.jpg',
    rhyme: 'Gà trống gáy vang chào năm mới',
    accentHex: '#C2271D',
  },
  {
    id: 'ca',
    name: 'Cá',
    shortName: 'Cá',
    artUrl: '/art/ca.jpg',
    rhyme: 'Cá chép vượt vũ môn hoá rồng',
    accentHex: '#1D3A5C',
  },
  {
    id: 'cua',
    name: 'Cua',
    shortName: 'Cua',
    artUrl: '/art/cua.jpg',
    rhyme: 'Cua đồng kẹp chặt lộc đầy nhà',
    accentHex: '#A91F18',
  },
  {
    id: 'tom',
    name: 'Tôm',
    shortName: 'Tôm',
    artUrl: '/art/tom.jpg',
    rhyme: 'Tôm son uốn lượn rước bình an',
    accentHex: '#C84B1D',
  },
];

export const BAU_CUA_IDS: BauCuaMascot[] = ['nai', 'bau', 'ga', 'ca', 'cua', 'tom'];

export function rollBauCuaDice(): [BauCuaMascot, BauCuaMascot, BauCuaMascot] {
  const pick = () => BAU_CUA_IDS[Math.floor(Math.random() * BAU_CUA_IDS.length)];
  return [pick(), pick(), pick()];
}

/**
 * Pure zero-sum Bầu Cua payout calculator.
 * For each player's bet `b` on mascot `m` appearing `k` times on the 3 dice:
 *   - k === 0 => player delta -= b, dealer delta += b
 *   - k > 0   => player delta += b * k, dealer delta -= b * k
 * Invariant: sum(Object.values(deltas)) === 0
 */
export function calculateBauCuaPayouts(
  dealerId: string,
  bets: Record<string, Partial<Record<BauCuaMascot, number>>>,
  dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot]
): Record<string, number> {
  const counts: Record<BauCuaMascot, number> = {
    nai: 0,
    bau: 0,
    ga: 0,
    ca: 0,
    cua: 0,
    tom: 0,
  };
  for (const d of dice) {
    counts[d] += 1;
  }

  const deltas: Record<string, number> = {};
  let dealerNet = 0;

  for (const [playerId, mascotBets] of Object.entries(bets)) {
    if (playerId === dealerId) continue;
    let playerNet = 0;
    for (const mascot of BAU_CUA_IDS) {
      const wager = mascotBets?.[mascot] ?? 0;
      if (wager <= 0) continue;
      const hits = counts[mascot];
      if (hits === 0) {
        playerNet -= wager;
      } else {
        playerNet += wager * hits;
      }
    }
    if (playerNet !== 0) {
      deltas[playerId] = (deltas[playerId] ?? 0) + playerNet;
      dealerNet -= playerNet;
    }
  }

  if (dealerNet !== 0) {
    deltas[dealerId] = (deltas[dealerId] ?? 0) + dealerNet;
  }

  return deltas;
}

/* =========================================================
 * 2. LÔ TÔ 90 SỐ (AUTHENTIC 3x9 VIETNAMESE TICKET & RAO LÔ TÔ)
 * ========================================================= */

export const LOTO_COLORS: LotoSheetColor[] = ['rose', 'gold', 'jade', 'indigo', 'amber'];

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getColBounds(col: number): { min: number; max: number; size: number } {
  const min = col === 0 ? 1 : col * 10;
  const max = col === 8 ? 90 : col * 10 + 9;
  return { min, max, size: max - min + 1 };
}

/**
 * Builds a single 3x9 frame (15 numbers, 5 per row) given exact column counts (each 1..3, summing to 15)
 * and the exact pool of numbers per column for this frame.
 */
function buildSingleLotoFrame(
  frameColCounts: number[],
  frameColNumbers: number[][]
): (number | null)[][] {
  const rowHasCol: boolean[][] = [
    new Array<boolean>(9).fill(false),
    new Array<boolean>(9).fill(false),
    new Array<boolean>(9).fill(false),
  ];
  const rowTotals = [0, 0, 0];

  const colOrder = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(
    (a, b) => frameColCounts[b] - frameColCounts[a]
  );

  for (const col of colOrder) {
    const count = frameColCounts[col];
    const rows = shuffleArray([0, 1, 2]).sort(
      (a, b) => rowTotals[a] - rowTotals[b]
    );
    for (let k = 0; k < count; k++) {
      const r = rows[k];
      rowHasCol[r][col] = true;
      rowTotals[r]++;
    }
  }

  const grid: (number | null)[][] = [
    new Array<number | null>(9).fill(null),
    new Array<number | null>(9).fill(null),
    new Array<number | null>(9).fill(null),
  ];

  for (let col = 0; col < 9; col++) {
    const sorted = [...frameColNumbers[col]].sort((a, b) => a - b);
    let idx = 0;
    for (let r = 0; r < 3; r++) {
      if (rowHasCol[r][col]) {
        grid[r][col] = sorted[idx++];
      }
    }
  }

  return grid;
}

/**
 * Partitions per-column total counts (each in 3..8, summing to 45) across 3 frames
 * such that every frame sums to 15 and every cell is in 1..3.
 * Mathematically guaranteed to succeed on first pass with zero backtracking.
 */
function partitionColumnTotalsInto3Frames(colTotals: number[]): number[][] {
  const frames: number[][] = [
    new Array<number>(9).fill(1),
    new Array<number>(9).fill(1),
    new Array<number>(9).fill(1),
  ];
  const frameSums = [9, 9, 9];

  const colOrder = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(
    (a, b) => colTotals[b] - colTotals[a]
  );

  for (const col of colOrder) {
    const extra = colTotals[col] - 3; // 0..5
    if (extra <= 0) continue;

    // Split `extra` into 3 parts (each 0..2) sorted descending: e.g. 5->[2,2,1], 4->[2,1,1], 3->[1,1,1], 2->[1,1,0], 1->[1,0,0]
    const parts = [0, 0, 0];
    for (let i = 0; i < extra; i++) {
      parts[i % 3]++;
    }
    parts.sort((a, b) => b - a);

    // Assign larger increments to frames with smaller current totals
    const frameOrder = shuffleArray([0, 1, 2]).sort(
      (a, b) => frameSums[a] - frameSums[b]
    );
    for (let k = 0; k < 3; k++) {
      const f = frameOrder[k];
      frames[f][col] += parts[k];
      frameSums[f] += parts[k];
    }
  }

  return frames;
}

/**
 * Generates an authentic FULL Vietnamese Lô Tô sheet:
 * - 9 rows x 9 columns (3 frames x 3 rows, 5 numbers per row = 45 distinct numbers!)
 * - Column 0: 1..9, Col 1: 10..19, ..., Col 8: 80..90
 * - When `complementOf` is provided, generates the EXACT complementary 45 numbers
 *   so the two twin sheets cover ALL 90 numbers (1..90) with ZERO duplicates!
 */
export function generateLotoTicket(
  id: string,
  sheetColor: LotoSheetColor = 'rose',
  complementOf?: LotoTicket
): LotoTicket {
  const chosenByCol: number[][] = Array.from({ length: 9 }, () => []);
  const colTotals = new Array<number>(9).fill(3);

  if (complementOf && complementOf.grid.length === 9) {
    const used = new Set<number>();
    for (const row of complementOf.grid) {
      for (const cell of row) {
        if (cell !== null) used.add(cell);
      }
    }
    let validComplement = true;
    for (let col = 0; col < 9; col++) {
      const { min, max } = getColBounds(col);
      const rem: number[] = [];
      for (let n = min; n <= max; n++) {
        if (!used.has(n)) rem.push(n);
      }
      if (rem.length < 3 || rem.length > 8) {
        validComplement = false;
        break;
      }
      chosenByCol[col] = shuffleArray(rem);
      colTotals[col] = rem.length;
    }
    if (!validComplement || colTotals.reduce((a, b) => a + b, 0) !== 45) {
      return generateLotoTicket(id, sheetColor);
    }
  } else {
    // Pick balanced column totals summing to 45 within twin-safe bounds [3, size - 3]
    let extra = 18; // 9*3 + 18 = 45
    while (extra > 0) {
      const col = Math.floor(Math.random() * 9);
      const maxAllowed = getColBounds(col).size - 3; // col 0: 6, cols 1-7: 7, col 8: 8
      if (colTotals[col] < maxAllowed) {
        colTotals[col]++;
        extra--;
      }
    }

    for (let col = 0; col < 9; col++) {
      const { min, max } = getColBounds(col);
      const pool: number[] = [];
      for (let n = min; n <= max; n++) pool.push(n);
      chosenByCol[col] = shuffleArray(pool).slice(0, colTotals[col]);
    }
  }

  const frameColCounts = partitionColumnTotalsInto3Frames(colTotals);
  const fullGrid: (number | null)[][] = [];

  // Split each column's chosen numbers across the 3 frames
  const colCursors = new Array<number>(9).fill(0);
  for (let f = 0; f < 3; f++) {
    const frameNums: number[][] = Array.from({ length: 9 }, (_, col) => {
      const take = frameColCounts[f][col];
      const slice = chosenByCol[col].slice(colCursors[col], colCursors[col] + take);
      colCursors[col] += take;
      return slice;
    });
    const frameGrid = buildSingleLotoFrame(frameColCounts[f], frameNums);
    fullGrid.push(...frameGrid);
  }

  return {
    id,
    sheetColor,
    grid: fullGrid,
    marked: [],
    isTwinComplement: Boolean(complementOf),
  };
}

export function verifyLotoKinh(
  ticket: LotoTicket,
  drawnNumbers: number[]
): { rowIndex: number; rowNumbers: number[] } | null {
  const drawnSet = new Set(drawnNumbers);
  for (let r = 0; r < ticket.grid.length; r++) {
    const nums = ticket.grid[r].filter((cell): cell is number => cell !== null);
    if (nums.length === 5 && nums.every((n) => drawnSet.has(n))) {
      return { rowIndex: r, rowNumbers: nums };
    }
  }
  return null;
}

export function getTicketMinRemaining(
  ticket: LotoTicket,
  drawnSet: Set<number>
): number {
  let best = 5;
  for (const row of ticket.grid) {
    const nums = row.filter((c): c is number => c !== null);
    const missing = nums.filter((n) => !drawnSet.has(n)).length;
    if (missing < best) best = missing;
  }
  return best;
}

export const LOTO_CHANTS: Record<number, string> = {
  1: 'Một là một, đỉnh cao đứng đầu — con số MỘT!',
  2: 'Đôi đũa có đôi, có cặp có đôi — con số HAI!',
  3: 'Ba chìm bảy nổi chín lênh đênh — con số BA!',
  4: 'Bốn mùa xuân hạ thu đông — con số BỐN!',
  5: 'Năm ngón tay ngoan, năm điều tốt đẹp — con số NĂM!',
  6: 'Sáu câu vọng cổ ngọt ngào — con số SÁU!',
  7: 'Bảy sắc cầu vồng rực rỡ — con số BẢY!',
  8: 'Tám hướng bốn phương đều phát tài — con số TÁM!',
  9: 'Chín nút bài cào, chín tầng mây — con số CHÍN!',
  10: 'Mười phân vẹn mười, tròn trĩnh đầu năm — con số MƯỜI!',
  11: 'Hai cây cột đình đứng cạnh nhau — MƯỜI MỘT!',
  12: 'Mười hai con giáp đón giao thừa — MƯỜI HAI!',
  13: 'Trăng rằm chưa tới đã mười ba — MƯỜI BA!',
  14: 'Mười bốn trăng tròn lấp ló hiên — MƯỜI BỐN!',
  15: 'Trăng rằm tháng Giêng sáng tỏ sân — MƯỜI LĂM!',
  16: 'Trăng tròn mười sáu tuổi trăng tròn — MƯỜI SÁU!',
  17: 'Bẻ gãy sừng trâu tuổi mười bảy — MƯỜI BẢY!',
  18: 'Mười tám đôi mươi xuân phơi phới — MƯỜI TÁM!',
  19: 'Gần tới đôi mươi rồi đó nghe — MƯỜI CHÍN!',
  20: 'Đôi mươi phơi phới sắc xuân hồng — HAI MƯƠI!',
  21: 'Hai mươi mốt nút, Xì Dách đây rồi — HAI MƯƠI MỐT!',
  22: 'Hai con vịt bơi lội ao làng — HAI MƯƠI HAI!',
  23: 'Ông Công ông Táo về chầu trời — HAI MƯƠI BA!',
  24: 'Hai mươi bốn giờ vui trọn Tết — HAI MƯƠI BỐN!',
  25: 'Hai mươi lăm bánh chưng xanh nồi — HAI MƯƠI LĂM!',
  26: 'Hai sáu dọn nhà đón lộc xuân — HAI MƯƠI SÁU!',
  27: 'Hai bảy chợ hoa rực sắc mai — HAI MƯƠI BẢY!',
  28: 'Hai tám gói giò nấu thịt kho — HAI MƯƠI TÁM!',
  29: 'Hai chín tất niên sum họp nhà — HAI MƯƠI CHÍN!',
  30: 'Đêm ba mươi giao thừa pháo hoa — BA MƯƠI!',
  31: 'Ba mươi mốt bước sang năm mới — BA MƯƠI MỐT!',
  32: 'Ba hai rộn ràng tiếng trống lân — BA MƯƠI HAI!',
  33: 'Ba ba cõng lộc bò vào sân — BA MƯƠI BA!',
  34: 'Ba tư lì xì đỏ thắm tay — BA MƯƠI BỐN!',
  35: 'Ba lăm chúc thọ ông bà khoẻ — BA MƯƠI LĂM!',
  36: 'Ba sáu phố phường rộn rã xuân — BA MƯƠI SÁU!',
  37: 'Ba bảy chè sen mứt gừng thơm — BA MƯƠI BẢY!',
  38: 'Ba tám ông Địa cười hỉ hả — BA MƯƠI TÁM!',
  39: 'Thần Tài nhỏ gõ cửa đầu năm — BA MƯƠI CHÍN!',
  40: 'Bốn mươi vững chãi tựa sơn hà — BỐN MƯƠI!',
  41: 'Bốn mốt tài lộc mở rộng đường — BỐN MƯƠI MỐT!',
  42: 'Bốn hai đôi lứa mãi thuận hoà — BỐN MƯƠI HAI!',
  43: 'Bốn ba câu đối đỏ trước nhà — BỐN MƯƠI BA!',
  44: 'Hai chiếc ghế tựa vững như bàn — BỐN MƯƠI BỐN!',
  45: 'Bốn lăm trà nóng rót mời nhau — BỐN MƯƠI LĂM!',
  46: 'Bốn sáu hoa đào nở rực sân — BỐN MƯƠI SÁU!',
  47: 'Bốn bảy dưa hấu đỏ ngọt thanh — BỐN MƯƠI BẢY!',
  48: 'Bốn tám tứ phát lộc đầy kho — BỐN MƯƠI TÁM!',
  49: 'Bốn chín chưa qua năm ba tới — BỐN MƯƠI CHÍN!',
  50: 'Nửa trăm tròn trịa, cờ tới tay — NĂM MƯƠI!',
  51: 'Năm mốt phơi phới bước lên thềm — NĂM MƯƠI MỐT!',
  52: 'Năm hai lá bài đủ bộ xuân — NĂM MƯƠI HAI!',
  53: 'Năm ba vượt hạn đón bình an — NĂM MƯƠI BA!',
  54: 'Năm tư dân tộc chung một nhà — NĂM MƯƠI BỐN!',
  55: 'Hai ông cầm cuốc gặt mùa vàng — NĂM MƯƠI LĂM!',
  56: 'Năm sáu sinh lộc phát quanh năm — NĂM MƯƠI SÁU!',
  57: 'Năm bảy chúc nhau vạn sự lành — NĂM MƯƠI BẢY!',
  58: 'Năm tám công danh rộng mở đường — NĂM MƯƠI TÁM!',
  59: 'Năm chín sắp tròn sáu chục rồi — NĂM MƯƠI CHÍN!',
  60: 'Sáu mươi năm cuộc đời rực rỡ — SÁU MƯƠI!',
  61: 'Sáu mốt lộc nhất ghé vào nhà — SÁU MƯƠI MỐT!',
  62: 'Sáu hai lộc mãi chẳng rời tay — SÁU MƯƠI HAI!',
  63: 'Sáu ba tỉnh thành cùng vui Tết — SÁU MƯƠI BA!',
  64: 'Sáu tư thuận gió xuôi buồm ra — SÁU MƯƠI BỐN!',
  65: 'Sáu lăm an khang lại thịnh vượng — SÁU MƯƠI LĂM!',
  66: 'Song lộc đôi bên, lộc đầy túi — SÁU MƯƠI SÁU!',
  67: 'Sáu bảy lộc phất tựa cờ bay — SÁU MƯƠI BẢY!',
  68: 'Lộc phát, lộc phát — số đẹp nhất sòng — SÁU MƯƠI TÁM!',
  69: 'Sáu chín âm dương hợp thuận hoà — SÁU MƯƠI CHÍN!',
  70: 'Thất thập cổ lai hy, phúc tràn đầy — BẢY MƯƠI!',
  71: 'Bảy mốt vươn cao đón nắng mai — BẢY MƯƠI MỐT!',
  72: 'Bảy hai phép biến hoá thần thông — BẢY MƯƠI HAI!',
  73: 'Bảy ba tiếng pháo rộn đầu làng — BẢY MƯƠI BA!',
  74: 'Bảy tư quây quần bên mâm cỗ — BẢY MƯƠI BỐN!',
  75: 'Bảy lăm vàng bạc chất đầy rương — BẢY MƯƠI LĂM!',
  76: 'Bảy sáu đi đâu cũng gặp may — BẢY MƯƠI SÁU!',
  77: 'Hai cây gậy ông lão du xuân — BẢY MƯƠI BẢY!',
  78: 'Ông Địa lớn mỉm cười ban phước — BẢY MƯƠI TÁM!',
  79: 'Thần Tài lớn rước lộc về nhà — BẢY MƯƠI CHÍN!',
  80: 'Tám mươi phúc thọ tựa nam sơn — TÁM MƯƠI!',
  81: 'Tám mốt phát nhất, phát đầu năm — TÁM MƯƠI MỐT!',
  82: 'Tám hai phát mãi trọn năm nay — TÁM MƯƠI HAI!',
  83: 'Tám ba phát tài thêm phát lộc — TÁM MƯƠI BA!',
  84: 'Tám tư bốn mùa đều sung túc — TÁM MƯƠI BỐN!',
  85: 'Tám lăm phúc đức để đời sau — TÁM MƯƠI LĂM!',
  86: 'Phát lộc phát tài, tiền vô như nước — TÁM MƯƠI SÁU!',
  87: 'Tám bảy rộn rã tiếng cười giòn — TÁM MƯƠI BẢY!',
  88: 'Song phát, còng số tám phát đôi — TÁM MƯƠI TÁM!',
  89: 'Tám chín sắp tới bến vinh hoa — TÁM MƯƠI CHÍN!',
  90: 'Chín mươi nút kịch trần, ai KINH hô to lên — CHÍN MƯƠI!',
};

export function getLotoChant(num: number): string {
  return LOTO_CHANTS[num] ?? `Con số ${num}!`;
}

const LOTO_MC_OPENERS: string[] = [
  'Cờ ra con mấy, con mấy gì đây!',
  'Bà con cô bác ơi, cầm bút dò kỹ giùm em nha!',
  'Lắc lồng quay đều, xin mời lên sóng con số tiếp theo!',
  'Hú hồn chim én, hồi hộp quá trời quá đất!',
  'Đầu năm lộc lá đầy tay, mời cả sòng đón ngay con số này!',
  'Nghe cho rõ, dò cho chuẩn kẻo lỡ hũ nha cả nhà!',
  'Tèng teng teng, tiếng trống hội xuân vang lên rồi!',
  'Ai đang chờ một số thì nín thở nghe nè!',
];

const LOTO_MC_CLOSERS: string[] = [
  'Ai có đánh dấu liền tay nha!',
  'Có chưa, có chưa cả nhà ơi!',
  'Dò kỹ từng khung coi chừng sót số nha!',
  'Sắp Kinh rồi đó, giữ vững tinh thần!',
  'Cầu được ước thấy, lộc về tới nhà!',
  'Nhớ đánh dấu đỏ tươi lấy hên đầu năm nha!',
];

/**
 * Produces lively spoken variations of a Lô Tô chant (variant 0 = classic chant matching static pack;
 * variants 1..3 combine authentic Tết MC openers & closers deterministically so CDN caches hit!).
 */
export function getLotoChantVariant(num: number, variant = 0): string {
  const base = getLotoChant(num);
  const v = Math.abs(Math.round(Number(variant) || 0)) % 4;
  if (v === 0) return base;

  const opener = LOTO_MC_OPENERS[(num + v * 3) % LOTO_MC_OPENERS.length];
  const closer = LOTO_MC_CLOSERS[(num * 2 + v) % LOTO_MC_CLOSERS.length];

  if (v === 1) return `${opener} ${base}`;
  if (v === 2) return `${base} ${closer}`;
  return `${opener} ${base} ${closer}`;
}

/* =========================================================
 * 3. DECK & SHARED PLAYING CARDS
 * ========================================================= */

export const SUITS: Suit[] = ['spades', 'clubs', 'diamonds', 'hearts'];
export const RANKS: Rank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

export function createShuffledDeck(deckCount = 1): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < deckCount; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({ id: `${d}-${suit}-${rank}`, suit, rank });
      }
    }
  }
  return shuffleArray(cards);
}

/* =========================================================
 * 4. XÌ DÁCH (AUTHENTIC VIETNAMESE BLACKJACK)
 * ========================================================= */

function cardBaseValueXiDach(rank: Rank): number {
  if (rank === 'A') return 1;
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 10;
  return parseInt(rank, 10);
}

/**
 * Evaluates a Vietnamese Xì Dách hand:
 * - 2 cards:
 *     AA => Xì Bàng (x2)
 *     A + (10/J/Q/K) => Xì Dách (x2)
 * - Ace flexibility:
 *     - With 2 cards: Ace can be 1, 10, or 11
 *     - With 3 cards: Ace can be 1, 10, or 11
 *     - With 4 or 5 cards: Ace counts as 1 (authentic VN rule; keeps Ngũ Linh fair!)
 * - 5 cards with score <= 21 => Ngũ Linh (x2)
 * - > 27 => Quắc nặng (bust heavy)
 * - > 21 => Quắc (bust)
 * - < minScore (16 for player, 15 for dealer) => Non (under-age)
 * - else => Đủ tuổi
 */
export function evaluateXiDachHand(
  cards: Card[],
  isDealer = false,
  rules: Partial<RoomHouseRules> = DEFAULT_HOUSE_RULES
): XiDachEval {
  if (cards.length === 2) {
    const [c1, c2] = cards;
    if (c1.rank === 'A' && c2.rank === 'A') {
      const mult = rules.xiBangMultiplier === 3 ? 3 : 2;
      return {
        category: 'xi_bang',
        score: 21,
        label: mult === 3 ? 'Xì Bàng (x3)' : 'Xì Bàng',
        multiplier: mult,
      };
    }
    const isTen = (r: Rank) => r === '10' || r === 'J' || r === 'Q' || r === 'K';
    if (
      (c1.rank === 'A' && isTen(c2.rank)) ||
      (c2.rank === 'A' && isTen(c1.rank))
    ) {
      return {
        category: 'xi_dach',
        score: 21,
        label: 'Xì Dách',
        multiplier: 2,
      };
    }
  }

  // Compute all valid totals considering Aces
  const aceCount = cards.filter((c) => c.rank === 'A').length;
  const nonAceTotal = cards
    .filter((c) => c.rank !== 'A')
    .reduce((sum, c) => sum + cardBaseValueXiDach(c.rank), 0);

  const allowHighAce = cards.length <= 3;
  const aceOptions = allowHighAce ? [1, 10, 11] : [1];

  let possibleTotals = [nonAceTotal];
  for (let i = 0; i < aceCount; i++) {
    const next = new Set<number>();
    for (const total of possibleTotals) {
      for (const opt of aceOptions) {
        next.add(total + opt);
      }
    }
    possibleTotals = Array.from(next);
  }

  // Best score <= 21 if available, otherwise lowest bust score
  const validTotals = possibleTotals.filter((t) => t <= 21).sort((a, b) => b - a);
  const score =
    validTotals.length > 0
      ? validTotals[0]
      : possibleTotals.sort((a, b) => a - b)[0];

  if (cards.length >= 5 && score <= 21) {
    return {
      category: 'ngu_linh',
      score,
      label: `Ngũ Linh (${score})`,
      multiplier: 2,
    };
  }

  if (score > 27) {
    return {
      category: 'quac_nang',
      score,
      label: `Quắc nặng (${score})`,
      multiplier: 1,
    };
  }

  if (score > 21) {
    return {
      category: 'quac',
      score,
      label: `Quắc (${score})`,
      multiplier: 1,
    };
  }

  const minAge = isDealer ? 15 : 16;
  if (score < minAge) {
    return {
      category: 'non',
      score,
      label: `Non (${score})`,
      multiplier: 1,
    };
  }

  return {
    category: 'du_tuoi',
    score,
    label: `${score} điểm`,
    multiplier: 1,
  };
}

export interface XiDachCompareResult {
  outcome: 'win' | 'lose' | 'push';
  /** Net points for the player (negative = player pays dealer) */
  playerDelta: number;
  reason: string;
}

/**
 * Compares Player hand vs Dealer hand using authentic Vietnamese Xì Dách rules.
 */
export function compareXiDachHands(
  playerEval: XiDachEval,
  dealerEval: XiDachEval,
  bet: number,
  rules: Partial<RoomHouseRules> = DEFAULT_HOUSE_RULES
): XiDachCompareResult {
  const rankOrder: Record<string, number> = {
    xi_bang: 4,
    xi_dach: 3,
    ngu_linh: 2,
  };

  const pSpecial = rankOrder[playerEval.category] ?? 0;
  const dSpecial = rankOrder[dealerEval.category] ?? 0;

  // Both special hands
  if (pSpecial > 0 || dSpecial > 0) {
    if (pSpecial > dSpecial) {
      return {
        outcome: 'win',
        playerDelta: bet * playerEval.multiplier,
        reason: `${playerEval.label} thắng ${dealerEval.label}`,
      };
    }
    if (dSpecial > pSpecial) {
      return {
        outcome: 'lose',
        playerDelta: -bet * dealerEval.multiplier,
        reason: `Cái ${dealerEval.label} thắng ${playerEval.label}`,
      };
    }
    // Same special category
    if (playerEval.category === 'ngu_linh' && dealerEval.category === 'ngu_linh') {
      // Vietnamese rule: in Ngũ Linh vs Ngũ Linh, smaller score wins!
      if (playerEval.score < dealerEval.score) {
        return {
          outcome: 'win',
          playerDelta: bet * 2,
          reason: `Ngũ Linh ${playerEval.score} nhỏ hơn thắng Ngũ Linh ${dealerEval.score}`,
        };
      }
      if (playerEval.score > dealerEval.score) {
        return {
          outcome: 'lose',
          playerDelta: -bet * 2,
          reason: `Cái Ngũ Linh ${dealerEval.score} nhỏ hơn thắng Ngũ Linh ${playerEval.score}`,
        };
      }
    }
    return {
      outcome: 'push',
      playerDelta: 0,
      reason: `Hoà cùng ${playerEval.label}`,
    };
  }

  const pBust = playerEval.category === 'quac' || playerEval.category === 'quac_nang';
  const dBust = dealerEval.category === 'quac' || dealerEval.category === 'quac_nang';
  const pNon = playerEval.category === 'non';
  const dNon = dealerEval.category === 'non';

  // Both busted => Push by default, or heavy-bust (>27) penalty if house rule enabled!
  if (pBust && dBust) {
    if (rules.xiDachHeavyBustPenalty) {
      if (playerEval.category === 'quac_nang' && dealerEval.category !== 'quac_nang') {
        return {
          outcome: 'lose',
          playerDelta: -bet,
          reason: `Quắc nặng (${playerEval.score} > 27) bị đền dù Cái quắc ${dealerEval.score}`,
        };
      }
      if (dealerEval.category === 'quac_nang' && playerEval.category !== 'quac_nang') {
        return {
          outcome: 'win',
          playerDelta: bet,
          reason: `Cái quắc nặng (${dealerEval.score} > 27) đền bàn!`,
        };
      }
    }
    return {
      outcome: 'push',
      playerDelta: 0,
      reason: `Cùng quắc (${playerEval.score} vs ${dealerEval.score}) — Hoà`,
    };
  }

  // Player busted, dealer didn't
  if (pBust) {
    return {
      outcome: 'lose',
      playerDelta: -bet,
      reason: `Quắc ${playerEval.score} điểm`,
    };
  }

  // Dealer busted, player didn't
  if (dBust) {
    if (pNon) {
      return {
        outcome: 'push',
        playerDelta: 0,
        reason: `Cái quắc nhưng con dằn non (${playerEval.score}) — Hoà`,
      };
    }
    return {
      outcome: 'win',
      playerDelta: bet,
      reason: `Cái quắc ${dealerEval.score} điểm`,
    };
  }

  // Under-age penalties
  if (pNon && !dNon) {
    return {
      outcome: 'lose',
      playerDelta: -bet,
      reason: `Dằn non (${playerEval.score} < 16 điểm)`,
    };
  }
  if (dNon && !pNon) {
    return {
      outcome: 'win',
      playerDelta: bet,
      reason: `Cái dằn non (${dealerEval.score} < 15 điểm)`,
    };
  }

  // Normal score comparison (16..21 vs 15..21)
  if (playerEval.score > dealerEval.score) {
    return {
      outcome: 'win',
      playerDelta: bet,
      reason: `${playerEval.score} điểm thắng ${dealerEval.score} điểm`,
    };
  }
  if (playerEval.score < dealerEval.score) {
    return {
      outcome: 'lose',
      playerDelta: -bet,
      reason: `${playerEval.score} điểm thua ${dealerEval.score} điểm`,
    };
  }
  return {
    outcome: 'push',
    playerDelta: 0,
    reason: `Hoà ${playerEval.score} điểm`,
  };
}

export type XiDachSettleOutcome =
  | 'all_push'
  | 'dealer_sweep'
  | 'dealer_win_clean'
  | 'dealer_win_net'
  | 'dealer_even'
  | 'dealer_lose_net'
  | 'dealer_busted_lose';

export interface XiDachRoundSummary {
  outcome: XiDachSettleOutcome;
  /** Net points for Nhà Cái (>0 = Nhà Cái lời, <0 = Nhà Cái lỗ, 0 = Hoà / Huề vốn) */
  dealerNet: number;
  /** Count of nhà con hands beaten by Nhà Cái (hand.outcome === 'lose') */
  dealerWins: number;
  /** Count of nhà con hands that beat Nhà Cái (hand.outcome === 'win') */
  playerWins: number;
  /** Count of pushed hands (hand.outcome === 'push') */
  pushes: number;
  totalHands: number;
  dealerBusted: boolean;
  topWinnerId: string | null;
  topWinnerDelta: number;
}

/**
 * Summarizes a settled Xì Dách round from Nhà Cái's perspective so voice announcements,
 * dealer summary badges, and SFX always match exact round payouts with zero false-win claims.
 */
export function summarizeXiDachRound(
  hands: Record<string, Pick<XiDachPlayerHand, 'outcome' | 'payout'>>,
  dealerEval?: XiDachEval
): XiDachRoundSummary {
  const dealerBusted =
    dealerEval?.category === 'quac' || dealerEval?.category === 'quac_nang';

  let dealerNet = 0;
  let dealerWins = 0;
  let playerWins = 0;
  let pushes = 0;
  let totalHands = 0;
  let topWinnerId: string | null = null;
  let topWinnerDelta = 0;

  for (const [pid, h] of Object.entries(hands)) {
    totalHands += 1;
    const payout = h.payout ?? 0;
    dealerNet -= payout;

    if (h.outcome === 'win' || (!h.outcome && payout > 0)) {
      playerWins += 1;
      if (payout > topWinnerDelta) {
        topWinnerDelta = payout;
        topWinnerId = pid;
      }
    } else if (h.outcome === 'lose' || (!h.outcome && payout < 0)) {
      dealerWins += 1;
    } else {
      pushes += 1;
    }
  }

  let outcome: XiDachSettleOutcome;
  if (dealerWins === 0 && playerWins === 0) {
    outcome = 'all_push';
  } else if (dealerNet > 0) {
    if (playerWins === 0 && pushes === 0) {
      outcome = 'dealer_sweep';
    } else if (playerWins === 0) {
      outcome = 'dealer_win_clean';
    } else {
      outcome = 'dealer_win_net';
    }
  } else if (dealerNet < 0) {
    outcome = dealerBusted ? 'dealer_busted_lose' : 'dealer_lose_net';
  } else {
    outcome = 'dealer_even';
  }

  return {
    outcome,
    dealerNet,
    dealerWins,
    playerWins,
    pushes,
    totalHands,
    dealerBusted,
    topWinnerId,
    topWinnerDelta,
  };
}

/* =========================================================
 * 5. BÀI CÀO 3 CÂY (CÀO CÁI & CÀO RÙA)
 * ========================================================= */

const FACE_RANKS = new Set<Rank>(['J', 'Q', 'K']);

function cardValueBaiCao(rank: Rank): number {
  if (rank === 'A') return 1;
  if (rank === '10' || FACE_RANKS.has(rank)) return 10;
  return parseInt(rank, 10);
}

function sapRankOrder(rank: Rank, threeHighest = false): number {
  const order: Rank[] = threeHighest
    ? ['2', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '3']
    : ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  return order.indexOf(rank) + 1;
}

/**
 * Evaluates a 3-card Vietnamese Bài Cào hand:
 * - Sáp (3 of a kind) => category 'sap', multiplier 2, rankScore 300 + rankOrder
 * - Ba Tây / Ba Cào (3 face cards J/Q/K) => category 'ba_tay', multiplier 2, rankScore 200
 * - Điểm (sum % 10): 9 nút .. 0 nút (Bù) => category 'diem', multiplier 1, rankScore 0..9
 */
export function evaluateBaiCaoHand(
  cards: Card[],
  rules: Partial<RoomHouseRules> = DEFAULT_HOUSE_RULES
): BaiCaoEval {
  if (cards.length !== 3) {
    return {
      category: 'diem',
      points: 0,
      rankScore: 0,
      label: 'Chưa đủ bài',
      multiplier: 1,
    };
  }

  const [c1, c2, c3] = cards;

  // Check Sáp (Three of a kind)
  if (c1.rank === c2.rank && c2.rank === c3.rank) {
    return {
      category: 'sap',
      points: 10,
      rankScore: 300 + sapRankOrder(c1.rank, Boolean(rules.baiCaoSapThreeHighest)),
      label: `Sáp ${c1.rank}`,
      multiplier: 2,
    };
  }

  // Check Ba Tây (all 3 are J, Q, K)
  if (FACE_RANKS.has(c1.rank) && FACE_RANKS.has(c2.rank) && FACE_RANKS.has(c3.rank)) {
    return {
      category: 'ba_tay',
      points: 10,
      rankScore: 200,
      label: 'Ba Tây',
      multiplier: 2,
    };
  }

  const total =
    cardValueBaiCao(c1.rank) +
    cardValueBaiCao(c2.rank) +
    cardValueBaiCao(c3.rank);
  const points = total % 10;

  return {
    category: 'diem',
    points,
    rankScore: points,
    label: points === 0 ? 'Bù (0 nút)' : `${points} nút`,
    multiplier: 1,
  };
}

/**
 * Settles Bài Cào in `dealer` mode (1 Nhà Cái vs all Nhà Con).
 * Zero-sum verified.
 */
export function settleBaiCaoDealerMode(
  dealerId: string,
  hands: Record<string, { bet: number; evalInfo: BaiCaoEval }>
): {
  deltas: Record<string, number>;
  outcomes: Record<string, { outcome: 'win' | 'lose' | 'push'; payout: number }>;
} {
  const dealerHand = hands[dealerId];
  const deltas: Record<string, number> = {};
  const outcomes: Record<string, { outcome: 'win' | 'lose' | 'push'; payout: number }> = {};

  if (!dealerHand) return { deltas, outcomes };

  let dealerNet = 0;

  for (const [playerId, hand] of Object.entries(hands)) {
    if (playerId === dealerId) continue;
    const bet = hand.bet;
    if (bet <= 0) continue;

    if (hand.evalInfo.rankScore > dealerHand.evalInfo.rankScore) {
      const winAmt = bet * hand.evalInfo.multiplier;
      deltas[playerId] = winAmt;
      dealerNet -= winAmt;
      outcomes[playerId] = { outcome: 'win', payout: winAmt };
    } else if (hand.evalInfo.rankScore < dealerHand.evalInfo.rankScore) {
      const loseAmt = bet * dealerHand.evalInfo.multiplier;
      deltas[playerId] = -loseAmt;
      dealerNet += loseAmt;
      outcomes[playerId] = { outcome: 'lose', payout: -loseAmt };
    } else {
      outcomes[playerId] = { outcome: 'push', payout: 0 };
    }
  }

  if (dealerNet !== 0) {
    deltas[dealerId] = dealerNet;
  }
  outcomes[dealerId] = {
    outcome: dealerNet > 0 ? 'win' : dealerNet < 0 ? 'lose' : 'push',
    payout: dealerNet,
  };

  return { deltas, outcomes };
}

/**
 * Settles Bài Cào in `pot` mode (Cào Rùa — everyone puts in ante, highest rankScore wins pot).
 * If tied, pot splits cleanly (exact integer remainder goes to earliest tied player so zero-sum holds!).
 */
export function settleBaiCaoPotMode(
  hands: Record<string, { bet: number; evalInfo: BaiCaoEval }>
): {
  deltas: Record<string, number>;
  outcomes: Record<string, { outcome: 'win' | 'lose' | 'push'; payout: number }>;
  winnerIds: string[];
} {
  const entries = Object.entries(hands).filter(([, h]) => h.bet > 0);
  const deltas: Record<string, number> = {};
  const outcomes: Record<string, { outcome: 'win' | 'lose' | 'push'; payout: number }> = {};

  if (entries.length === 0) return { deltas, outcomes, winnerIds: [] };

  const totalPot = entries.reduce((sum, [, h]) => sum + h.bet, 0);
  const maxScore = Math.max(...entries.map(([, h]) => h.evalInfo.rankScore));
  const winners = entries.filter(([, h]) => h.evalInfo.rankScore === maxScore);
  const winnerIds = winners.map(([id]) => id);

  // Everyone tied => exact push (nobody gains/loses)
  if (winners.length === entries.length) {
    for (const [id] of entries) {
      outcomes[id] = { outcome: 'push', payout: 0 };
    }
    return { deltas, outcomes, winnerIds };
  }

  const baseShare = Math.floor(totalPot / winners.length);
  let remainder = totalPot - baseShare * winners.length;

  for (const [id, hand] of entries) {
    const isWinner = winnerIds.includes(id);
    if (isWinner) {
      const share = baseShare + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      const net = share - hand.bet;
      if (net !== 0) deltas[id] = net;
      outcomes[id] = { outcome: net >= 0 ? 'win' : 'lose', payout: net };
    } else {
      const net = -hand.bet;
      deltas[id] = net;
      outcomes[id] = { outcome: 'lose', payout: net };
    }
  }

  return { deltas, outcomes, winnerIds };
}
