import crypto from 'node:crypto';
import {
  BAU_CUA_IDS,
  BAU_CUA_MASCOTS,
  DEFAULT_HOUSE_RULES,
  LOTO_COLORS,
  calculateBauCuaPayouts,
  compareXiDachHands,
  createShuffledDeck,
  evaluateBaiCaoHand,
  evaluateXiDachHand,
  generateLotoTicket,
  getLotoChant,
  getTicketMinRemaining,
  rollBauCuaDice,
  settleBaiCaoDealerMode,
  settleBaiCaoPotMode,
  verifyLotoKinh,
} from '../shared/games.js';
import { calculateSettlements } from '../shared/ledger.js';
import type {
  BaiCaoMode,
  BankInfo,
  BauCuaMascot,
  Card,
  GameType,
  LotoSettlementMode,
  LotoTicket,
  LotoTicketApprovalStatus,
  Player,
  RoomHouseRules,
  RoomMessage,
  RoomPublicState,
  RoundRecord,
  XiDachEval,
} from '../shared/types.js';

export interface StoredXiDachHand {
  bet: number;
  cards: Card[];
  status: 'betting' | 'playing' | 'stood' | 'busted' | 'instant' | 'ngu_linh' | 'checked';
  outcome?: 'win' | 'lose' | 'push';
  payout?: number;
  reason?: string;
  revealedToAll: boolean;
}

export interface StoredBaiCaoHand {
  bet: number;
  cards: Card[];
  peeledCount: number;
  ready: boolean;
  outcome?: 'win' | 'lose' | 'push';
  payout?: number;
}

/**
 * 100% JSON-serializable room state stored in Supabase Postgres `rooms.state`
 * (or in-memory when running offline on home Wi-Fi). Zero server timers.
 */
export interface StoredRoom {
  code: string;
  version: number;
  hostId: string;
  dealerId: string;
  activeGame: GameType;
  pointValueVnd: number;
  locked?: boolean;
  houseRules?: RoomHouseRules;
  hostQrImage?: string | null;
  hostQrNote?: string | null;
  players: Player[];
  messages?: RoomMessage[];
  tokenToPlayerId: Record<string, string>;
  history: RoundRecord[];
  createdAt: number;
  lastActivityAt: number;

  baucua: {
    phase: 'betting' | 'shaking' | 'peeking' | 'revealed';
    roundNumber: number;
    shakeUntil: number | null;
    bets: Record<string, Partial<Record<BauCuaMascot, number>>>;
    betOrder?: Record<string, Array<{ mascot: BauCuaMascot; amount: number }>>;
    lastRoundBets: Record<string, Partial<Record<BauCuaMascot, number>>>;
    dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot] | null;
    lastPayouts: Record<string, number>;
    history: Array<{ round: number; dice: [BauCuaMascot, BauCuaMascot, BauCuaMascot] }>;
  };

  loto: {
    phase: 'buying' | 'playing' | 'kinh_window' | 'won';
    roundNumber: number;
    ticketPrice: number;
    requireApproval?: boolean;
    settlementMode?: LotoSettlementMode;
    tickets: Record<string, LotoTicket[]>;
    drawnNumbers: number[];
    remainingPool: number[];
    currentNumber: number | null;
    currentChant: string | null;
    winners: RoomPublicState['loto']['winners'];
    kinhWindowEndsAt?: number | null;
    falseKinhCooldowns?: Record<string, number>;
    autoCallSec: number | null;
    lastFalseKinh: { playerName: string; at: number } | null;
    lastApproved?: { playerName: string; count: number; at: number } | null;
    lastPaidClaim?: { playerName: string; count: number; at: number } | null;
    pendingBotKinhId: string | null;
  };

  xidach: {
    phase: 'betting' | 'players_turn' | 'dealer_turn' | 'settled';
    roundNumber: number;
    deck: Card[];
    dealerCards: Card[];
    dealerRevealed: boolean;
    hands: Record<string, StoredXiDachHand>;
    defaultBet: number;
  };

  baicao: {
    mode: BaiCaoMode;
    phase: 'betting' | 'peeling' | 'revealed';
    roundNumber: number;
    ante: number;
    hands: Record<string, StoredBaiCaoHand>;
  };
}

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const BOT_PROFILES = [
  { name: 'Chú Tư', avatarId: 'nai' },
  { name: 'Cô Ba', avatarId: 'ga' },
  { name: 'Bác Bảy', avatarId: 'bau' },
  { name: 'Út Mười', avatarId: 'ca' },
  { name: 'Anh Hai', avatarId: 'cua' },
  { name: 'Chị Năm', avatarId: 'tom' },
];

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)];
  }
  return code;
}

export function createInitialRoom(params: {
  code: string;
  playerToken: string;
  name: string;
  avatarId?: string;
  pointValueVnd?: number;
  bankInfo?: BankInfo;
}): { room: StoredRoom; playerId: string } {
  const playerId = crypto.randomUUID();
  const cleanName = params.name.trim().slice(0, 24) || 'Chủ Phòng';
  const now = Date.now();

  const player: Player = {
    id: playerId,
    name: cleanName,
    avatarId: params.avatarId || 'ga',
    balance: 0,
    connected: true,
    bankInfo: params.bankInfo,
    joinedAt: now,
  };

  const room: StoredRoom = {
    code: params.code.toUpperCase(),
    version: 1,
    hostId: playerId,
    dealerId: playerId,
    activeGame: 'lobby',
    pointValueVnd:
      params.pointValueVnd && params.pointValueVnd >= 100
        ? Math.round(params.pointValueVnd)
        : 1000,
    locked: false,
    houseRules: { ...DEFAULT_HOUSE_RULES },
    hostQrImage: null,
    hostQrNote: null,
    players: [player],
    messages: [],
    tokenToPlayerId: { [params.playerToken]: playerId },
    history: [],
    createdAt: now,
    lastActivityAt: now,
    baucua: {
      phase: 'betting',
      roundNumber: 1,
      shakeUntil: null,
      bets: {},
      betOrder: {},
      lastRoundBets: {},
      dice: null,
      lastPayouts: {},
      history: [],
    },
    loto: {
      phase: 'buying',
      roundNumber: 1,
      ticketPrice: 10,
      requireApproval: true,
      settlementMode: 'cash_qr',
      tickets: {},
      drawnNumbers: [],
      remainingPool: Array.from({ length: 90 }, (_, i) => i + 1),
      currentNumber: null,
      currentChant: null,
      winners: [],
      kinhWindowEndsAt: null,
      falseKinhCooldowns: {},
      autoCallSec: null,
      lastFalseKinh: null,
      lastApproved: null,
      lastPaidClaim: null,
      pendingBotKinhId: null,
    },
    xidach: {
      phase: 'betting',
      roundNumber: 1,
      deck: [],
      dealerCards: [],
      dealerRevealed: false,
      hands: {},
      defaultBet: 10,
    },
    baicao: {
      mode: 'dealer',
      phase: 'betting',
      roundNumber: 1,
      ante: 10,
      hands: {},
    },
  };

  return { room, playerId };
}

export function joinOrReconnectPlayer(
  room: StoredRoom,
  params: {
    playerToken: string;
    name: string;
    avatarId?: string;
    bankInfo?: BankInfo;
  }
): string {
  const existingId = room.tokenToPlayerId[params.playerToken];
  if (existingId) {
    const existing = room.players.find((p) => p.id === existingId);
    if (existing) {
      existing.connected = true;
      if (params.name.trim()) existing.name = params.name.trim().slice(0, 24);
      if (params.avatarId) existing.avatarId = params.avatarId;
      if (params.bankInfo) existing.bankInfo = params.bankInfo;
      room.lastActivityAt = Date.now();
      return existingId;
    }
  }

  if (room.locked) {
    throw new Error('Phòng đã được Chủ Phòng khoá — nhờ Chủ Phòng mở khoá để vào chơi nhé!');
  }

  if (room.players.length >= 24) {
    throw new Error('Phòng đã đạt tối đa 24 người chơi.');
  }

  const playerId = crypto.randomUUID();
  const cleanName = params.name.trim().slice(0, 24) || `Khách ${room.players.length + 1}`;
  const avatarPool = ['nai', 'bau', 'ga', 'ca', 'cua', 'tom'];
  const player: Player = {
    id: playerId,
    name: cleanName,
    avatarId: params.avatarId || avatarPool[room.players.length % avatarPool.length],
    balance: 0,
    connected: true,
    bankInfo: params.bankInfo,
    joinedAt: Date.now(),
  };

  room.players.push(player);
  room.tokenToPlayerId[params.playerToken] = playerId;
  room.lastActivityAt = Date.now();

  if (room.xidach.phase === 'betting' && playerId !== room.dealerId) {
    room.xidach.hands[playerId] = {
      bet: room.xidach.defaultBet,
      cards: [],
      status: 'betting',
      revealedToAll: false,
    };
  }
  if (room.baicao.phase === 'betting') {
    if (room.baicao.mode === 'pot' || playerId !== room.dealerId) {
      room.baicao.hands[playerId] = {
        bet: room.baicao.ante,
        cards: [],
        peeledCount: 0,
        ready: false,
      };
    }
  }

  return playerId;
}

