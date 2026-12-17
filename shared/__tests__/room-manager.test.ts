import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRoomAction,
  buildPublicState,
  createInitialRoom,
  joinOrReconnectPlayer,
} from '../../server/roomEngine.js';
import { MemoryRoomStore } from '../../server/store.js';
import {
  TET_VOICE_PRESETS,
  buildAnnouncementText,
  sanitizeVoiceId,
} from '../../server/tts.js';
import { getLotoChantVariant } from '../games.js';
import { calculateSettlements } from '../ledger.js';

async function assertZeroSum(store: MemoryRoomStore, code: string, label: string) {
  const room = await store.getRoom(code);
  assert.ok(room, `Room ${code} missing`);
  const state = buildPublicState(room, null);
  const sum = state.players.reduce((acc, p) => acc + p.balance, 0);
  assert.equal(sum, 0, `Zero-sum violated after ${label}: sum=${sum}`);
}

test('Serverless RoomEngine + Store end-to-end across all 4 Tet games preserves zero-sum and card secrecy', async () => {
  const store = new MemoryRoomStore();

  // 1. Create room & join 2 players
  const created = createInitialRoom({
    code: 'TET8',
    playerToken: 't-host',
    name: 'Minh',
    avatarId: 'ga',
    pointValueVnd: 2000,
  });
  await store.createRoom(created.room);
  const hostId = created.playerId;

  const { result: p2Id } = await store.mutateRoom('TET8', (r) => ({
    result: joinOrReconnectPlayer(r, { playerToken: 't-p2', name: 'Lan', avatarId: 'nai' }),
  }));
  const { result: p3Id } = await store.mutateRoom('TET8', (r) => ({
    result: joinOrReconnectPlayer(r, { playerToken: 't-p3', name: 'Hùng', avatarId: 'cua' }),
  }));

  const act = async (actorId: string, action: string, payload: Record<string, unknown> = {}) => {
    const res = await store.mutateRoom('TET8', (r) => {
      const { newRound } = applyRoomAction(r, actorId, action, payload);
      return { result: true, newRound };
    });
    return res.room;
  };

  // 2. Bầu Cua full round (serverless shakeUntil + hidden dice)
  await act(hostId, 'select_game', { game: 'baucua' });
  await act(p2Id, 'baucua_bet', { mascot: 'cua', amount: 10 });
  await act(p3Id, 'baucua_bet', { mascot: 'tom', amount: 20 });
  const afterShake = await act(hostId, 'baucua_shake');
  assert.equal(buildPublicState(afterShake, p2Id).baucua.dice, null);
  assert.ok(buildPublicState(afterShake, p2Id).baucua.shakeUntil !== null);
  const afterReveal = await act(hostId, 'baucua_reveal');
  assert.ok(buildPublicState(afterReveal, p2Id).baucua.dice !== null);
  await assertZeroSum(store, 'TET8', 'Bầu Cua');

  // 3. Lô Tô full round (Host-only caller + Ticket approval workflow)
  await act(hostId, 'select_game', { game: 'loto' });
  await act(hostId, 'loto_set_price', { price: 15 });
  await act(hostId, 'loto_buy_ticket'); // Host auto-approved
  await act(p2Id, 'loto_buy_ticket'); // Guest pending
  await act(p3Id, 'loto_buy_ticket'); // Guest pending

  // Strict start must reject while pending tickets exist
  await assert.rejects(() => act(hostId, 'loto_start'));
  // Non-host cannot start or approve
  await assert.rejects(() => act(p2Id, 'loto_approve_tickets', { all: true }));
  await assert.rejects(() => act(p2Id, 'loto_start', { mode: 'approve_all' }));

  // Guest reports payment, Host approves all, then starts
  await act(p2Id, 'loto_claim_paid');
  await act(hostId, 'loto_approve_tickets', { all: true });
  await act(hostId, 'loto_start');

  // Non-host (even if assigned dealer elsewhere) cannot draw Lô Tô balls
  await assert.rejects(() => act(p2Id, 'loto_draw'));
  await assert.rejects(() => act(p2Id, 'loto_claim_kinh'));

  let won = false;
  for (let i = 0; i < 90; i++) {
    await act(hostId, 'loto_draw');
    try {
      await act(p2Id, 'loto_claim_kinh');
      won = true;
      break;
    } catch {
      // keep drawing
    }
  }
  assert.equal(won, true);
  await assertZeroSum(store, 'TET8', 'Lô Tô');

  // 4. Xì Dách full round + card secrecy
  await act(hostId, 'select_game', { game: 'xidach' });
  await act(p2Id, 'xidach_set_bet', { bet: 10 });
  await act(p3Id, 'xidach_set_bet', { bet: 20 });
  const afterDeal = await act(hostId, 'xidach_deal');

  const xdForP2 = buildPublicState(afterDeal, p2Id).xidach;
  const xdForTv = buildPublicState(afterDeal, null).xidach;
  if (xdForP2.phase === 'players_turn') {
    assert.equal(xdForP2.hands[p2Id].cards.length, 2);
    if (!xdForP2.hands[p2Id].revealedToAll) {
      assert.equal(xdForTv.hands[p2Id].cards.length, 0);
      assert.equal(xdForTv.hands[p2Id].hiddenCount, 2);
    }
    await act(p2Id, 'xidach_stand');
    await act(p3Id, 'xidach_stand');
    await act(hostId, 'xidach_dealer_settle');
  }
  await assertZeroSum(store, 'TET8', 'Xì Dách');

  // 5. Bài Cào 3 Cây (Cào Rùa / Pot mode) + Peel & Nặn Bài secrecy
  await act(hostId, 'select_game', { game: 'baicao' });
  await act(hostId, 'baicao_config', { mode: 'pot', ante: 25 });
  const afterBcDeal = await act(hostId, 'baicao_deal');
  const bcForP2 = buildPublicState(afterBcDeal, p2Id).baicao;
  const bcForTv = buildPublicState(afterBcDeal, null).baicao;
  assert.equal(bcForP2.hands[p2Id].cards.length, 0);
  assert.equal(bcForP2.hands[p2Id].squeezeCards?.length, 3);
  assert.equal(bcForP2.hands[p3Id].squeezeCards, undefined);
  assert.equal(bcForTv.hands[p2Id].squeezeCards, undefined);
  assert.equal(bcForP2.hands[p2Id].hiddenCount, 3);

  const afterPeel = await act(p2Id, 'baicao_peel', { count: 2 });
  assert.equal(buildPublicState(afterPeel, p2Id).baicao.hands[p2Id].cards.length, 2);
  assert.equal(buildPublicState(afterPeel, p3Id).baicao.hands[p2Id].cards.length, 0);

  await act(hostId, 'baicao_reveal_all');
  await assertZeroSum(store, 'TET8', 'Bài Cào');

  // 6. Verify unified JSON round-trip & settlements
  const finalRoom = (await store.getRoom('TET8'))!;
  const jsonRoundTripped = JSON.parse(JSON.stringify(finalRoom));
  const finalPublic = buildPublicState(jsonRoundTripped, hostId);
  assert.ok(finalPublic.history.length >= 3);
  assert.ok(finalPublic.version > 10);

  const settlements = calculateSettlements(finalPublic.players, finalPublic.pointValueVnd);
  const net: Record<string, number> = {};
  for (const t of settlements) {
    net[t.fromId] = (net[t.fromId] ?? 0) - t.points;
    net[t.toId] = (net[t.toId] ?? 0) + t.points;
  }
  for (const p of finalPublic.players) {
    assert.equal(net[p.id] ?? 0, p.balance);
  }
});

