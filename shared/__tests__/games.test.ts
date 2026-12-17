import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBauCuaPayouts,
  compareXiDachHands,
  evaluateBaiCaoHand,
  evaluateXiDachHand,
  generateLotoTicket,
  getLotoChant,
  settleBaiCaoDealerMode,
  settleBaiCaoPotMode,
  verifyLotoKinh,
} from '../games.js';
import { calculateSettlements } from '../ledger.js';
import type { Card, Player } from '../types.js';

const c = (rank: Card['rank'], suit: Card['suit'] = 'hearts'): Card => ({
  id: `${suit}-${rank}`,
  rank,
  suit,
});

test('Bầu Cua payout is strictly zero-sum with x1, x2, x3 multipliers', () => {
  const deltas = calculateBauCuaPayouts(
    'dealer',
    {
      p1: { cua: 10, tom: 5 }, // cua x2 (+20), tom x0 (-5) => +15
      p2: { nai: 20 }, // nai x1 (+20)
      p3: { ga: 30 }, // ga x0 (-30)
    },
    ['cua', 'cua', 'nai']
  );

  assert.equal(deltas.p1, 15);
  assert.equal(deltas.p2, 20);
  assert.equal(deltas.p3, -30);
  assert.equal(deltas.dealer, -5);
  const sum = Object.values(deltas).reduce((a, b) => a + b, 0);
  assert.equal(sum, 0);
});

test('Lô Tô full 9x9 ticket has 45 distinct numbers across 3 frames and twin sheets cover all 1..90', () => {
  for (let i = 0; i < 25; i++) {
    const t1 = generateLotoTicket(`t1-${i}`, 'rose');
    const t2 = generateLotoTicket(`t2-${i}`, 'rose', t1);
    assert.equal(t1.grid.length, 9);
    assert.equal(t2.grid.length, 9);

    const seen1 = new Set<number>();
    const seenAll = new Set<number>();

    for (const [ticket, setRef] of [
      [t1, seen1],
      [t2, new Set<number>()],
    ] as const) {
      for (let r = 0; r < 9; r++) {
        assert.equal(ticket.grid[r].length, 9);
        const rowNums = ticket.grid[r].filter((v): v is number => v !== null);
        assert.equal(rowNums.length, 5);
        for (const n of rowNums) {
          assert.ok(n >= 1 && n <= 90);
          assert.ok(!setRef.has(n));
          setRef.add(n);
          seenAll.add(n);
        }
      }
      assert.equal(setRef.size, 45);

      // Verify each of the 3 frames has 1..3 numbers per column sorted ascending within its decade range
      for (let f = 0; f < 3; f++) {
        for (let col = 0; col < 9; col++) {
          const min = col === 0 ? 1 : col * 10;
          const max = col === 8 ? 90 : col * 10 + 9;
          const colNums = [0, 1, 2]
            .map((dr) => ticket.grid[f * 3 + dr][col])
            .filter((v): v is number => v !== null);
          assert.ok(colNums.length >= 1 && colNums.length <= 3);
          for (const n of colNums) assert.ok(n >= min && n <= max);
          for (let k = 1; k < colNums.length; k++) {
            assert.ok(colNums[k] > colNums[k - 1]);
          }
        }
      }
    }

    // Twin sheets cover EVERY single number 1..90 with zero overlap!
    assert.equal(seenAll.size, 90);
  }

  // Verify Kinh detection on frame 3 (row index 7)
  const t = generateLotoTicket('check-1', 'gold');
  const row7Nums = t.grid[7].filter((v): v is number => v !== null);
  assert.equal(verifyLotoKinh(t, row7Nums.slice(0, 4)), null);
  const win = verifyLotoKinh(t, [...row7Nums, 99]);
  assert.ok(win);
  assert.equal(win.rowIndex, 7);
  assert.equal(getLotoChant(68).includes('SÁU MƯƠI TÁM'), true);
});