export function resolvePlayerId(room: StoredRoom, playerToken: string | null): string | null {
  if (!playerToken) return null;
  return room.tokenToPlayerId[playerToken] ?? null;
}

function findPlayer(room: StoredRoom, id: string): Player | undefined {
  return room.players.find((p) => p.id === id);
}

function assertHost(room: StoredRoom, playerId: string) {
  if (room.hostId !== playerId) {
    throw new Error('Chỉ Chủ Phòng mới thực hiện được thao tác này.');
  }
}

function assertDealerOrHost(room: StoredRoom, playerId: string) {
  if (room.dealerId !== playerId && room.hostId !== playerId) {
    throw new Error('Chỉ Nhà Cái hoặc Chủ Phòng mới điều khiển được thao tác này.');
  }
}

function getTicketApprovalStatus(ticket: LotoTicket): LotoTicketApprovalStatus {
  return ticket.approvalStatus ?? 'approved';
}

function isLotoApprovalRequired(room: StoredRoom): boolean {
  return room.loto.requireApproval !== false;
}

function getLotoSettlementMode(room: StoredRoom): LotoSettlementMode {
  if (room.loto.settlementMode === 'ledger' || room.loto.settlementMode === 'cash_qr') {
    return room.loto.settlementMode;
  }
  return isLotoApprovalRequired(room) ? 'cash_qr' : 'ledger';
}

function getRoomHouseRules(room: StoredRoom): RoomHouseRules {
  return {
    xiBangMultiplier: room.houseRules?.xiBangMultiplier === 3 ? 3 : 2,
    xiDachHeavyBustPenalty: Boolean(room.houseRules?.xiDachHeavyBustPenalty),
    baiCaoSapThreeHighest: Boolean(room.houseRules?.baiCaoSapThreeHighest),
  };
}

function applyDeltas(
  room: StoredRoom,
  game: Exclude<GameType, 'lobby'>,
  roundNumber: number,
  summary: string,
  deltas: Record<string, number>
): RoundRecord | undefined {
  const entries = Object.entries(deltas).filter(([, v]) => v !== 0);
  if (entries.length === 0) return undefined;

  const sum = entries.reduce((acc, [, v]) => acc + v, 0);
  if (sum !== 0) {
    deltas[room.dealerId] = (deltas[room.dealerId] ?? 0) - sum;
  }

  for (const [pid, delta] of Object.entries(deltas)) {
    const p = findPlayer(room, pid);
    if (p) p.balance += delta;
  }

  const record: RoundRecord = {
    id: crypto.randomUUID(),
    roundNumber,
    game,
    timestamp: Date.now(),
    summary,
    deltas: { ...deltas },
  };
  room.history.unshift(record);
  if (room.history.length > 100) room.history.length = 100;
  return record;
}

function populateBotBetsForCurrentGame(room: StoredRoom) {
  const bots = room.players.filter((p) => p.isBot);
  if (bots.length === 0) return;

  if (room.activeGame === 'baucua' && room.baucua.phase === 'betting') {
    const chipChoices = [5, 10, 20];
    for (const bot of bots) {
      if (bot.id === room.dealerId) continue;
      if (room.baucua.bets[bot.id] && Object.keys(room.baucua.bets[bot.id]).length > 0) continue;
      const pick1 = BAU_CUA_IDS[crypto.randomInt(BAU_CUA_IDS.length)];
      const pick2 = BAU_CUA_IDS[crypto.randomInt(BAU_CUA_IDS.length)];
      const amt1 = chipChoices[crypto.randomInt(chipChoices.length)];
      room.baucua.bets[bot.id] = { [pick1]: amt1 };
      if (pick2 !== pick1 && crypto.randomInt(2) === 1) {
        room.baucua.bets[bot.id][pick2] = chipChoices[crypto.randomInt(2)];
      }
    }
  }

  if (room.activeGame === 'loto' && room.loto.phase === 'buying') {
    for (const bot of bots) {
      if (!room.loto.tickets[bot.id] || room.loto.tickets[bot.id].length === 0) {
        const color = LOTO_COLORS[crypto.randomInt(LOTO_COLORS.length)];
        const ticket = generateLotoTicket(crypto.randomUUID(), color);
        ticket.approvalStatus = 'approved';
        room.loto.tickets[bot.id] = [ticket];
      }
    }
  }

  if (room.activeGame === 'xidach' && room.xidach.phase === 'betting') {
    for (const bot of bots) {
      if (bot.id === room.dealerId) continue;
      if (!room.xidach.hands[bot.id]) {
        room.xidach.hands[bot.id] = {
          bet: room.xidach.defaultBet,
          cards: [],
          status: 'betting',
          revealedToAll: false,
        };
      }
    }
  }

  if (room.activeGame === 'baicao' && room.baicao.phase === 'betting') {
    for (const bot of bots) {
      if (room.baicao.mode === 'dealer' && bot.id === room.dealerId) continue;
      if (!room.baicao.hands[bot.id]) {
        room.baicao.hands[bot.id] = {
          bet: room.baicao.ante,
          cards: [],
          peeledCount: 0,
          ready: false,
        };
      }
    }
  }
}

function prepareXiDachBetting(room: StoredRoom) {
  room.xidach.phase = 'betting';
  room.xidach.dealerCards = [];
  room.xidach.dealerRevealed = false;
  room.xidach.deck = [];

  const prevBets: Record<string, number> = {};
  for (const [pid, hand] of Object.entries(room.xidach.hands)) {
    prevBets[pid] = hand.bet;
  }

  room.xidach.hands = {};
  for (const player of room.players) {
    if (player.id === room.dealerId) continue;
    room.xidach.hands[player.id] = {
      bet: prevBets[player.id] ?? room.xidach.defaultBet,
      cards: [],
      status: 'betting',
      revealedToAll: false,
    };
  }
}

function prepareBaiCaoBetting(room: StoredRoom) {
  room.baicao.phase = 'betting';
  const prevBets: Record<string, number> = {};
  for (const [pid, h] of Object.entries(room.baicao.hands)) {
    prevBets[pid] = h.bet;
  }
  room.baicao.hands = {};
  for (const p of room.players) {
    if (room.baicao.mode === 'dealer' && p.id === room.dealerId) continue;
    room.baicao.hands[p.id] = {
      bet:
        room.baicao.mode === 'pot'
          ? room.baicao.ante
          : prevBets[p.id] ?? room.baicao.ante,
      cards: [],
      peeledCount: 0,
      ready: false,
    };
  }
}

function finalizeXiDachRound(room: StoredRoom): RoundRecord | undefined {
  room.xidach.phase = 'settled';
  room.xidach.dealerRevealed = true;
  const rules = getRoomHouseRules(room);
  const dealerEval = evaluateXiDachHand(room.xidach.dealerCards, true, rules);

  const deltas: Record<string, number> = {};
  let dealerNet = 0;

  for (const [pid, hand] of Object.entries(room.xidach.hands)) {
    hand.revealedToAll = true;
    if (hand.status !== 'checked') {
      const playerEval = evaluateXiDachHand(hand.cards, false, rules);
      const cmp = compareXiDachHands(playerEval, dealerEval, hand.bet, rules);
      hand.outcome = cmp.outcome;
      hand.payout = cmp.playerDelta;
      hand.reason = cmp.reason;
      hand.status = 'checked';
    }
    const delta = hand.payout ?? 0;
    if (delta !== 0) {
      deltas[pid] = (deltas[pid] ?? 0) + delta;
      dealerNet -= delta;
    }
  }

  if (dealerNet !== 0) {
    deltas[room.dealerId] = (deltas[room.dealerId] ?? 0) + dealerNet;
  }

  const dealerName = findPlayer(room, room.dealerId)?.name ?? 'Nhà Cái';
  return applyDeltas(
    room,
    'xidach',
    room.xidach.roundNumber,
    `Xì Dách #${room.xidach.roundNumber}: Cái ${dealerName} (${dealerEval.label})`,
    deltas
  );
}