test('VieNeu dynamic name-calling templates build natural Vietnamese copy and reject unknown templates', () => {
  assert.ok(
    buildAnnouncementText('loto_kinh', { name: 'Anh Minh', payout: 40 }).includes(
      'Chúc mừng Anh Minh'
    )
  );
  assert.ok(
    buildAnnouncementText('loto_waiting', { name: 'Bé Na' }).includes('Bé Na')
  );
  assert.ok(
    buildAnnouncementText('loto_false_kinh', { name: 'Chú Tư' }).includes('Kinh hụt')
  );
  assert.ok(
    buildAnnouncementText('baucua_reveal', {
      dice: 'Cua, Gà, Nai',
      winner: 'Lan',
      delta: 30,
    }).includes('Chúc mừng Lan trúng đậm 30 điểm')
  );
  assert.ok(
    buildAnnouncementText('xidach_settle', {
      dealer: 'Anh Minh',
      busted: '1',
      v: 0,
    }).includes('quắc')
  );
  assert.ok(
    buildAnnouncementText('baicao_reveal', {
      winner: 'Cô Ba',
      handLabel: 'Ba Tây',
      delta: 20,
      v: 0,
    }).includes('Cô Ba cầm Ba Tây')
  );
  assert.ok(
    buildAnnouncementText('dealer_changed', { name: 'Hùng', v: 0 }).includes('Hùng')
  );
  assert.ok(
    buildAnnouncementText('loto_ticket_approved', { name: 'Lan', count: 2, v: 0 }).includes('Lan')
  );
  assert.ok(
    buildAnnouncementText('loto_paid_claimed', { name: 'Hùng', v: 1 }).includes('Hùng')
  );
  assert.throws(() => buildAnnouncementText('arbitrary_prompt', {}));

  // Verify voice resolves consistently to Trâm Anh & 4-variant Lô Tô chants remain distinct
  assert.equal(TET_VOICE_PRESETS.length, 1);
  assert.equal(sanitizeVoiceId('auto', 5), 'tram-anh');
  assert.equal(sanitizeVoiceId('mix-central', 0), 'tram-anh');
  assert.notEqual(getLotoChantVariant(25, 0), getLotoChantVariant(25, 1));
  assert.notEqual(getLotoChantVariant(25, 1), getLotoChantVariant(25, 2));
});