test('Xì Dách evaluation handles Xì Bàng, Xì Dách, Ngũ Linh, Non, and Quắc', () => {
  const xiBang = evaluateXiDachHand([c('A', 'spades'), c('A', 'hearts')]);
  assert.equal(xiBang.category, 'xi_bang');
  assert.equal(xiBang.multiplier, 2);

  const xiDach = evaluateXiDachHand([c('A', 'spades'), c('K', 'hearts')]);
  assert.equal(xiDach.category, 'xi_dach');
  assert.equal(xiDach.multiplier, 2);

  const nguLinh = evaluateXiDachHand([c('2'), c('3'), c('4'), c('5'), c('A')]);
  assert.equal(nguLinh.category, 'ngu_linh');
  assert.equal(nguLinh.score, 15);

  // Xì Bàng beats Xì Dách
  const cmp1 = compareXiDachHands(xiBang, xiDach, 10);
  assert.equal(cmp1.outcome, 'win');
  assert.equal(cmp1.playerDelta, 20);

  // Both Quắc => Push
  const pBust = evaluateXiDachHand([c('10'), c('8'), c('7')]);
  const dBust = evaluateXiDachHand([c('9'), c('9'), c('6')], true);
  assert.equal(compareXiDachHands(pBust, dBust, 10).outcome, 'push');

  // Smaller Ngũ Linh wins against larger Ngũ Linh
  const smallNguLinh = evaluateXiDachHand([c('2'), c('2'), c('3'), c('3'), c('4')]); // 14
  const bigNguLinh = evaluateXiDachHand([c('4'), c('4'), c('4'), c('4'), c('5')]); // 21
  const cmpNL = compareXiDachHands(smallNguLinh, bigNguLinh, 10);
  assert.equal(cmpNL.outcome, 'win');
  assert.equal(cmpNL.playerDelta, 20);
});

test('Bài Cào 3 Cây ranks Sáp > Ba Tây > 9 nút > 0 nút and settles zero-sum', () => {
  const sap = evaluateBaiCaoHand([c('7', 'hearts'), c('7', 'spades'), c('7', 'clubs')]);
  const baTay = evaluateBaiCaoHand([c('J'), c('Q'), c('K')]);
  const chinNut = evaluateBaiCaoHand([c('4'), c('5'), c('10')]);
  const bu = evaluateBaiCaoHand([c('10'), c('J'), c('Q')]); // wait: 10+J+Q is NOT Ba Tây (has 10), sum = 30 => 0 nút!

  assert.equal(sap.category, 'sap');
  assert.equal(baTay.category, 'ba_tay');
  assert.equal(chinNut.points, 9);
  assert.equal(bu.category, 'diem');
  assert.equal(bu.points, 0);
  assert.ok(sap.rankScore > baTay.rankScore && baTay.rankScore > chinNut.rankScore);

  const dealerRes = settleBaiCaoDealerMode('dealer', {
    dealer: { bet: 0, evalInfo: chinNut },
    p1: { bet: 10, evalInfo: baTay }, // wins +20
    p2: { bet: 10, evalInfo: bu }, // loses -10
  });
  assert.equal(dealerRes.deltas.p1, 20);
  assert.equal(dealerRes.deltas.p2, -10);
  assert.equal(dealerRes.deltas.dealer, -10);
  assert.equal(Object.values(dealerRes.deltas).reduce((a, b) => a + b, 0), 0);

  const potRes = settleBaiCaoPotMode({
    p1: { bet: 10, evalInfo: sap },
    p2: { bet: 10, evalInfo: chinNut },
    p3: { bet: 10, evalInfo: bu },
  });
  assert.equal(potRes.deltas.p1, 20);
  assert.equal(potRes.deltas.p2, -10);
  assert.equal(potRes.deltas.p3, -10);
  assert.equal(Object.values(potRes.deltas).reduce((a, b) => a + b, 0), 0);
});

test('Min-Cash-Flow debt settlement produces exact minimal transfers', () => {
  const players: Player[] = [
    { id: 'a', name: 'An', avatarId: 'nai', balance: 150, connected: true, joinedAt: 1 },
    { id: 'b', name: 'Bình', avatarId: 'ga', balance: -100, connected: true, joinedAt: 2 },
    { id: 'c', name: 'Chi', avatarId: 'ca', balance: -50, connected: true, joinedAt: 3 },
    { id: 'd', name: 'Dũng', avatarId: 'tom', balance: 0, connected: true, joinedAt: 4 },
  ];

  const transfers = calculateSettlements(players, 1000);
  assert.equal(transfers.length, 2);
  assert.equal(transfers[0].fromId, 'b');
  assert.equal(transfers[0].toId, 'a');
  assert.equal(transfers[0].vnd, 100_000);
  assert.equal(transfers[1].fromId, 'c');
  assert.equal(transfers[1].toId, 'a');
  assert.equal(transfers[1].vnd, 50_000);
});
