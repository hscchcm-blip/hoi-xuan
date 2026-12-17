import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { LOTO_CHANTS } from '../shared/games.js';
import {
  DEFAULT_VIENEU_VOICE,
  GAME_AUDIO_CUES,
  GAME_AUDIO_CUE_VOICES,
  TET_VOICE_PRESETS,
  VIENEU_API_BASE,
  synthesizeVieNeuMp3,
} from '../server/tts.js';

const cwd = process.cwd();
if (fs.existsSync(path.join(cwd, '.env.local'))) {
  dotenv.config({ path: path.join(cwd, '.env.local') });
}
if (fs.existsSync(path.join(cwd, '.env'))) {
  dotenv.config({ path: path.join(cwd, '.env') });
}

const args = process.argv.slice(2);
const force = args.includes('--force');
const listVoices = args.includes('--list-voices');
const voiceArg = args.find((a) => a.startsWith('--voice='))?.split('=')[1];
const voiceId = (voiceArg || process.env.VIENEU_VOICE || DEFAULT_VIENEU_VOICE).trim();

interface Job {
  label: string;
  text: string;
  voice: string;
  outPath: string;
}

async function synthesizeWithRetry(text: string, voice: string): Promise<Buffer> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await synthesizeVieNeuMp3(text, voice);
    } catch (err) {
      lastErr = err;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw lastErr;
}

async function main() {
  if (listVoices) {
    console.log('\nCác giọng Tết gợi ý (VieNeu v4):');
    for (const v of TET_VOICE_PRESETS) {
      console.log(`  - ${v.id.padEnd(16)} : ${v.name} (${v.region}) — ${v.style}`);
    }
    console.log(`\nHoặc xem toàn bộ 700+ giọng tại: ${VIENEU_API_BASE}/voices?engine=v4\n`);
    return;
  }

  if (!process.env.VIENEU_API_KEY) {
    console.error('\n❌ Thiếu VIENEU_API_KEY trong .env.local!');
    process.exit(1);
  }

  process.env.VIENEU_VOICE = voiceId;

  const lotoDir = path.join(cwd, 'client', 'public', 'audio', 'loto');
  const cueDir = path.join(cwd, 'client', 'public', 'audio', 'cues');
  fs.mkdirSync(lotoDir, { recursive: true });
  fs.mkdirSync(cueDir, { recursive: true });

  const jobs: Job[] = [];
  for (let num = 1; num <= 90; num++) {
    jobs.push({
      label: `Số ${String(num).padStart(2, '0')}`,
      text: LOTO_CHANTS[num],
      voice: voiceId,
      outPath: path.join(lotoDir, `${num}.mp3`),
    });
  }
  for (const [cueId, text] of Object.entries(GAME_AUDIO_CUES)) {
    const cueVoice = voiceArg ? voiceId : GAME_AUDIO_CUE_VOICES[cueId] || voiceId;
    jobs.push({
      label: `Cue:${cueId} (${cueVoice})`,
      text,
      voice: cueVoice,
      outPath: path.join(cueDir, `${cueId}.mp3`),
    });
  }

  console.log('\n====================================================');
  console.log(`  TẠO TRỌN BỘ ${jobs.length} FILE GIỌNG ĐỌC VIENEU v4`);
  console.log(`  Giọng đã chọn: ${voiceId}`);
  console.log(`  Chế độ       : ${force ? 'Tạo lại toàn bộ (--force)' : 'Bỏ qua file đã có'}`);
  console.log('====================================================\n');

  let generated = 0;
  let skipped = 0;
  let totalBytes = 0;
  let totalChars = 0;
  let cursor = 0;

  const pendingJobs: Job[] = [];
  for (const job of jobs) {
    if (!force && fs.existsSync(job.outPath) && fs.statSync(job.outPath).size > 200) {
      skipped++;
      totalBytes += fs.statSync(job.outPath).size;
    } else {
      pendingJobs.push(job);
    }
  }

  const concurrency = 3;
  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, pendingJobs.length)) }, async () => {
    while (cursor < pendingJobs.length) {
      const idx = cursor++;
      const job = pendingJobs[idx];
      const mp3 = await synthesizeWithRetry(job.text, job.voice);
      fs.writeFileSync(job.outPath, mp3);
      generated++;
      totalBytes += mp3.length;
      totalChars += Math.max(50, job.text.length);
      console.log(
        `[${String(generated).padStart(3, ' ')}/${pendingJobs.length}] ${job.label.padEnd(20)} OK (${(mp3.length / 1024).toFixed(1)} KB)`
      );
      await new Promise((r) => setTimeout(r, 120));
    }
  });

  await Promise.all(workers);

  const manifestPath = path.join(cwd, 'client', 'public', 'audio', 'manifest.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        engine: 'vieneu-v4',
        voice: voiceId,
        lotoCount: 90,
        cues: Object.keys(GAME_AUDIO_CUES),
        generatedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );

  const estTokens = Math.round(totalChars * 1.7);
  console.log('\n====================================================');
  console.log(`  HOÀN TẤT BỘ GIỌNG HỘI XUÂN!`);
  console.log(`  Đã tạo mới : ${generated} file (~${totalChars} ký tự ≈ ${estTokens.toLocaleString('vi-VN')} token)`);
  console.log(`  Đã có sẵn  : ${skipped} file`);
  console.log(`  Tổng dung lượng: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`  Manifest   : client/public/audio/manifest.json`);
  console.log('====================================================\n');
}

main().catch((err) => {
  console.error('\n❌ Lỗi khi tạo giọng VieNeu:', err instanceof Error ? err.message : err);
  process.exit(1);
});