test('Host QR image upload validation & Lô Tô drop_unapproved excludes unpaid buyers', async () => {
  const store = new MemoryRoomStore();
  const created = createInitialRoom({
    code: 'QR99',
    playerToken: 't-host',
    name: 'Minh',
    pointValueVnd: 2000,
  });
  await store.createRoom(created.room);
  const hostId = created.playerId;

  const { result: p2Id } = await store.mutateRoom('QR99', (r) => ({
    result: joinOrReconnectPlayer(r, { playerToken: 't-p2', name: 'Lan' }),
  }));
  const { result: p3Id } = await store.mutateRoom('QR99', (r) => ({
    result: joinOrReconnectPlayer(r, { playerToken: 't-p3', name: 'Tý' }),
  }));

  const act = async (actorId: string, action: string, payload: Record<string, unknown> = {}) => {
    const res = await store.mutateRoom('QR99', (r) => {
      const { newRound } = applyRoomAction(r, actorId, action, payload);
      return { result: true, newRound };
    });
    return res.room;
  };

  const validQr = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  // Non-host cannot set QR
  await assert.rejects(() => act(p2Id, 'set_host_qr', { imageDataUrl: validQr }));
  // Invalid data URL rejected
  await assert.rejects(() => act(hostId, 'set_host_qr', { imageDataUrl: 'javascript:alert(1)' }));
  // Valid QR + note saved
  const rQr = await act(hostId, 'set_host_qr', {
    imageDataUrl: validQr,
    note: 'MB Bank · Minh',
  });
  const pubQr = buildPublicState(rQr, p2Id);
  assert.equal(pubQr.hostQrImage, validQr);
  assert.equal(pubQr.hostQrNote, 'MB Bank · Minh');

  // Lô Tô: Host approves p2, leaves p3 unpaid, starts with drop_unapproved
  await act(hostId, 'select_game', { game: 'loto' });
  await act(hostId, 'loto_buy_ticket');
  await act(p2Id, 'loto_buy_ticket');
  await act(p3Id, 'loto_buy_ticket');
  await act(hostId, 'loto_approve_tickets', { targetPlayerId: p2Id });

  const started = await act(hostId, 'loto_start', { mode: 'drop_unapproved' });
  const pubStarted = buildPublicState(started, p3Id);
  assert.equal(pubStarted.loto.approvedTicketCount, 2);
  assert.equal(pubStarted.loto.pendingTicketCount, 0);
  assert.equal((pubStarted.loto.tickets[p3Id] ?? []).length, 0);
  assert.equal(pubStarted.loto.pot, 20);

  // Clear QR
  const cleared = await act(hostId, 'set_host_qr', { imageDataUrl: null, note: null });
  assert.equal(buildPublicState(cleared, hostId).hostQrImage, null);

  // Room comments / live chat
  await assert.rejects(() => act(p2Id, 'send_message', { text: '   ' }));
  const chatted = await act(p2Id, 'send_message', {
    text: '  Quay lẹ đi Chủ phòng ơi!\n\n  ',
  });
  const pubChat = buildPublicState(chatted, hostId);
  assert.equal(pubChat.messages.length, 1);
  assert.equal(pubChat.messages[0].playerName, 'Lan');
  assert.equal(pubChat.messages[0].text, 'Quay lẹ đi Chủ phòng ơi!');
});
