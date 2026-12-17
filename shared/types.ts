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
  dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot] | null;
  lastPayouts: Record<string, number>;
  history: Array<{
    round: number;
    dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot];
  }>;
}

/* ============ LÔ TÔ ============ */
export type LotoSheetColor = 'rose' | 'gold' | 'jade' | 'indigo' | 'amber';
export type LotoPhase = 'buying' | 'playing' | 'won';

export interface LotoTicket {
  id: string;
  sheetColor: LotoSheetColor;
  /** Authentic full Vietnamese Lô Tô sheet: 9 rows (3 frames x 3 rows) x 9 columns, 5 numbers/row = 45 distinct numbers */
  grid: (number | null)[][];
  /** Numbers tapped/marked by the player on their phone */
  marked: number[];
  /** True when this sheet is the exact 45-number complement of the previous sheet (covering 1..90 together!) */
  isTwinComplement?: boolean;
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
  pot: number;
  tickets: Record<string, LotoTicket[]>;
  drawnNumbers: number[];
  currentNumber: number | null;
  currentChant: string | null;
  winners: LotoWinner[];
  /** Players who are 1 number away from Kinh (shown on TV & header for excitement!) */
  waitingPlayers: Array<{ playerId: string; playerName: string; remaining: number }>;
  autoCallSec: number | null;
  lastFalseKinh?: { playerName: string; at: number } | null;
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

/* ============ ROOM PUBLIC STATE ============ */
export interface RoomPublicState {
  code: string;
  version: number;
  hostId: string;
  dealerId: string;
  activeGame: GameType;
  pointValueVnd: number;
  players: Player[];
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
