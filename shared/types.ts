export type GameType = 'lobby' | 'baucua' | 'loto' | 'xidach' | 'baicao';

export type Suit = 'spades' | 'clubs' | 'diamonds' | 'hearts';
export type Rank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export type BauCuaMascot = 'nai' | 'bau' | 'ga' | 'ca' | 'cua' | 'tom';

export interface BankInfo {
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

export interface Player {
  id: string;
  name: string;
  avatarId: string;
  balance: number;
  connected: boolean;
  isBot?: boolean;
  bankInfo?: BankInfo;
  joinedAt: number;
}

export interface RoundRecord {
  id: string;
  roundNumber: number;
  game: Exclude<GameType, 'lobby'>;
  timestamp: number;
  summary: string;
  deltas: Record<string, number>;
}

export interface RoomMessage {
  id: string;
  playerId: string;
  playerName: string;
  avatarId: string;
  text: string;
  timestamp: number;
}

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  points: number;
  vnd: number;
  toBankInfo?: BankInfo;
}

/* ============ BẦU CUA ============ */
export type BauCuaPhase = 'betting' | 'shaking' | 'peeking' | 'revealed';

export interface BauCuaState {
  phase: BauCuaPhase;
  roundNumber: number;
  shakeUntil: number | null;
  bets: Record<string, Partial<Record<BauCuaMascot, number>>>;
  /** True when the current viewer has at least 1 bet tap that can be undone */
  canUndo?: boolean;
  dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot] | null;
  /** Dealer/Host-only dice sent during `peeking` so they can drag-peek ("Hé Bát") before revealing! */
  peekDice?: [BauCuaMascot, BauCuaMascot, BauCuaMascot] | null;
  lastPayouts: Record<string, number>;
  history: Array<{
    round: number;
    dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot];
  }>;
}

/* ============ LÔ TÔ ============ */
export type LotoSheetColor = 'rose' | 'gold' | 'jade' | 'indigo' | 'amber';
export type LotoPhase = 'buying' | 'playing' | 'kinh_window' | 'won';
export type LotoTicketApprovalStatus = 'pending' | 'paid_claimed' | 'approved';
export type LotoSettlementMode = 'cash_qr' | 'ledger';

export interface LotoTicket {
  id: string;
  sheetColor: LotoSheetColor;
  /** Authentic full Vietnamese Lô Tô sheet: 9 rows (3 frames x 3 rows) x 9 columns, 5 numbers/row = 45 distinct numbers */
  grid: (number | null)[][];
  /** Numbers tapped/marked by the player on their phone */
  marked: number[];
  /** True when this sheet is the exact 45-number complement of the previous sheet (covering 1..90 together!) */
  isTwinComplement?: boolean;
  /** Ticket payment approval state controlled by Host when `requireApproval` is enabled */
  approvalStatus?: LotoTicketApprovalStatus;
}

export interface LotoWinner {
  playerId: string;
  playerName: string;
  ticketId: string;
  rowIndex: number;
  rowNumbers: number[];
  payout: number;
}

export interface LotoState {
  phase: LotoPhase;
  roundNumber: number;
  ticketPrice: number;
  /** When true (default), non-host buyers must be approved by Host after paying before drawing starts */
  requireApproval: boolean;
  /** 'cash_qr' = paid upfront cash/QR per round (does NOT double-count into shared Ledger!); 'ledger' = recorded into shared Ledger */
  settlementMode: LotoSettlementMode;
  /** Pot of approved tickets (in points) */
  pot: number;
  /** Total points of unapproved tickets waiting for Host confirmation */
  pendingPot: number;
  approvedTicketCount: number;
  pendingTicketCount: number;
  tickets: Record<string, LotoTicket[]>;
  drawnNumbers: number[];
  currentNumber: number | null;
  currentChant: string | null;
  winners: LotoWinner[];
  /** Timestamp when the 5s Đồng Kinh (shared pot) window closes */
  kinhWindowEndsAt: number | null;
  /** Per-player cooldown timestamp after a false Kinh (5s anti-spam lock) */
  falseKinhCooldownUntil?: number | null;
  /** Players who are 1 number away from Kinh (shown on TV & header for excitement!) */
  waitingPlayers: Array<{ playerId: string; playerName: string; remaining: number }>;
  autoCallSec: number | null;
  lastFalseKinh?: { playerName: string; at: number } | null;
  lastApproved?: { playerName: string; count: number; at: number } | null;
  lastPaidClaim?: { playerName: string; count: number; at: number } | null;
}