function finalizeBaiCaoRound(room: StoredRoom): RoundRecord | undefined {
  room.baicao.phase = 'revealed';
  const rules = getRoomHouseRules(room);

  const evaluated: Record<
    string,
    { bet: number; evalInfo: ReturnType<typeof evaluateBaiCaoHand> }
  > = {};
  for (const [pid, hand] of Object.entries(room.baicao.hands)) {
    hand.peeledCount = 3;
    hand.ready = true;
    evaluated[pid] = {
      bet: hand.bet,
      evalInfo: evaluateBaiCaoHand(hand.cards, rules),
    };
  }

  let deltas: Record<string, number> = {};
  let summary = '';

  if (room.baicao.mode === 'dealer') {
    const res = settleBaiCaoDealerMode(room.dealerId, evaluated);
    deltas = res.deltas;
    for (const [pid, out] of Object.entries(res.outcomes)) {
      if (room.baicao.hands[pid]) {
        room.baicao.hands[pid].outcome = out.outcome;
        room.baicao.hands[pid].payout = out.payout;
      }
    }
    const dealerEval = evaluated[room.dealerId]?.evalInfo;
    const dealerName = findPlayer(room, room.dealerId)?.name ?? 'Nhà Cái';
    summary = `Bài Cào Cái #${room.baicao.roundNumber}: Cái ${dealerName} (${dealerEval?.label ?? ''})`;
  } else {
    const res = settleBaiCaoPotMode(evaluated);
    deltas = res.deltas;
    for (const [pid, out] of Object.entries(res.outcomes)) {
      if (room.baicao.hands[pid]) {
        room.baicao.hands[pid].outcome = out.outcome;
        room.baicao.hands[pid].payout = out.payout;
      }
    }
    const winnerNames = res.winnerIds
      .map((id) => findPlayer(room, id)?.name ?? 'Người chơi')
      .join(', ');
    const topEval = res.winnerIds[0] ? evaluated[res.winnerIds[0]]?.evalInfo.label : '';
    summary = `Bài Cào Rùa #${room.baicao.roundNumber}: ${winnerNames} thắng (${topEval})`;
  }

  return applyDeltas(room, 'baicao', room.baicao.roundNumber, summary, deltas);
}

function finalizeLotoWinners(room: StoredRoom): RoundRecord | undefined {
  const winners = room.loto.winners;
  if (winners.length === 0) return undefined;

  room.loto.phase = 'won';
  room.loto.kinhWindowEndsAt = null;
  room.loto.autoCallSec = null;
  room.loto.pendingBotKinhId = null;

  let totalPot = 0;
  const deltas: Record<string, number> = {};
  for (const [pid, tList] of Object.entries(room.loto.tickets)) {
    const approvedCount = tList.filter((t) => getTicketApprovalStatus(t) === 'approved').length;
    if (approvedCount === 0) continue;
    const cost = approvedCount * room.loto.ticketPrice;
    totalPot += cost;
    deltas[pid] = (deltas[pid] ?? 0) - cost;
  }

  // Split totalPot cleanly across all Đồng Kinh winners (integer split + remainder 1pt to earlier claimers)
  const baseShare = Math.floor(totalPot / winners.length);
  const remainder = totalPot - baseShare * winners.length;
  winners.forEach((w, idx) => {
    const share = baseShare + (idx < remainder ? 1 : 0);
    w.payout = share;
    deltas[w.playerId] = (deltas[w.playerId] ?? 0) + share;
  });

  const winnerLabel =
    winners.length === 1
      ? `${winners[0].playerName} KINH! (Hàng ${winners[0].rowNumbers.join('-')})`
      : `ĐỒNG KINH (${winners.map((w) => w.playerName).join(' & ')}) chia hũ ${totalPot}đ!`;

  const mode = getLotoSettlementMode(room);
  if (mode === 'cash_qr') {
    // Paid upfront via cash / Host QR — record in history WITHOUT double-counting into shared Ledger!
    const record: RoundRecord = {
      id: crypto.randomUUID(),
      roundNumber: room.loto.roundNumber,
      game: 'loto',
      timestamp: Date.now(),
      summary: `Lô Tô #${room.loto.roundNumber} (Tiền tươi/QR): ${winnerLabel}`,
      deltas: {},
    };
    room.history.unshift(record);
    if (room.history.length > 100) room.history.length = 100;
    return record;
  }

  return applyDeltas(
    room,
    'loto',
    room.loto.roundNumber,
    `Lô Tô #${room.loto.roundNumber}: ${winnerLabel}`,
    deltas
  );
}

function findOtherEligibleLotoWinnerIds(
  room: StoredRoom,
  alreadyWinnerIds: Set<string>
): string[] {
  const others: string[] = [];
  for (const [pid, tList] of Object.entries(room.loto.tickets)) {
    if (alreadyWinnerIds.has(pid)) continue;
    const approved = tList.filter((t) => getTicketApprovalStatus(t) === 'approved');
    if (approved.some((t) => verifyLotoKinh(t, room.loto.drawnNumbers) !== null)) {
      others.push(pid);
    }
  }
  return others;
}

function claimLotoKinhInternal(room: StoredRoom, playerId: string): RoundRecord | undefined {
  const player = findPlayer(room, playerId);
  if (!player) throw new Error('Không tìm thấy người chơi.');

  const now = Date.now();
  const cooldownUntil = room.loto.falseKinhCooldowns?.[playerId] ?? 0;
  if (now < cooldownUntil) {
    const sec = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
    throw new Error(`Bạn vừa hô Kinh hụt — chờ ${sec} giây rồi bấm lại nhé!`);
  }

  if (room.loto.winners.some((w) => w.playerId === playerId)) {
    return undefined;
  }

  const tickets = (room.loto.tickets[playerId] ?? []).filter(
    (t) => getTicketApprovalStatus(t) === 'approved'
  );
  if (tickets.length === 0) {
    throw new Error('Bạn chưa có tờ vé nào được duyệt trong ván này.');
  }

  for (const ticket of tickets) {
    const win = verifyLotoKinh(ticket, room.loto.drawnNumbers);
    if (win) {
      room.loto.autoCallSec = null;
      room.loto.pendingBotKinhId = null;

      room.loto.winners.push({
        playerId,
        playerName: player.name,
        ticketId: ticket.id,
        rowIndex: win.rowIndex,
        rowNumbers: win.rowNumbers,
        payout: 0,
      });

      const claimedSet = new Set(room.loto.winners.map((w) => w.playerId));
      const otherEligible = findOtherEligibleLotoWinnerIds(room, claimedSet);
      // Include bots automatically if they also completed a row in the same draw? No — only open window for human co-winners!
      const otherHumanEligible = otherEligible.filter((pid) => !findPlayer(room, pid)?.isBot);

      if (room.loto.phase === 'playing' && otherHumanEligible.length > 0) {
        room.loto.phase = 'kinh_window';
        room.loto.kinhWindowEndsAt = now + 5000;
        return undefined;
      }

      if (
        room.loto.phase === 'kinh_window' &&
        otherHumanEligible.length > 0 &&
        room.loto.kinhWindowEndsAt &&
        now < room.loto.kinhWindowEndsAt
      ) {
        return undefined;
      }

      return finalizeLotoWinners(room);
    }
  }

  if (!room.loto.falseKinhCooldowns) room.loto.falseKinhCooldowns = {};
  room.loto.falseKinhCooldowns[playerId] = now + 5000;
  room.loto.lastFalseKinh = { playerName: player.name, at: now };
  throw new Error('Kinh hụt rồi! Khoá nút 5 giây — dò kỹ lại nha.');
}

function checkXiDachAdvanceToDealer(room: StoredRoom) {
  if (room.xidach.phase !== 'players_turn') return;
  const stillPlaying = Object.values(room.xidach.hands).some(
    (h) => h.status === 'playing'
  );
  if (!stillPlaying) {
    room.xidach.phase = 'dealer_turn';
  }
}

function playXiDachBotsSynchronously(room: StoredRoom) {
  if (room.xidach.phase !== 'players_turn') return;
  for (const [pid, hand] of Object.entries(room.xidach.hands)) {
    const p = findPlayer(room, pid);
    if (!p?.isBot || hand.status !== 'playing') continue;
    while (hand.cards.length < 5) {
      const ev = evaluateXiDachHand(hand.cards, false);
      if (ev.score >= 17) break;
      const card = room.xidach.deck.pop();
      if (!card) break;
      hand.cards.push(card);
    }
    const finalEv = evaluateXiDachHand(hand.cards, false);
    if (finalEv.category === 'ngu_linh') {
      hand.status = 'ngu_linh';
      hand.revealedToAll = true;
    } else if (finalEv.category === 'quac' || finalEv.category === 'quac_nang') {
      hand.status = 'busted';
    } else {
      hand.status = 'stood';
    }
  }
  checkXiDachAdvanceToDealer(room);
}

/**
 * Unified serverless-safe action dispatcher.
 * Mutates `room` in-place and returns optional `newRound` record for Postgres `round_history`.
 */
