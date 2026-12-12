import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { VoiceOverEngineMode, VoiceOverPreset } from '../types/studio';
import {
  VOICE_OVER_SAMPLE_RATE,
  buildVoiceOverFfmpegFilter,
  formatEdgePitch,
  formatEdgeRate,
  getVoiceOverPresetById,
  parseWavDurationSec,
} from './voiceOverEngine';

const execFileAsync = promisify(execFile);

let cachedTtsAi: any | null = null;

async function getGeminiTtsClient(): Promise<any | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  if (cachedTtsAi) return cachedTtsAi;
  try {
    const mod = await import('@google/genai');
    const GoogleGenAI = mod.GoogleGenAI;
    if (!GoogleGenAI) return null;
    // Dedicated v1beta client for Gemini 3.8 TTS (SDK 3.0+ defaults to v1, which rejects speechMetadata/speechConfig)
    cachedTtsAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    return cachedTtsAi;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`@google/genai package is not installed on the server (run npm install): ${msg}`);
  }
}

export interface SynthesizeNeuralVoiceOverParams {
  scriptText: string;
  voiceId: string;
  speed: number;
  pitchShiftPct: number;
  preferredEngine?: VoiceOverEngineMode;
  isPreview?: boolean;
  mediaDir: string;
  ffmpegBin: string;
  ffmpegThreads?: number;
}

export interface SynthesizeNeuralVoiceOverResult {
  fileName: string;
  filePath: string;
  durationSec: number;
  usedEngine: VoiceOverEngineMode;
  cached: boolean;
  fallbackNotice?: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sanitizeTtsText(raw: string, maxChars: number): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}

/**
 * Calls Gemini 3.8 Flash Lite TTS (`gemini-3.8-flash-lite-tts`, v1beta) and returns a complete WAV Buffer.
 */
async function synthesizeWithGeminiTts(
  text: string,
  preset: VoiceOverPreset
): Promise<Buffer> {
  const ttsAi = await getGeminiTtsClient();
  if (!ttsAi) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: preset.geminiStylePrompt,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: preset.geminiVoiceName },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Gemini TTS did not return audio data.');
  }

  const wavBuf = Buffer.from(base64Audio, 'base64');
  if (wavBuf.length < 256) {
    throw new Error('Gemini TTS returned an empty audio buffer.');
  }
  return wavBuf;
}

/**
 * Calls Microsoft Neural TTS (`msedge-tts`) with native Bosnian/Croatian/Serbian/English/German/Spanish
 * neural voices and native SSML rate/pitch control. Returns an MP3 Buffer.
 */