/* ============ XÌ DÁCH ============ */
export type XiDachPhase = 'betting' | 'players_turn' | 'dealer_turn' | 'settled';

export type XiDachCategory =
  | 'xi_bang'
  | 'xi_dach'
  | 'ngu_linh'
  | 'du_tuoi'
  | 'non'
  | 'quac'
  | 'quac_nang';

export interface XiDachEval {
  category: XiDachCategory;
  score: number;
  label: string;
  multiplier: number;
}

export interface XiDachPlayerHand {
  bet: number;
  cards: Card[];
  hiddenCount: number;
  status: 'betting' | 'playing' | 'stood' | 'busted' | 'instant' | 'ngu_linh' | 'checked';
  evalInfo?: XiDachEval;
  outcome?: 'win' | 'lose' | 'push';
  payout?: number;
  reason?: string;
  revealedToAll: boolean;
}

export interface XiDachState {
  phase: XiDachPhase;
  roundNumber: number;
  dealerCards: Card[];
  dealerHiddenCount: number;
  dealerRevealed: boolean;
  dealerEval?: XiDachEval;
  hands: Record<string, XiDachPlayerHand>;
  defaultBet: number;
}

/* ============ BÀI CÀO 3 CÂY ============ */
export type BaiCaoMode = 'dealer' | 'pot';
export type BaiCaoPhase = 'betting' | 'peeling' | 'revealed';

export interface BaiCaoEval {
  category: 'sap' | 'ba_tay' | 'diem';
  points: number;
  rankScore: number;
  label: string;
  multiplier: number;
}

export interface BaiCaoPlayerHand {
  bet: number;
  cards: Card[];
  /** Owner-only full 3 cards during `peeling` so the client can render tactile slide-to-peek Nặn Bài at 60fps (never sent to opponents or TV!) */
  squeezeCards?: Card[];
  hiddenCount: number;
  peeledCount: number;
  ready: boolean;
  evalInfo?: BaiCaoEval;
  outcome?: 'win' | 'lose' | 'push';
  payout?: number;
}

export interface BaiCaoState {
  mode: BaiCaoMode;
  phase: BaiCaoPhase;
  roundNumber: number;
  ante: number;
  pot: number;
  hands: Record<string, BaiCaoPlayerHand>;
}

export interface RoomHouseRules {
  /** Xì Bàng (AA) payout multiplier: x2 (default) or x3 */
  xiBangMultiplier: 2 | 3;
  /** When true, Quắc nặng (>27) loses even if the opponent busted 22..27 */
  xiDachHeavyBustPenalty: boolean;
  /** When true, Sáp 3 (3-3-3) beats Sáp Át (A-A-A) in Bài Cào */
  baiCaoSapThreeHighest: boolean;
}

/* ============ ROOM PUBLIC STATE ============ */
export interface RoomPublicState {
  code: string;
  version: number;
  hostId: string;
  dealerId: string;
  activeGame: GameType;
  pointValueVnd: number;
  /** When true, new guests cannot join (returning members still reconnect smoothly) */
  locked: boolean;
  /** Configurable regional Vietnamese Tết house rules */
  houseRules: RoomHouseRules;
  /** Optional compressed QR code image (bank / MoMo / ZaloPay) uploaded by the Host */
  hostQrImage?: string | null;
  /** Optional short caption/note under Host's uploaded QR */
  hostQrNote?: string | null;
  players: Player[];
  messages: RoomMessage[];
  history: RoundRecord[];
  settlements: SettlementTransfer[];
  baucua: BauCuaState;
  loto: LotoState;
  xidach: XiDachState;
  baicao: BaiCaoState;
  createdAt: number;
}

export interface ServerNetworkInfo {
  port: number;
  lanUrls: string[];
  publicUrl: string | null;
  storageMode: 'supabase' | 'memory';
  realtimeMode: 'supabase' | 'sse';
  supabasePublicConfig: {
    url: string;
    publishableKey: string;
  } | null;
  tts: {
    vieneuEnabled: boolean;
    defaultVoice: string;
  };
}