export function applyRoomAction(
  room: StoredRoom,
  playerId: string,
  action: string,
  payload: Record<string, unknown> = {}
): { newRound?: RoundRecord } {
  room.lastActivityAt = Date.now();

  switch (action) {
    /* ---- PROFILE / ROOM / LEDGER ---- */
    case 'update_profile': {
      const player = findPlayer(room, playerId);
      if (!player) throw new Error('Không tìm thấy người chơi.');
      const name = typeof payload.name === 'string' ? payload.name.trim() : '';
      if (name) player.name = name.slice(0, 24);
      if (typeof payload.avatarId === 'string' && payload.avatarId) {
        player.avatarId = payload.avatarId;
      }
      if (payload.bankInfo === null) {
        player.bankInfo = undefined;
      } else if (payload.bankInfo && typeof payload.bankInfo === 'object') {
        const bi = payload.bankInfo as Partial<BankInfo>;
        if (bi.bankCode && bi.accountNumber) {
          player.bankInfo = {
            bankCode: String(bi.bankCode).trim(),
            accountNumber: String(bi.accountNumber).trim(),
            accountName: String(bi.accountName || player.name).trim().toUpperCase(),
          };
        }
      }
      return {};
    }

    case 'set_point_value': {
      assertHost(room, playerId);
      const val = Number(payload.pointValueVnd);
      room.pointValueVnd = Math.max(100, Math.min(10_000_000, Math.round(val || 1000)));
      return {};
    }

    case 'set_host_qr': {
      assertHost(room, playerId);
      if (payload.imageDataUrl === null) {
        room.hostQrImage = null;
        if (payload.note === null || payload.note === '') {
          room.hostQrNote = null;
        }
      } else if (typeof payload.imageDataUrl === 'string') {
        const img = payload.imageDataUrl.trim();
        if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) {
          throw new Error('Ảnh mã QR không hợp lệ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.');
        }
        if (img.length > 260_000) {
          throw new Error('Ảnh mã QR quá nặng (vượt quá 190 KB). Hãy thử ảnh nhỏ hơn.');
        }
        room.hostQrImage = img;
      }
      if (typeof payload.note === 'string') {
        room.hostQrNote = payload.note.trim().slice(0, 90) || null;
      } else if (payload.note === null) {
        room.hostQrNote = null;
      }
      return {};
    }

    case 'send_message': {
      const player = findPlayer(room, playerId);
      if (!player) throw new Error('Không tìm thấy người chơi.');
      const rawText = typeof payload.text === 'string' ? payload.text : '';
      const clean = rawText
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .slice(0, 120);
      if (!clean) {
        throw new Error('Nhập nội dung bình luận trước khi gửi nhé!');
      }
      if (!room.messages) room.messages = [];
      const now = Date.now();
      const lastOwn = [...room.messages].reverse().find((m) => m.playerId === playerId);
      if (lastOwn && now - lastOwn.timestamp < 700) {
        throw new Error('Gửi chậm lại một chút cho cả phòng đọc kịp nha!');
      }
      room.messages.push({
        id: crypto.randomUUID(),
        playerId,
        playerName: player.name,
        avatarId: player.avatarId,
        text: clean,
        timestamp: now,
      });
      if (room.messages.length > 50) {
        room.messages = room.messages.slice(-50);
      }
      return {};
    }

    case 'set_dealer': {
      assertHost(room, playerId);
      const targetId = String(payload.targetDealerId || '');
      if (!findPlayer(room, targetId)) {
        throw new Error('Người chơi được chọn làm cái không tồn tại.');
      }
      room.dealerId = targetId;
      if (room.baucua.phase === 'betting') {
        delete room.baucua.bets[targetId];
        if (room.baucua.betOrder) delete room.baucua.betOrder[targetId];
      }
      if (room.xidach.phase === 'betting') prepareXiDachBetting(room);
      if (room.baicao.phase === 'betting') prepareBaiCaoBetting(room);
      return {};
    }

    case 'set_room_locked': {
      assertHost(room, playerId);
      room.locked = Boolean(payload.locked);
      return {};
    }

    case 'transfer_host': {
      assertHost(room, playerId);
      const targetId = String(payload.targetPlayerId || '');
      const target = findPlayer(room, targetId);
      if (!target || target.isBot) {
        throw new Error('Chỉ có thể chuyển quyền Chủ Phòng cho người chơi thật trong phòng.');
      }
      if (targetId === room.hostId) return {};
      room.hostId = targetId;
      return {};
    }

    case 'remove_player': {
      assertHost(room, playerId);
      const targetId = String(payload.targetPlayerId || '');
      if (targetId === room.hostId) {
        throw new Error('Không thể tự xoá Chủ Phòng — hãy chuyển quyền Chủ Phòng trước.');
      }
      const idx = room.players.findIndex((p) => p.id === targetId);
      if (idx < 0) throw new Error('Không tìm thấy người chơi này.');
      const target = room.players[idx];
      const transferToHost = Boolean(payload.transferBalanceToHost);

      if (target.balance !== 0 && !target.isBot && !transferToHost) {
        throw new Error(
          `${target.name} đang có số dư ${target.balance > 0 ? '+' : ''}${target.balance}đ — hãy xác nhận chuyển số dư về sổ Chủ phòng trước khi xoá.`
        );
      }

      if (target.balance !== 0) {
        const host = findPlayer(room, room.hostId);
        if (host) {
          host.balance += target.balance;
          const activeGame = room.activeGame === 'lobby' ? 'baucua' : room.activeGame;
          const rec: RoundRecord = {
            id: crypto.randomUUID(),
            roundNumber: room.history.length + 1,
            game: activeGame,
            timestamp: Date.now(),
            summary: `Rời phòng: chuyển số dư ${target.balance > 0 ? '+' : ''}${target.balance}đ của ${target.name} sang ${host.name}`,
            deltas: { [room.hostId]: target.balance },
          };
          room.history.unshift(rec);
          if (room.history.length > 100) room.history.length = 100;
        }
      }

      room.players.splice(idx, 1);
      for (const [tok, pid] of Object.entries(room.tokenToPlayerId)) {
        if (pid === targetId) delete room.tokenToPlayerId[tok];
      }
      delete room.baucua.bets[targetId];
      if (room.baucua.betOrder) delete room.baucua.betOrder[targetId];
      delete room.loto.tickets[targetId];
      delete room.xidach.hands[targetId];
      delete room.baicao.hands[targetId];
      if (room.dealerId === targetId) room.dealerId = room.hostId;
      checkXiDachAdvanceToDealer(room);
      return {};
    }

    case 'set_house_rules': {
      assertHost(room, playerId);
      const cur = getRoomHouseRules(room);
      if (payload.xiBangMultiplier === 2 || payload.xiBangMultiplier === 3) {
        cur.xiBangMultiplier = payload.xiBangMultiplier;
      }
      if (typeof payload.xiDachHeavyBustPenalty === 'boolean') {
        cur.xiDachHeavyBustPenalty = payload.xiDachHeavyBustPenalty;
      }
      if (typeof payload.baiCaoSapThreeHighest === 'boolean') {
        cur.baiCaoSapThreeHighest = payload.baiCaoSapThreeHighest;
      }
      room.houseRules = cur;
      return {};
    }

    case 'add_bot': {
      assertHost(room, playerId);
      const currentBots = room.players.filter((p) => p.isBot);
      if (currentBots.length >= 6) {
        throw new Error('Tối đa 6 Bot chơi thử trong một phòng.');
      }
      const usedNames = new Set(room.players.map((p) => p.name));
      const profile =
        BOT_PROFILES.find((bp) => !usedNames.has(bp.name)) ?? {
          name: `Bot Xuân ${currentBots.length + 1}`,
          avatarId: BAU_CUA_IDS[currentBots.length % BAU_CUA_IDS.length],
        };
      const botId = `bot-${crypto.randomUUID().slice(0, 8)}`;
      room.players.push({
        id: botId,
        name: profile.name,
        avatarId: profile.avatarId,
        balance: 0,
        connected: true,
        isBot: true,
        joinedAt: Date.now(),
      });
      populateBotBetsForCurrentGame(room);
      return {};
    }

    case 'remove_bot': {
      assertHost(room, playerId);
      const botId = String(payload.botId || '');
      const idx = room.players.findIndex((p) => p.id === botId && p.isBot);
      if (idx < 0) throw new Error('Chỉ có thể xoá Bot chơi thử.');
      const target = room.players[idx];
      if (target.balance !== 0) {
        const host = findPlayer(room, room.hostId);
        if (host) host.balance += target.balance;
      }
      room.players.splice(idx, 1);
      delete room.baucua.bets[botId];
      delete room.loto.tickets[botId];
      delete room.xidach.hands[botId];
      delete room.baicao.hands[botId];
      if (room.dealerId === botId) room.dealerId = room.hostId;
      return {};
    }

    case 'reset_scores': {
      assertHost(room, playerId);
      for (const p of room.players) p.balance = 0;
      room.history = [];
      return {};
    }

    case 'manual_transfer': {
      assertHost(room, playerId);
      const fromId = String(payload.fromId || '');
      const toId = String(payload.toId || '');
      const pts = Math.round(Number(payload.points) || 0);
      const note = typeof payload.note === 'string' ? payload.note.trim() : '';
      if (fromId === toId || pts <= 0) throw new Error('Thông tin ghi sổ không hợp lệ.');
      const fromP = findPlayer(room, fromId);
      const toP = findPlayer(room, toId);
      if (!fromP || !toP) throw new Error('Không tìm thấy người chơi.');
      const activeGame = room.activeGame === 'lobby' ? 'baucua' : room.activeGame;
      const newRound = applyDeltas(
        room,
        activeGame,
        room.history.length + 1,
        note || `Điều chỉnh sổ: ${fromP.name} → ${toP.name} (${pts}đ)`,
        { [fromId]: -pts, [toId]: pts }
      );
      return { newRound };
    }

    case 'select_game': {
      assertHost(room, playerId);
      const game = String(payload.game || 'lobby') as GameType;
      if (!['lobby', 'baucua', 'loto', 'xidach', 'baicao'].includes(game)) {
        throw new Error('Trò chơi không hợp lệ.');
      }
      room.loto.autoCallSec = null;
      room.activeGame = game;
      if (game === 'baucua' && room.baucua.phase === 'betting') {
        populateBotBetsForCurrentGame(room);
      } else if (game === 'loto' && room.loto.phase === 'buying') {
        populateBotBetsForCurrentGame(room);
      } else if (game === 'xidach' && room.xidach.phase === 'betting') {
        prepareXiDachBetting(room);
        populateBotBetsForCurrentGame(room);
      } else if (game === 'baicao' && room.baicao.phase === 'betting') {
        prepareBaiCaoBetting(room);
        populateBotBetsForCurrentGame(room);
      }
      return {};
    }

    /* ---- BẦU CUA ---- */
    case 'baucua_bet': {
      if (room.baucua.phase !== 'betting') {
        throw new Error('Đã khoá sổ đặt cược, chờ ván sau nhé!');
      }
      if (playerId === room.dealerId) {
        throw new Error('Nhà Cái cân cả bàn — không cần tự đặt cửa.');
      }
      const mascot = String(payload.mascot || '') as BauCuaMascot;
      const amount = Math.round(Number(payload.amount) || 0);
      if (!BAU_CUA_IDS.includes(mascot)) throw new Error('Linh vật không hợp lệ.');
      if (amount <= 0 || amount > 100_000) return {};
      const cur = room.baucua.bets[playerId] ?? {};
      cur[mascot] = (cur[mascot] ?? 0) + amount;
      room.baucua.bets[playerId] = cur;
      if (!room.baucua.betOrder) room.baucua.betOrder = {};
      const order = room.baucua.betOrder[playerId] ?? [];
      order.push({ mascot, amount });
      if (order.length > 50) order.shift();
      room.baucua.betOrder[playerId] = order;
      return {};
    }

    case 'baucua_undo': {
      if (room.baucua.phase !== 'betting') return {};
      const order = room.baucua.betOrder?.[playerId];
      if (!order || order.length === 0) return {};
      const last = order.pop()!;
      const cur = room.baucua.bets[playerId];
      if (cur && cur[last.mascot]) {
        const nextVal = (cur[last.mascot] ?? 0) - last.amount;
        if (nextVal <= 0) delete cur[last.mascot];
        else cur[last.mascot] = nextVal;
        if (Object.keys(cur).length === 0) {
          delete room.baucua.bets[playerId];
        }
      }
      return {};
    }

    case 'baucua_clear': {
      if (room.baucua.phase !== 'betting') return {};
      delete room.baucua.bets[playerId];
      if (room.baucua.betOrder) delete room.baucua.betOrder[playerId];
      return {};
    }

    case 'baucua_repeat': {
      if (room.baucua.phase !== 'betting' || playerId === room.dealerId) return {};
      const prev = room.baucua.lastRoundBets[playerId];
      if (!prev) return {};
      room.baucua.bets[playerId] = { ...prev };
      if (!room.baucua.betOrder) room.baucua.betOrder = {};
      room.baucua.betOrder[playerId] = Object.entries(prev)
        .filter(([, amt]) => (amt ?? 0) > 0)
        .map(([mascot, amt]) => ({ mascot: mascot as BauCuaMascot, amount: amt! }));
      return {};
    }

    case 'baucua_shake': {
      assertDealerOrHost(room, playerId);
      if (room.baucua.phase !== 'betting') return {};
      room.baucua.phase = 'shaking';
      room.baucua.shakeUntil = Date.now() + 1350;
      room.baucua.dice = rollBauCuaDice();
      room.baucua.lastPayouts = {};
      return {};
    }

    case 'baucua_reveal': {
      assertDealerOrHost(room, playerId);
      if (room.baucua.phase !== 'shaking' && room.baucua.phase !== 'peeking') return {};
      const dice = room.baucua.dice ?? rollBauCuaDice();
      room.baucua.dice = dice;
      room.baucua.phase = 'revealed';
      room.baucua.shakeUntil = null;

      const deltas = calculateBauCuaPayouts(room.dealerId, room.baucua.bets, dice);
      room.baucua.lastPayouts = deltas;

      room.baucua.lastRoundBets = {};
      for (const [pid, b] of Object.entries(room.baucua.bets)) {
        room.baucua.lastRoundBets[pid] = { ...b };
      }

      room.baucua.history.unshift({ round: room.baucua.roundNumber, dice });
      if (room.baucua.history.length > 20) room.baucua.history.length = 20;

      const diceNames = dice
        .map((d) => BAU_CUA_MASCOTS.find((m) => m.id === d)?.name ?? d)
        .join(' · ');

      const newRound = applyDeltas(
        room,
        'baucua',
        room.baucua.roundNumber,
        `Bầu Cua #${room.baucua.roundNumber}: ${diceNames}`,
        deltas
      );
      return { newRound };
    }

    case 'baucua_new_round': {
      assertDealerOrHost(room, playerId);
      room.baucua.phase = 'betting';
      room.baucua.shakeUntil = null;
      room.baucua.roundNumber += 1;
      room.baucua.bets = {};
      room.baucua.betOrder = {};
      room.baucua.dice = null;
      room.baucua.lastPayouts = {};
      populateBotBetsForCurrentGame(room);
      return {};
    }

    /* ---- LÔ TÔ ---- */
    case 'loto_set_price': {
      assertHost(room, playerId);
      if (room.loto.phase !== 'buying') throw new Error('Chỉ đổi giá vé trước khi quay số.');
      const price = Math.round(Number(payload.price) || 10);
      room.loto.ticketPrice = Math.max(1, Math.min(10_000, price));
      return {};
    }

    case 'loto_set_settlement_mode': {
      assertHost(room, playerId);
      if (room.loto.phase !== 'buying') {
        throw new Error('Chỉ đổi chế độ tính tiền khi đang bán vé.');
      }
      const mode = payload.mode === 'ledger' ? 'ledger' : 'cash_qr';
      room.loto.settlementMode = mode;
      return {};
    }

    case 'loto_set_require_approval': {
      assertHost(room, playerId);
      if (room.loto.phase !== 'buying') {
        throw new Error('Chỉ đổi chế độ duyệt vé khi đang bán vé.');
      }
      const next = Boolean(payload.requireApproval);
      room.loto.requireApproval = next;
      if (!next) {
        for (const list of Object.values(room.loto.tickets)) {
          for (const t of list) {
            t.approvalStatus = 'approved';
          }
        }
      }
      return {};
    }

    case 'loto_buy_ticket': {
      if (room.loto.phase !== 'buying') throw new Error('Đã đóng quầy bán vé cho ván này.');
      const list = room.loto.tickets[playerId] ?? [];
      if (list.length >= 4) throw new Error('Mỗi người mua tối đa 4 tờ vé đầy đủ một ván.');
      const buyer = findPlayer(room, playerId);
      // Every even ticket (#2, #4) automatically complements the previous sheet (#1, #3)
      // forming an authentic Vietnamese twin pair covering ALL 90 numbers (1..90)!
      const pairBase = list.length % 2 === 1 ? list[list.length - 1] : undefined;
      const color = pairBase
        ? pairBase.sheetColor
        : LOTO_COLORS[Math.floor(list.length / 2) % LOTO_COLORS.length];
      const ticket = generateLotoTicket(crypto.randomUUID(), color, pairBase);
      const needsApproval =
        isLotoApprovalRequired(room) && playerId !== room.hostId && !buyer?.isBot;
      ticket.approvalStatus = needsApproval ? 'pending' : 'approved';
      list.push(ticket);
      room.loto.tickets[playerId] = list;
      return {};
    }

    case 'loto_remove_ticket': {
      if (room.loto.phase !== 'buying') return {};
      const ticketId = String(payload.ticketId || '');
      const list = room.loto.tickets[playerId] ?? [];
      const target = list.find((t) => t.id === ticketId);
      if (!target) return {};
      if (
        playerId !== room.hostId &&
        isLotoApprovalRequired(room) &&
        getTicketApprovalStatus(target) === 'approved'
      ) {
        throw new Error(
          'Tờ vé này đã được Chủ phòng duyệt đóng tiền — nhờ Chủ phòng huỷ giúp nếu cần nhé!'
        );
      }
      room.loto.tickets[playerId] = list.filter((t) => t.id !== ticketId);
      return {};
    }

    case 'loto_reroll_ticket': {
      if (room.loto.phase !== 'buying') return {};
      const ticketId = String(payload.ticketId || '');
      const list = room.loto.tickets[playerId] ?? [];
      const idx = list.findIndex((t) => t.id === ticketId);
      if (idx >= 0) {
        const prevStatus = list[idx].approvalStatus;
        const pairBase =
          idx % 2 === 1 && list[idx - 1] ? list[idx - 1] : undefined;
        const nextSheet = generateLotoTicket(ticketId, list[idx].sheetColor, pairBase);
        nextSheet.approvalStatus = prevStatus;
        list[idx] = nextSheet;
        // If user rerolled sheet #1 of a twin pair, also update sheet #2 so the 90-number pair stays intact!
        if (idx % 2 === 0 && list[idx + 1]?.isTwinComplement) {
          const twinStatus = list[idx + 1].approvalStatus;
          const nextTwin = generateLotoTicket(
            list[idx + 1].id,
            list[idx].sheetColor,
            list[idx]
          );
          nextTwin.approvalStatus = twinStatus;
          list[idx + 1] = nextTwin;
        }
      }
      return {};
    }

    case 'loto_claim_paid': {
      if (room.loto.phase !== 'buying') return {};
      const list = room.loto.tickets[playerId] ?? [];
      let changed = 0;
      for (const t of list) {
        if (getTicketApprovalStatus(t) === 'pending') {
          t.approvalStatus = 'paid_claimed';
          changed++;
        }
      }
      if (changed === 0) {
        const hasClaimed = list.some((t) => getTicketApprovalStatus(t) === 'paid_claimed');
        if (hasClaimed) {
          throw new Error('Bạn đã báo chuyển khoản rồi — chờ Chủ phòng bấm duyệt nhé!');
        }
        return {};
      }
      const pName = findPlayer(room, playerId)?.name ?? 'Người chơi';
      room.loto.lastPaidClaim = { playerName: pName, count: changed, at: Date.now() };
      return {};
    }

    case 'loto_approve_tickets': {
      assertHost(room, playerId);
      if (room.loto.phase !== 'buying') return {};

      const approveAll = Boolean(payload.all);
      const targetPlayerId =
        typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
      const ticketId = typeof payload.ticketId === 'string' ? payload.ticketId : '';

      let approvedNow = 0;
      let lastApprovedName = '';

      for (const [pid, list] of Object.entries(room.loto.tickets)) {
        if (!approveAll && targetPlayerId && pid !== targetPlayerId) continue;
        for (const t of list) {
          if (ticketId && t.id !== ticketId) continue;
          if (getTicketApprovalStatus(t) !== 'approved') {
            t.approvalStatus = 'approved';
            approvedNow++;
            lastApprovedName = findPlayer(room, pid)?.name ?? 'Người chơi';
          }
        }
      }

      if (approvedNow > 0) {
        room.loto.lastApproved = {
          playerName: approveAll && !targetPlayerId ? 'cả phòng' : lastApprovedName,
          count: approvedNow,
          at: Date.now(),
        };
      }
      return {};
    }

    case 'loto_reject_tickets': {
      assertHost(room, playerId);
      if (room.loto.phase !== 'buying') return {};
      const targetPlayerId =
        typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
      const ticketId = typeof payload.ticketId === 'string' ? payload.ticketId : '';
      const includeApproved = Boolean(payload.includeApproved);

      if (ticketId) {
        for (const [pid, list] of Object.entries(room.loto.tickets)) {
          room.loto.tickets[pid] = list.filter((t) => t.id !== ticketId);
        }
        return {};
      }
      if (targetPlayerId && room.loto.tickets[targetPlayerId]) {
        room.loto.tickets[targetPlayerId] = includeApproved
          ? []
          : room.loto.tickets[targetPlayerId].filter(
              (t) => getTicketApprovalStatus(t) === 'approved'
            );
      }
      return {};
    }

    case 'loto_start': {
      assertHost(room, playerId);
      if (room.loto.phase !== 'buying') return {};

      const mode = String(payload.mode || 'strict') as
        | 'strict'
        | 'approve_all'
        | 'drop_unapproved';

      let pendingCount = 0;
      for (const list of Object.values(room.loto.tickets)) {
        for (const t of list) {
          if (getTicketApprovalStatus(t) !== 'approved') pendingCount++;
        }
      }

      if (pendingCount > 0) {
        if (mode === 'approve_all') {
          for (const list of Object.values(room.loto.tickets)) {
            for (const t of list) {
              t.approvalStatus = 'approved';
            }
          }
        } else if (mode === 'drop_unapproved') {
          for (const [pid, list] of Object.entries(room.loto.tickets)) {
            room.loto.tickets[pid] = list.filter(
              (t) => getTicketApprovalStatus(t) === 'approved'
            );
          }
        } else {
          throw new Error(
            `Còn ${pendingCount} tờ vé chưa duyệt đóng tiền! Hãy duyệt hoặc bỏ vé chưa đóng trước khi quay.`
          );
        }
      }

      const approvedTotal = Object.values(room.loto.tickets).reduce(
        (sum, arr) =>
          sum + arr.filter((t) => getTicketApprovalStatus(t) === 'approved').length,
        0
      );
      if (approvedTotal === 0) {
        throw new Error('Cần ít nhất 1 tờ vé đã duyệt trước khi quay số!');
      }
      room.loto.phase = 'playing';
      room.loto.drawnNumbers = [];
      room.loto.remainingPool = Array.from({ length: 90 }, (_, i) => i + 1);
      room.loto.currentNumber = null;
      room.loto.currentChant = 'Lồng quay đã sẵn sàng — Chúc cả nhà may mắn!';
      room.loto.winners = [];
      room.loto.kinhWindowEndsAt = null;
      room.loto.falseKinhCooldowns = {};
      room.loto.lastFalseKinh = null;
      room.loto.pendingBotKinhId = null;
      return {};
    }

    case 'loto_draw': {
      assertHost(room, playerId);
      if (room.loto.phase !== 'playing') return {};

      // If a bot already completed a row on the PREVIOUS draw and no human beat it, bot claims Kinh now!
      if (room.loto.pendingBotKinhId) {
        const botId = room.loto.pendingBotKinhId;
        room.loto.pendingBotKinhId = null;
        try {
          const newRound = claimLotoKinhInternal(room, botId);
          return { newRound };
        } catch {
          // continue drawing
        }
      }

      if (room.loto.remainingPool.length === 0) {
        room.loto.autoCallSec = null;
        return {};
      }

      const pickIdx = crypto.randomInt(room.loto.remainingPool.length);
      const num = room.loto.remainingPool.splice(pickIdx, 1)[0];
      room.loto.drawnNumbers.push(num);
      room.loto.currentNumber = num;
      room.loto.currentChant = getLotoChant(num);

      // Bots auto-mark; defer bot Kinh to next draw so humans always get a fair chance first!
      for (const p of room.players) {
        if (!p.isBot) continue;
        const tickets = room.loto.tickets[p.id] ?? [];
        for (const t of tickets) {
          if (t.grid.some((r) => r.includes(num)) && !t.marked.includes(num)) {
            t.marked.push(num);
          }
          if (!room.loto.pendingBotKinhId && verifyLotoKinh(t, room.loto.drawnNumbers)) {
            room.loto.pendingBotKinhId = p.id;
          }
        }
      }
      return {};
    }

    case 'loto_auto_call': {
      assertHost(room, playerId);
      const sec = payload.intervalSec === null ? null : Number(payload.intervalSec);
      room.loto.autoCallSec =
        sec && sec >= 3 && room.loto.phase === 'playing' ? Math.round(sec) : null;
      return {};
    }

    case 'loto_toggle_mark': {
      const ticketId = String(payload.ticketId || '');
      const num = Number(payload.num);
      const tickets = room.loto.tickets[playerId] ?? [];
      const ticket = tickets.find((t) => t.id === ticketId);
      if (!ticket || !Number.isFinite(num)) return {};
      const idx = ticket.marked.indexOf(num);
      if (idx >= 0) ticket.marked.splice(idx, 1);
      else ticket.marked.push(num);
      return {};
    }

    case 'loto_claim_kinh': {
      if (room.loto.phase !== 'playing' && room.loto.phase !== 'kinh_window') return {};
      const newRound = claimLotoKinhInternal(room, playerId);
      return { newRound };
    }

    case 'loto_finalize_kinh': {
      if (room.loto.phase !== 'kinh_window') return {};
      const expired =
        room.loto.kinhWindowEndsAt !== null &&
        room.loto.kinhWindowEndsAt !== undefined &&
        Date.now() >= room.loto.kinhWindowEndsAt;
      if (!expired) {
        assertHost(room, playerId);
      }
      const newRound = finalizeLotoWinners(room);
      return { newRound };
    }

    case 'loto_new_round': {
      assertHost(room, playerId);
      room.loto.phase = 'buying';
      room.loto.roundNumber += 1;
      room.loto.tickets = {};
      room.loto.drawnNumbers = [];
      room.loto.remainingPool = Array.from({ length: 90 }, (_, i) => i + 1);
      room.loto.currentNumber = null;
      room.loto.currentChant = null;
      room.loto.winners = [];
      room.loto.kinhWindowEndsAt = null;
      room.loto.falseKinhCooldowns = {};
      room.loto.autoCallSec = null;
      room.loto.lastFalseKinh = null;
      room.loto.lastApproved = null;
      room.loto.lastPaidClaim = null;
      room.loto.pendingBotKinhId = null;
      populateBotBetsForCurrentGame(room);
      return {};
    }

    /* ---- XÌ DÁCH ---- */
    case 'xidach_set_bet': {
      if (room.xidach.phase !== 'betting') {
        throw new Error('Đã chia bài — không thể đổi mức cược.');
      }
      if (playerId === room.dealerId) return {};
      const safeBet = Math.max(0, Math.min(100_000, Math.round(Number(payload.bet) || 0)));
      room.xidach.hands[playerId] = {
        bet: safeBet,
        cards: [],
        status: 'betting',
        revealedToAll: false,
      };
      return {};
    }

    case 'xidach_deal': {
      assertDealerOrHost(room, playerId);
      if (room.xidach.phase !== 'betting') return {};

      for (const p of room.players) {
        if (p.id !== room.dealerId && !room.xidach.hands[p.id]) {
          room.xidach.hands[p.id] = {
            bet: room.xidach.defaultBet,
            cards: [],
            status: 'betting',
            revealedToAll: false,
          };
        }
      }

      const activeIds = Object.entries(room.xidach.hands)
        .filter(([pid, h]) => pid !== room.dealerId && findPlayer(room, pid) && h.bet > 0)
        .map(([pid]) => pid);

      if (activeIds.length === 0) {
        throw new Error('Cần ít nhất 1 nhà con đặt cược để chia bài!');
      }

      const deckCount = activeIds.length > 6 ? 2 : 1;
      room.xidach.deck = createShuffledDeck(deckCount);
      room.xidach.dealerCards = [room.xidach.deck.pop()!, room.xidach.deck.pop()!];
      room.xidach.dealerRevealed = false;

      const rules = getRoomHouseRules(room);
      for (const pid of activeIds) {
        const cards = [room.xidach.deck.pop()!, room.xidach.deck.pop()!];
        const evalInfo = evaluateXiDachHand(cards, false, rules);
        const isInstant = evalInfo.category === 'xi_bang' || evalInfo.category === 'xi_dach';
        room.xidach.hands[pid] = {
          bet: room.xidach.hands[pid].bet,
          cards,
          status: isInstant ? 'instant' : 'playing',
          revealedToAll: isInstant,
        };
      }

      for (const pid of Object.keys(room.xidach.hands)) {
        if (!activeIds.includes(pid)) delete room.xidach.hands[pid];
      }

      const dealerEval = evaluateXiDachHand(room.xidach.dealerCards, true, rules);
      if (dealerEval.category === 'xi_bang' || dealerEval.category === 'xi_dach') {
        const newRound = finalizeXiDachRound(room);
        return { newRound };
      }

      room.xidach.phase = 'players_turn';
      playXiDachBotsSynchronously(room);
      checkXiDachAdvanceToDealer(room);
      return {};
    }

    case 'xidach_hit': {
      if (room.xidach.phase !== 'players_turn') return {};
      const hand = room.xidach.hands[playerId];
      if (!hand || hand.status !== 'playing' || hand.cards.length >= 5) return {};
      const card = room.xidach.deck.pop();
      if (!card) return {};
      hand.cards.push(card);

      const ev = evaluateXiDachHand(hand.cards, false);
      if (ev.category === 'ngu_linh') {
        hand.status = 'ngu_linh';
        hand.revealedToAll = true;
      } else if (ev.category === 'quac' || ev.category === 'quac_nang') {
        hand.status = 'busted';
      }
      checkXiDachAdvanceToDealer(room);
      return {};
    }

    case 'xidach_stand': {
      if (room.xidach.phase !== 'players_turn') return {};
      const hand = room.xidach.hands[playerId];
      if (!hand || hand.status !== 'playing') return {};
      hand.status = 'stood';
      checkXiDachAdvanceToDealer(room);
      return {};
    }

    case 'xidach_force_dealer': {
      assertDealerOrHost(room, playerId);
      if (room.xidach.phase !== 'players_turn') return {};
      for (const hand of Object.values(room.xidach.hands)) {
        if (hand.status === 'playing') hand.status = 'stood';
      }
      room.xidach.phase = 'dealer_turn';
      return {};
    }

    case 'xidach_dealer_hit': {
      assertDealerOrHost(room, playerId);
      if (room.xidach.phase !== 'dealer_turn' || room.xidach.dealerCards.length >= 5) return {};
      const curEval = evaluateXiDachHand(room.xidach.dealerCards, true);
      if (curEval.category === 'quac' || curEval.category === 'quac_nang') {
        throw new Error('Nhà Cái đã quắc, hãy bấm Khui Cả Bàn để tính điểm!');
      }
      const card = room.xidach.deck.pop();
      if (!card) return {};
      room.xidach.dealerCards.push(card);
      const nextEval = evaluateXiDachHand(room.xidach.dealerCards, true);
      if (
        nextEval.category === 'ngu_linh' ||
        nextEval.category === 'quac' ||
        nextEval.category === 'quac_nang'
      ) {
        const newRound = finalizeXiDachRound(room);
        return { newRound };
      }
      return {};
    }

    case 'xidach_dealer_check': {
      assertDealerOrHost(room, playerId);
      if (room.xidach.phase !== 'dealer_turn') return {};
      const rules = getRoomHouseRules(room);
      const dealerEval = evaluateXiDachHand(room.xidach.dealerCards, true, rules);
      if (dealerEval.score < 15) {
        throw new Error('Nhà Cái cần đủ 15 điểm trở lên mới được xét bài nhà con!');
      }
      const targetId = String(payload.targetPlayerId || '');
      const hand = room.xidach.hands[targetId];
      if (!hand || hand.status === 'checked') return {};

      const playerEval = evaluateXiDachHand(hand.cards, false, rules);
      const cmp = compareXiDachHands(playerEval, dealerEval, hand.bet, rules);
      hand.status = 'checked';
      hand.revealedToAll = true;
      hand.outcome = cmp.outcome;
      hand.payout = cmp.playerDelta;
      hand.reason = cmp.reason;

      const remaining = Object.values(room.xidach.hands).some((h) => h.status !== 'checked');
      if (!remaining) {
        const newRound = finalizeXiDachRound(room);
        return { newRound };
      }
      return {};
    }

    case 'xidach_dealer_settle': {
      assertDealerOrHost(room, playerId);
      if (room.xidach.phase !== 'dealer_turn') return {};
      const newRound = finalizeXiDachRound(room);
      return { newRound };
    }

    case 'xidach_new_round': {
      assertDealerOrHost(room, playerId);
      room.xidach.roundNumber += 1;
      prepareXiDachBetting(room);
      populateBotBetsForCurrentGame(room);
      return {};
    }

    /* ---- BÀI CÀO 3 CÂY ---- */
    case 'baicao_config': {
      assertHost(room, playerId);
      if (room.baicao.phase !== 'betting') {
        throw new Error('Chỉ đổi chế độ chơi trước khi chia bài.');
      }
      if (payload.mode === 'dealer' || payload.mode === 'pot') {
        room.baicao.mode = payload.mode;
      }
      const ante = Number(payload.ante);
      if (Number.isFinite(ante) && ante >= 1) {
        room.baicao.ante = Math.min(100_000, Math.round(ante));
      }
      prepareBaiCaoBetting(room);
      populateBotBetsForCurrentGame(room);
      return {};
    }

    case 'baicao_set_bet': {
      if (room.baicao.phase !== 'betting') return {};
      if (room.baicao.mode === 'dealer' && playerId === room.dealerId) return {};
      const raw = Math.round(Number(payload.bet) || 0);
      const safeBet =
        room.baicao.mode === 'pot'
          ? raw > 0
            ? room.baicao.ante
            : 0
          : Math.max(0, Math.min(100_000, raw));
      room.baicao.hands[playerId] = {
        bet: safeBet,
        cards: [],
        peeledCount: 0,
        ready: false,
      };
      return {};
    }

    case 'baicao_deal': {
      assertDealerOrHost(room, playerId);
      if (room.baicao.phase !== 'betting') return {};

      const participantIds: string[] = [];
      for (const p of room.players) {
        if (room.baicao.mode === 'dealer' && p.id === room.dealerId) {
          participantIds.push(p.id);
          continue;
        }
        const existing = room.baicao.hands[p.id];
        const bet = existing ? existing.bet : room.baicao.ante;
        if (bet > 0) {
          participantIds.push(p.id);
          room.baicao.hands[p.id] = {
            bet: room.baicao.mode === 'pot' ? room.baicao.ante : bet,
            cards: [],
            peeledCount: 0,
            ready: false,
          };
        }
      }

      if (participantIds.length < 2) {
        throw new Error('Cần ít nhất 2 người tham gia đặt cược để chia bài Cào!');
      }

      const deck = createShuffledDeck(participantIds.length > 15 ? 2 : 1);
      const nextHands: Record<string, StoredBaiCaoHand> = {};

      for (const pid of participantIds) {
        const isBot = Boolean(findPlayer(room, pid)?.isBot);
        const bet =
          room.baicao.mode === 'dealer' && pid === room.dealerId
            ? 0
            : room.baicao.mode === 'pot'
              ? room.baicao.ante
              : room.baicao.hands[pid]?.bet ?? room.baicao.ante;
        nextHands[pid] = {
          bet,
          cards: [deck.pop()!, deck.pop()!, deck.pop()!],
          peeledCount: isBot ? 3 : 0,
          ready: isBot,
        };
      }

      room.baicao.hands = nextHands;
      room.baicao.phase = 'peeling';
      return {};
    }

    case 'baicao_peel': {
      if (room.baicao.phase !== 'peeling') return {};
      const hand = room.baicao.hands[playerId];
      if (!hand) return {};
      const count = Math.round(Number(payload.count) || 0);
      hand.peeledCount = Math.max(hand.peeledCount, Math.min(3, count));
      return {};
    }

    case 'baicao_ready': {
      if (room.baicao.phase !== 'peeling') return {};
      const hand = room.baicao.hands[playerId];
      if (!hand) return {};
      hand.peeledCount = 3;
      hand.ready = true;
      const allReady = Object.values(room.baicao.hands).every((h) => h.ready);
      if (allReady) {
        const newRound = finalizeBaiCaoRound(room);
        return { newRound };
      }
      return {};
    }

    case 'baicao_reveal_all': {
      assertDealerOrHost(room, playerId);
      if (room.baicao.phase !== 'peeling') return {};
      const newRound = finalizeBaiCaoRound(room);
      return { newRound };
    }

    case 'baicao_new_round': {
      assertDealerOrHost(room, playerId);
      room.baicao.roundNumber += 1;
      prepareBaiCaoBetting(room);
      populateBotBetsForCurrentGame(room);
      return {};
    }

    default:
      throw new Error(`Thao tác không được hỗ trợ: ${action}`);
  }
}