async function synthesizeWithEdgeNeuralTts(
  text: string,
  preset: VoiceOverPreset,
  speed: number,
  pitchShiftPct: number
): Promise<Buffer> {
  let MsEdgeTTS: any;
  let OUTPUT_FORMAT: any;
  try {
    const edgeMod = await import('msedge-tts');
    MsEdgeTTS = edgeMod.MsEdgeTTS;
    OUTPUT_FORMAT = edgeMod.OUTPUT_FORMAT;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`msedge-tts package is not installed on the server (run npm install): ${msg}`);
  }

  const tts = new MsEdgeTTS();
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    const synthesisPromise = (async () => {
      await tts.setMetadata(
        preset.edgeVoiceName,
        OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3
      );
      const { audioStream } = tts.toStream(text, {
        rate: formatEdgeRate(speed),
        pitch: formatEdgePitch(pitchShiftPct, preset.defaultPitchHz),
      });

      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const mp3Buf = Buffer.concat(chunks);
      if (mp3Buf.length < 256) {
        throw new Error('Edge Neural TTS returned an empty audio stream.');
      }
      return mp3Buf;
    })();

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error('Edge Neural TTS request timed out.')),
        18000
      );
    });

    return await Promise.race([synthesisPromise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

/**
 * Masters raw neural TTS output (WAV or MP3) into a broadcast-clean 44.1kHz stereo 16-bit WAV file
 * so Web Audio preview, timeline mixing, and MP4/WebM exports remain 100% glitch-free and in sync.
 */
async function masterAudioToStudioWav(params: {
  rawPath: string;
  outPath: string;
  ffmpegBin: string;
  ffmpegThreads: number;
  speed: number;
  pitchShiftPct: number;
  applySpeedAndPitch: boolean;
}): Promise<number> {
  const filterGraph = buildVoiceOverFfmpegFilter({
    speed: params.speed,
    pitchShiftPct: params.pitchShiftPct,
    applySpeedAndPitch: params.applySpeedAndPitch,
    inputSampleRate: 24000,
  });

  await execFileAsync(
    params.ffmpegBin,
    [
      '-y',
      '-threads',
      String(params.ffmpegThreads),
      '-i',
      params.rawPath,
      '-vn',
      '-af',
      filterGraph,
      '-ar',
      String(VOICE_OVER_SAMPLE_RATE),
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      params.outPath,
    ],
    { timeout: 45000 }
  );

  if (!fs.existsSync(params.outPath) || fs.statSync(params.outPath).size < 1024) {
    throw new Error('FFmpeg failed to master synthesized Voice Over audio.');
  }

  const bytes = fs.readFileSync(params.outPath);
  const parsed = parseWavDurationSec(bytes);
  if (!parsed || parsed <= 0.1) {
    throw new Error('Mastered Voice Over WAV has invalid duration.');
  }
  return parsed;
}

/**
 * Synthesizes real, crystal-clear human neural speech using Gemini 3.8 Neural TTS and/or
 * Native HD Neural TTS (bs-BA / hr-HR / sr-RS / en-US / en-GB / de-DE / es-ES), with disk caching
 * and broadcast FFmpeg mastering. Never falls back to synthetic robotic oscillators.
 */
export async function synthesizeNeuralVoiceOver(
  params: SynthesizeNeuralVoiceOverParams
): Promise<SynthesizeNeuralVoiceOverResult> {
  const preset = getVoiceOverPresetById(params.voiceId);
  const maxChars = params.isPreview ? 220 : 2800;
  const cleanText = sanitizeTtsText(params.scriptText, maxChars);
  if (!cleanText) {
    throw new Error('Please enter a Voice Over script.');
  }

  const safeSpeed = clamp(Number.isFinite(params.speed) ? params.speed : preset.defaultSpeed, 0.75, 1.5);
  const safePitch = clamp(Number.isFinite(params.pitchShiftPct) ? params.pitchShiftPct : 0, -20, 20);
  // Default to Native HD Neural for Balkan voices or previews (zero rate limits, native bs/hr/sr pronunciation),
  // or Gemini AI Studio when explicitly selected.
  const preferred: VoiceOverEngineMode =
    params.preferredEngine === 'gemini' || params.preferredEngine === 'neural-hd'
      ? params.preferredEngine
      : 'neural-hd';

  const cacheKey = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        v: 3,
        preferred,
        voiceId: preset.id,
        speed: Math.round(safeSpeed * 100),
        pitch: Math.round(safePitch),
        text: cleanText,
      })
    )
    .digest('hex')
    .slice(0, 20);

  const fileName = `vo-${cacheKey}.wav`;
  const filePath = path.join(params.mediaDir, fileName);

  // Instant disk cache hit
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 2048) {
    const cachedDur = parseWavDurationSec(fs.readFileSync(filePath));
    if (cachedDur && cachedDur > 0.2) {
      return {
        fileName,
        filePath,
        durationSec: cachedDur,
        usedEngine: preferred,
        cached: true,
      };
    }
  }

  const rawId = `${cacheKey}-${Date.now()}`;
  let rawPath = '';
  let usedEngine: VoiceOverEngineMode = preferred;
  let fallbackNotice: string | undefined;

  const tryGemini = async (): Promise<string> => {
    const wavBuf = await synthesizeWithGeminiTts(cleanText, preset);
    const p = path.join(params.mediaDir, `${rawId}.gemini.wav`);
    fs.writeFileSync(p, wavBuf);
    return p;
  };

  const tryEdgeNeural = async (): Promise<string> => {
    const mp3Buf = await synthesizeWithEdgeNeuralTts(cleanText, preset, safeSpeed, safePitch);
    const p = path.join(params.mediaDir, `${rawId}.edge.mp3`);
    fs.writeFileSync(p, mp3Buf);
    return p;
  };

  try {
    if (preferred === 'gemini') {
      try {
        rawPath = await tryGemini();
        usedEngine = 'gemini';
      } catch (geminiErr) {
        const msg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
        console.warn('[VoiceOver] Gemini TTS unavailable, switching to HD Native Neural:', msg.slice(0, 140));
        rawPath = await tryEdgeNeural();
        usedEngine = 'neural-hd';
        fallbackNotice = 'Gemini quota busy — used HD Native Neural voice.';
      }
    } else {
      try {
        rawPath = await tryEdgeNeural();
        usedEngine = 'neural-hd';
      } catch (edgeErr) {
        const msg = edgeErr instanceof Error ? edgeErr.message : String(edgeErr);
        console.warn('[VoiceOver] HD Native Neural unavailable, switching to Gemini AI TTS:', msg.slice(0, 140));
        rawPath = await tryGemini();
        usedEngine = 'gemini';
        fallbackNotice = 'Used Gemini AI Studio voice.';
      }
    }

    const tmpOutPath = path.join(params.mediaDir, `${rawId}.master.wav`);
    const durationSec = await masterAudioToStudioWav({
      rawPath,
      outPath: tmpOutPath,
      ffmpegBin: params.ffmpegBin,
      ffmpegThreads: params.ffmpegThreads ?? 2,
      speed: safeSpeed,
      pitchShiftPct: safePitch,
      applySpeedAndPitch: usedEngine === 'gemini',
    });

    fs.renameSync(tmpOutPath, filePath);

    return {
      fileName,
      filePath,
      durationSec,
      usedEngine,
      cached: false,
      fallbackNotice,
    };
  } finally {
    if (rawPath && fs.existsSync(rawPath)) {
      try {
        fs.unlinkSync(rawPath);
      } catch {
        // ignore cleanup error
      }
    }
  }
}
