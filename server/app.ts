import os from 'node:os';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import type { BankInfo, ServerNetworkInfo } from '../shared/types.js';
import {
  applyRoomAction,
  buildPublicState,
  createInitialRoom,
  generateRoomCode,
  joinOrReconnectPlayer,
  resolvePlayerId,
} from './roomEngine.js';
import { getRoomStore } from './store.js';
import { getLotoChantVariant } from '../shared/games.js';
import {
  GAME_AUDIO_CUES,
  GAME_AUDIO_CUE_VOICES,
  buildAnnouncementText,
  getVieNeuConfig,
  synthesizeVieNeuMp3,
} from './tts.js';

export function getLanUrls(port: number): string[] {
  if (process.env.VERCEL) return [];
  const urls: string[] = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls.sort((a, b) => {
    const score = (u: string) =>
      u.includes('192.168.') ? 0 : u.includes('10.') ? 1 : 2;
    return score(a) - score(b);
  });
}

function getHeaderToken(req: Request): string {
  const h = req.headers['x-player-token'];
  if (typeof h === 'string') return h.trim();
  if (Array.isArray(h) && h[0]) return h[0].trim();
  return '';
}

export function createApiApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const router = express.Router();
  const store = getRoomStore();
  const port = Number(process.env.PORT || 3001);

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      storage: store.mode,
      realtime: store.realtimeMode,
      time: Date.now(),
    });
  });

  router.get('/server-info', (_req: Request, res: Response) => {
    const publicUrl = process.env.PUBLIC_URL
      ? process.env.PUBLIC_URL
      : process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : null;
    const ttsCfg = getVieNeuConfig();

    const info: ServerNetworkInfo = {
      port,
      lanUrls: getLanUrls(port),
      publicUrl,
      storageMode: store.mode,
      realtimeMode: store.realtimeMode,
      supabasePublicConfig: store.getSupabasePublicConfig(),
      tts: {
        vieneuEnabled: ttsCfg.enabled,
        defaultVoice: ttsCfg.defaultVoice,
      },
    };
    res.json(info);
  });

  // Cached VieNeu TTS endpoint for Lô Tô chants (1..90) with multi-variant phrases & rotating MCs — aggressively cached at Vercel Edge CDN!
  router.get('/tts/loto/:num', async (req: Request, res: Response) => {
    try {
      const num = parseInt(String(req.params.num || ''), 10);
      if (!Number.isInteger(num) || num < 1 || num > 90) {
        res.status(400).json({ ok: false, error: 'Số Lô Tô phải từ 1 đến 90.' });
        return;
      }
      const voice = typeof req.query.voice === 'string' ? req.query.voice : undefined;
      const variant = parseInt(String(req.query.v ?? '0'), 10) || 0;
      const seed = parseInt(String(req.query.seed ?? String(num + variant * 7)), 10) || num;
      const mp3 = await synthesizeVieNeuMp3(getLotoChantVariant(num, variant), voice, seed);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader(
        'Cache-Control',
        'public, max-age=31536000, s-maxage=31536000, immutable'
      );
      res.send(mp3);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không tạo được giọng đọc.';
      const status = msg.includes('VIENEU_API_KEY') ? 503 : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  // Personalized name-calling VieNeu announcement (room-scoped + Edge CDN cached so N phones = 1 API call!)
  router.get('/tts/say', async (req: Request, res: Response) => {
    try {
      const code = String(req.query.code || '').trim().toUpperCase();
      if (!code || !(await store.hasRoom(code))) {
        res.status(404).json({ ok: false, error: 'Phòng không tồn tại.' });
        return;
      }
      const template = String(req.query.tpl || '').trim();
      const voice = typeof req.query.voice === 'string' ? req.query.voice : undefined;
      const seed = parseInt(String(req.query.v ?? '0'), 10) || 0;
      const text = buildAnnouncementText(template, req.query as Record<string, unknown>);
      const mp3 = await synthesizeVieNeuMp3(text, voice, seed);

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
      res.send(mp3);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không tạo được giọng thông báo.';
      const status = msg.includes('VIENEU_API_KEY')
        ? 503
        : msg.includes('không hợp lệ')
          ? 400
          : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  // Cached VieNeu TTS endpoint for fixed festive game cues
  router.get('/tts/cue/:cueId', async (req: Request, res: Response) => {
    try {
      const cueId = String(req.params.cueId || '');
      const text = GAME_AUDIO_CUES[cueId];
      if (!text) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy câu thoại này.' });
        return;
      }
      const voice =
        typeof req.query.voice === 'string' && req.query.voice.trim()
          ? req.query.voice.trim()
          : GAME_AUDIO_CUE_VOICES[cueId];
      const seed = parseInt(String(req.query.v ?? '0'), 10) || cueId.length;
      const mp3 = await synthesizeVieNeuMp3(text, voice, seed);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader(
        'Cache-Control',
        'public, max-age=31536000, s-maxage=31536000, immutable'
      );
      res.send(mp3);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không tạo được giọng đọc.';
      const status = msg.includes('VIENEU_API_KEY') ? 503 : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  router.get('/rooms/:code/exists', async (req: Request, res: Response) => {
    try {
      const code = String(req.params.code || '').toUpperCase();
      const exists = await store.hasRoom(code);
      res.json({ exists, code });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Lỗi kiểm tra phòng.',
      });
    }
  });

  // Create a new room
  router.post('/rooms', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        playerToken?: string;
        name?: string;
        avatarId?: string;
        pointValueVnd?: number;
        bankInfo?: BankInfo;
      };
      const playerToken = (body.playerToken || getHeaderToken(req)).trim();
      if (!playerToken) {
        res.status(400).json({ ok: false, error: 'Thiếu mã định danh thiết bị.' });
        return;
      }

      let code = generateRoomCode();
      for (let i = 0; i < 12; i++) {
        if (!(await store.hasRoom(code))) break;
        code = generateRoomCode();
      }

      const { room, playerId } = createInitialRoom({
        code,
        playerToken,
        name: String(body.name || 'Chủ Phòng'),
        avatarId: body.avatarId,
        pointValueVnd: body.pointValueVnd,
        bankInfo: body.bankInfo,
      });

      const saved = await store.createRoom(room);
      res.status(201).json({
        ok: true,
        code: saved.code,
        playerId,
        state: buildPublicState(saved, playerId),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không tạo được phòng.',
      });
    }
  });

  // Join or reconnect to an existing room
  router.post('/rooms/:code/join', async (req: Request, res: Response) => {
    try {
      const code = String(req.params.code || '').trim().toUpperCase();
      const body = (req.body || {}) as {
        playerToken?: string;
        name?: string;
        avatarId?: string;
        bankInfo?: BankInfo;
      };
      const playerToken = (body.playerToken || getHeaderToken(req)).trim();
      if (!playerToken) {
        res.status(400).json({ ok: false, error: 'Thiếu mã định danh thiết bị.' });
        return;
      }

      const { room, result: playerId } = await store.mutateRoom(code, (r) => {
        const pid = joinOrReconnectPlayer(r, {
          playerToken,
          name: String(body.name || ''),
          avatarId: body.avatarId,
          bankInfo: body.bankInfo,
        });
        return { result: pid };
      });

      res.json({
        ok: true,
        code: room.code,
        playerId,
        state: buildPublicState(room, playerId),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không vào được phòng.';
      const status = msg.includes('Không tìm thấy') ? 404 : 400;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  // Fetch sanitized room state (personalized for playerToken, or TV spectator if mode=tv)
  router.get('/rooms/:code/state', async (req: Request, res: Response) => {
    try {
      const code = String(req.params.code || '').trim().toUpperCase();
      const room = await store.getRoom(code);
      if (!room) {
        res.status(404).json({ ok: false, error: `Không tìm thấy phòng ${code}.` });
        return;
      }

      const isTv = req.query.mode === 'tv';
      const token = isTv ? null : getHeaderToken(req) || null;
      const viewerPlayerId = isTv ? null : resolvePlayerId(room, token);

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        playerId: viewerPlayerId,
        state: buildPublicState(room, viewerPlayerId),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không tải được trạng thái phòng.',
      });
    }
  });

  // Execute a game / room / ledger action
  router.post('/rooms/:code/action', async (req: Request, res: Response) => {
    try {
      const code = String(req.params.code || '').trim().toUpperCase();
      const body = (req.body || {}) as {
        action?: string;
        payload?: Record<string, unknown>;
        playerToken?: string;
      };
      const playerToken = (body.playerToken || getHeaderToken(req)).trim();
      const action = String(body.action || '').trim();
      if (!playerToken || !action) {
        res.status(400).json({ ok: false, error: 'Thiếu thông tin thao tác.' });
        return;
      }

      const { room, result: actorId } = await store.mutateRoom(code, (r) => {
        const pid = resolvePlayerId(r, playerToken);
        if (!pid) {
          throw new Error('Phiên chơi chưa vào phòng. Hãy tải lại trang.');
        }
        const { newRound } = applyRoomAction(r, pid, action, body.payload || {});
        return { result: pid, newRound };
      });

      res.json({
        ok: true,
        state: buildPublicState(room, actorId),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Thao tác thất bại.',
      });
    }
  });

  // Local SSE stream fallback when running offline on home Wi-Fi without Supabase
  router.get('/rooms/:code/events', (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ code })}\n\n`);

    const unsub = store.subscribeLocal(code, (meta) => {
      res.write(`event: room_updated\ndata: ${JSON.stringify(meta)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 20_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsub();
    });
  });

  // Mount at both `/api` and `/` so Express works identically locally AND on Vercel
  // regardless of whether Vercel strips or preserves the `/api` prefix.
  app.use('/api', router);
  if (process.env.VERCEL) {
    app.use('/', router);
  }

  return app;
}