/**
 * Builds recipient-sanitized RoomPublicState.
 * Never leaks secret deck or opponents' unrevealed cards to players or TV mode.
 */
export function buildPublicState(
  room: StoredRoom,
  viewerPlayerId: string | null
): RoomPublicState {
  const settlements = calculateSettlements(room.players, room.pointValueVnd);

  // Compute effective Bầu Cua phase (transitions shaking -> peeking automatically after shakeUntil)
  let bcPhase = room.baucua.phase;
  if (
    bcPhase === 'shaking' &&
    room.baucua.shakeUntil &&
    Date.now() >= room.baucua.shakeUntil
  ) {
    bcPhase = 'peeking';
  }

  // Lô Tô derived stats (approved pot vs pending tickets)
  const drawnSet = new Set(room.loto.drawnNumbers);
  let lotoPot = 0;
  let lotoPendingPot = 0;
  let approvedTicketCount = 0;
  let pendingTicketCount = 0;
  const waitingPlayers: RoomPublicState['loto']['waitingPlayers'] = [];
  for (const [pid, tList] of Object.entries(room.loto.tickets)) {
    const approvedList = tList.filter((t) => getTicketApprovalStatus(t) === 'approved');
    const pendingList = tList.filter((t) => getTicketApprovalStatus(t) !== 'approved');
    approvedTicketCount += approvedList.length;
    pendingTicketCount += pendingList.length;
    lotoPot += approvedList.length * room.loto.ticketPrice;
    lotoPendingPot += pendingList.length * room.loto.ticketPrice;

    if (room.loto.phase === 'playing' && approvedList.length > 0) {
      const minRem = Math.min(...approvedList.map((t) => getTicketMinRemaining(t, drawnSet)));
      if (minRem <= 1) {
        waitingPlayers.push({
          playerId: pid,
          playerName: findPlayer(room, pid)?.name ?? 'Người chơi',
          remaining: minRem,
        });
      }
    }
  }

  const rules = getRoomHouseRules(room);
  const canControlBauCua =
    viewerPlayerId !== null &&
    (viewerPlayerId === room.dealerId || viewerPlayerId === room.hostId);

  // Xì Dách sanitization
  const isViewerDealer = viewerPlayerId === room.dealerId;
  const showDealerCards =
    room.xidach.dealerRevealed ||
    room.xidach.phase === 'settled' ||
    (isViewerDealer && room.xidach.dealerCards.length > 0);

  const dealerEval: XiDachEval | undefined =
    showDealerCards && room.xidach.dealerCards.length > 0
      ? evaluateXiDachHand(room.xidach.dealerCards, true, rules)
      : undefined;

  const sanitizedXiDachHands: RoomPublicState['xidach']['hands'] = {};
  for (const [pid, h] of Object.entries(room.xidach.hands)) {
    const canSeeCards =
      h.revealedToAll || room.xidach.phase === 'settled' || viewerPlayerId === pid;
    sanitizedXiDachHands[pid] = {
      bet: h.bet,
      cards: canSeeCards ? h.cards : [],
      hiddenCount: canSeeCards ? 0 : h.cards.length,
      status: h.status === 'busted' && !canSeeCards ? 'stood' : h.status,
      evalInfo:
        canSeeCards && h.cards.length > 0
          ? evaluateXiDachHand(h.cards, false, rules)
          : undefined,
      outcome: h.outcome,
      payout: h.payout,
      reason: h.reason,
      revealedToAll: h.revealedToAll,
    };
  }

  // Bài Cào sanitization
  let baiCaoPot = 0;
  const sanitizedBaiCaoHands: RoomPublicState['baicao']['hands'] = {};
  for (const [pid, h] of Object.entries(room.baicao.hands)) {
    baiCaoPot += h.bet;
    const isRevealed = room.baicao.phase === 'revealed';
    const isOwner = viewerPlayerId === pid;
    const visibleCards = isRevealed
      ? h.cards
      : isOwner
        ? h.cards.slice(0, h.peeledCount)
        : [];
    const hiddenCount = isRevealed
      ? 0
      : isOwner
        ? Math.max(0, h.cards.length - h.peeledCount)
        : h.cards.length;
    const canSeeEval =
      h.cards.length === 3 && (isRevealed || (isOwner && h.peeledCount === 3));

    sanitizedBaiCaoHands[pid] = {
      bet: h.bet,
      cards: visibleCards,
      squeezeCards: !isRevealed && isOwner ? h.cards : undefined,
      hiddenCount,
      peeledCount: h.peeledCount,
      ready: h.ready,
      evalInfo: canSeeEval ? evaluateBaiCaoHand(h.cards, rules) : undefined,
      outcome: h.outcome,
      payout: h.payout,
    };
  }

  return {
    code: room.code,
    version: room.version,
    hostId: room.hostId,
    dealerId: room.dealerId,
    activeGame: room.activeGame,
    pointValueVnd: room.pointValueVnd,
    locked: Boolean(room.locked),
    houseRules: rules,
    hostQrImage: room.hostQrImage ?? null,
    hostQrNote: room.hostQrNote ?? null,
    players: room.players,
    messages: room.messages ?? [],
    history: room.history,
    settlements,
    baucua: {
      phase: bcPhase,
      roundNumber: room.baucua.roundNumber,
      shakeUntil: room.baucua.shakeUntil,
      bets: room.baucua.bets,
      canUndo:
        viewerPlayerId !== null &&
        (room.baucua.betOrder?.[viewerPlayerId]?.length ?? 0) > 0,
      dice: bcPhase === 'revealed' ? room.baucua.dice : null,
      peekDice:
        canControlBauCua && (bcPhase === 'peeking' || bcPhase === 'shaking')
          ? room.baucua.dice
          : null,
      lastPayouts: room.baucua.lastPayouts,
      history: room.baucua.history,
    },
    loto: {
      phase: room.loto.phase,
      roundNumber: room.loto.roundNumber,
      ticketPrice: room.loto.ticketPrice,
      requireApproval: isLotoApprovalRequired(room),
      settlementMode: getLotoSettlementMode(room),
      pot: lotoPot,
      pendingPot: lotoPendingPot,
      approvedTicketCount,
      pendingTicketCount,
      tickets: room.loto.tickets,
      drawnNumbers: room.loto.drawnNumbers,
      currentNumber: room.loto.currentNumber,
      currentChant: room.loto.currentChant,
      winners: room.loto.winners,
      kinhWindowEndsAt: room.loto.kinhWindowEndsAt ?? null,
      falseKinhCooldownUntil:
        viewerPlayerId !== null
          ? room.loto.falseKinhCooldowns?.[viewerPlayerId] ?? null
          : null,
      waitingPlayers,
      autoCallSec: room.loto.autoCallSec,
      lastFalseKinh: room.loto.lastFalseKinh,
      lastApproved: room.loto.lastApproved ?? null,
      lastPaidClaim: room.loto.lastPaidClaim ?? null,
    },
    xidach: {
      phase: room.xidach.phase,
      roundNumber: room.xidach.roundNumber,
      dealerCards: showDealerCards ? room.xidach.dealerCards : [],
      dealerHiddenCount: showDealerCards ? 0 : room.xidach.dealerCards.length,
      dealerRevealed: room.xidach.dealerRevealed,
      dealerEval,
      hands: sanitizedXiDachHands,
      defaultBet: room.xidach.defaultBet,
    },
    baicao: {
      mode: room.baicao.mode,
      phase: room.baicao.phase,
      roundNumber: room.baicao.roundNumber,
      ante: room.baicao.ante,
      pot: baiCaoPot,
      hands: sanitizedBaiCaoHands,
    },
    createdAt: room.createdAt,
  };
}
