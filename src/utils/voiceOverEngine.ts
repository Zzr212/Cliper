import type { CaptionSegment, CaptionWord, VoiceOverPreset } from '../types/studio';

export const VOICE_OVER_SAMPLE_RATE = 44100;

export const VOICE_OVER_PRESETS: VoiceOverPreset[] = [
  // ================= MALE VOICES (12) =================
  {
    id: 'vo-marko-deep',
    name: 'Marko — Deep Narrator',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Studio Baritone',
    styleTag: 'Documentary & Story',
    description: 'Deep, authoritative male narrator voice for stories, documentaries, and serious shorts.',
    f0Hz: 104,
    formants: [480, 1380, 2420],
    warmth: 0.85,
    breathiness: 0.14,
    defaultSpeed: 1.0,
    speechLangCode: 'hr-HR',
    geminiVoiceName: 'Charon',
    geminiStylePrompt:
      'Deep, authoritative Bosnian/Croatian male documentary narrator, warm studio baritone, clear natural pronunciation',
    edgeVoiceName: 'hr-HR-SreckoNeural',
    defaultPitchHz: -4,
    previewSampleText: 'Dobrodošli u ClipStudio. Ovako zvuči duboki studijski narator za vaše priče.',
  },
  {
    id: 'vo-matej-hype',
    name: 'Matej — Viral Shorts Creator',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Modern Dynamic',
    styleTag: 'TikTok & Reels Hype',
    description: 'Fast, energetic, crisp male voice built for TikTok, Reels, and YouTube Shorts.',
    f0Hz: 128,
    formants: [540, 1580, 2650],
    warmth: 0.65,
    breathiness: 0.12,
    defaultSpeed: 1.08,
    speechLangCode: 'sr-RS',
    geminiVoiceName: 'Puck',
    geminiStylePrompt:
      'Energetic, punchy young Balkan male TikTok and Reels creator, crisp modern Serbian/Croatian delivery, engaging hook',
    edgeVoiceName: 'sr-RS-NicholasNeural',
    defaultPitchHz: 4,
    previewSampleText: 'Zaustavi skrolanje! Evo trika koji odmah podiže preglede na tvojim klipovima.',
  },
  {
    id: 'vo-nikola-cinema',
    name: 'Nikola — Cinema Trailer',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Epic Bass',
    styleTag: 'Movie Trailer',
    description: 'Cinematic deep bass with rich resonance for dramatic trailers and motivation.',
    f0Hz: 92,
    formants: [440, 1260, 2320],
    warmth: 0.92,
    breathiness: 0.18,
    defaultSpeed: 0.95,
    speechLangCode: 'bs-BA',
    geminiVoiceName: 'Fenrir',
    geminiStylePrompt:
      'Cinematic deep bass Bosnian male movie trailer narrator, dramatic resonant tone, powerful slow cadence',
    edgeVoiceName: 'bs-BA-GoranNeural',
    defaultPitchHz: -8,
    previewSampleText: 'U svijetu punom buke, samo jedna priča ostaje zapamćena zauvijek.',
  },
  {
    id: 'vo-luka-podcast',
    name: 'Luka — Podcast Host',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Warm Conversational',
    styleTag: 'Podcast & Vlog',
    description: 'Warm, natural studio host voice with a rich podcast broadcast tone.',
    f0Hz: 116,
    formants: [510, 1460, 2500],
    warmth: 0.82,
    breathiness: 0.15,
    defaultSpeed: 1.02,
    speechLangCode: 'hr-HR',
    geminiVoiceName: 'Charon',
    geminiStylePrompt:
      'Warm, relaxed, conversational Croatian/Bosnian male podcast host speaking closely into a studio microphone',
    edgeVoiceName: 'bs-BA-GoranNeural',
    defaultPitchHz: 0,
    previewSampleText: 'Pozdrav svima! Danas pričamo o stvarima koje rijetko ko spominje naglas.',
  },
  {
    id: 'vo-stefan-tech',
    name: 'Stefan — Tech & Finance',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Crisp Baritone',
    styleTag: 'Explainer & Biz',
    description: 'Precise, clean, persuasive male voice for business, finance, AI, and explainer clips.',
    f0Hz: 121,
    formants: [525, 1520, 2580],
    warmth: 0.72,
    breathiness: 0.1,
    defaultSpeed: 1.04,
    speechLangCode: 'sr-RS',
    geminiVoiceName: 'Puck',
    geminiStylePrompt:
      'Clear, confident, articulate Serbian/Croatian male tech and finance presenter, crisp broadcast diction',
    edgeVoiceName: 'sr-RS-NicholasNeural',
    defaultPitchHz: -2,
    previewSampleText: 'Ovaj novi sistem štedi sate rada i donosi studijski kvalitet za par sekundi.',
  },
  {
    id: 'vo-davor-sport',
    name: 'Davor — Arena Commentator',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'High Energy',
    styleTag: 'Gaming & Sports',
    description: 'Powerful high-energy commentator voice crafted for gaming and sports highlights.',
    f0Hz: 134,
    formants: [565, 1640, 2720],
    warmth: 0.62,
    breathiness: 0.11,
    defaultSpeed: 1.1,
    speechLangCode: 'bs-BA',
    geminiVoiceName: 'Fenrir',
    geminiStylePrompt:
      'Excited, high-energy Balkan sports and gaming commentator, enthusiastic fast-paced Bosnian/Croatian delivery',
    edgeVoiceName: 'hr-HR-SreckoNeural',
    defaultPitchHz: 5,
    previewSampleText: 'Nevjerovatan potez u posljednjoj sekundi! Pogledajte ovaj trenutak još jednom!',
  },
  {
    id: 'vo-adam-us',
    name: 'Adam — Viral Narrator (US)',
    gender: 'male',
    language: 'English (US)',
    accentLabel: 'American Deep',
    styleTag: 'Viral Storytelling',
    description: 'Iconic deep American narrator voice used in top viral shorts and documentaries.',
    f0Hz: 102,
    formants: [475, 1360, 2410],
    warmth: 0.88,
    breathiness: 0.14,
    defaultSpeed: 1.02,
    speechLangCode: 'en-US',
    geminiVoiceName: 'Charon',
    geminiStylePrompt:
      'Iconic deep American male viral documentary narrator, crisp, gripping, confident storytelling voice',
    edgeVoiceName: 'en-US-AndrewNeural',
    defaultPitchHz: -3,
    previewSampleText: 'Nobody noticed this hidden detail until the final second of the clip.',
  },
  {
    id: 'vo-marcus-motivational',
    name: 'Marcus — Stoic Motivation (US)',
    gender: 'male',
    language: 'English (US)',
    accentLabel: 'Gravel Baritone',
    styleTag: 'Mindset & Gym',
    description: 'Commanding, resonant baritone tailored for gym, discipline, and stoic edits.',
    f0Hz: 96,
    formants: [455, 1310, 2360],
    warmth: 0.9,
    breathiness: 0.2,
    defaultSpeed: 0.94,
    speechLangCode: 'en-US',
    geminiVoiceName: 'Fenrir',
    geminiStylePrompt:
      'Commanding, gravelly deep American male motivational speaker, stoic, calm, resonant and intense',
    edgeVoiceName: 'en-US-BrianNeural',
    defaultPitchHz: -7,
    previewSampleText: 'Discipline is the bridge between the life you have and the life you want.',
  },
  {
    id: 'vo-oliver-uk',
    name: 'Oliver — BBC Documentary (UK)',
    gender: 'male',
    language: 'English (UK)',
    accentLabel: 'British RP',
    styleTag: 'Luxury & History',
    description: 'Refined British studio narrator with velvet warmth and crystal articulation.',
    f0Hz: 112,
    formants: [495, 1440, 2510],
    warmth: 0.8,
    breathiness: 0.13,
    defaultSpeed: 1.0,
    speechLangCode: 'en-GB',
    geminiVoiceName: 'Charon',
    geminiStylePrompt:
      'Refined British RP male BBC documentary narrator, velvety warmth, crisp, dignified articulation',
    edgeVoiceName: 'en-GB-RyanNeural',
    defaultPitchHz: -2,
    previewSampleText: 'Across centuries of craft, precision has always defined true excellence.',
  },
  {
    id: 'vo-ethan-hype',
    name: 'Ethan — Fast Creator (US)',
    gender: 'male',
    language: 'English (US)',
    accentLabel: 'Gen-Z Creator',
    styleTag: 'MrBeast / Fast Pace',
    description: 'Punchy, fast-paced creator voice designed for high-retention first 3-second hooks.',
    f0Hz: 132,
    formants: [555, 1620, 2690],
    warmth: 0.64,
    breathiness: 0.1,
    defaultSpeed: 1.1,
    speechLangCode: 'en-US',
    geminiVoiceName: 'Puck',
    geminiStylePrompt:
      'Upbeat, energetic young American YouTube Shorts creator, fast-paced, enthusiastic and super clear',
    edgeVoiceName: 'en-US-GuyNeural',
    defaultPitchHz: 4,
    previewSampleText: 'Stop scrolling! This editing workflow cuts your video production time in half.',
  },
  {
    id: 'vo-lukas-de',
    name: 'Lukas — Studio Pro (DE)',
    gender: 'male',
    language: 'Deutsch (DE)',
    accentLabel: 'Hochdeutsch',
    styleTag: 'Business & Reels',
    description: 'Professional deep German male voice tailored for shorts, business, and explainers.',
    f0Hz: 110,
    formants: [490, 1410, 2480],
    warmth: 0.81,
    breathiness: 0.12,
    defaultSpeed: 1.0,
    speechLangCode: 'de-DE',
    geminiVoiceName: 'Charon',
    geminiStylePrompt:
      'Professional, warm Hochdeutsch German male studio voiceover speaker, clear modern broadcast style',
    edgeVoiceName: 'de-DE-ConradNeural',
    defaultPitchHz: -2,
    previewSampleText: 'Willkommen im Studio. So erstellst du in wenigen Sekunden virale Kurzvideos.',
  },
  {
    id: 'vo-carlos-es',
    name: 'Carlos — Locutor Pro (ES)',
    gender: 'male',
    language: 'Español',
    accentLabel: 'Neutral Studio',
    styleTag: 'Viral & Cine',
    description: 'Warm, powerful Spanish male narrator voice for viral stories and global content.',
    f0Hz: 114,
    formants: [505, 1450, 2520],
    warmth: 0.83,
    breathiness: 0.14,
    defaultSpeed: 1.02,
    speechLangCode: 'es-ES',
    geminiVoiceName: 'Fenrir',
    geminiStylePrompt:
      'Warm, powerful professional Spanish male voiceover narrator, crisp studio articulation',
    edgeVoiceName: 'es-ES-AlvaroNeural',
    defaultPitchHz: -2,
    previewSampleText: 'Bienvenido al estudio. Descubre cómo transformar cualquier clip en un éxito viral.',
  },

  // ================= FEMALE VOICES (12) =================
  {
    id: 'vo-ana-warm',
    name: 'Ana — Warm Storyteller',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Velvet Alto',
    styleTag: 'Story & Lifestyle',
    description: 'Warm, friendly, natural female voice for storytelling, lifestyle, travel, and vlogs.',
    f0Hz: 196,
    formants: [660, 1880, 2920],
    warmth: 0.86,
    breathiness: 0.18,
    defaultSpeed: 1.0,
    speechLangCode: 'hr-HR',
    geminiVoiceName: 'Kore',
    geminiStylePrompt:
      'Warm, friendly, natural Croatian/Bosnian female storyteller, smooth studio voice for lifestyle and travel',
    edgeVoiceName: 'hr-HR-GabrijelaNeural',
    defaultPitchHz: -2,
    previewSampleText: 'Dobrodošli! Danas vam otkrivam jednostavan način da svaki video izgleda filmski.',
  },
  {
    id: 'vo-maja-tiktok',
    name: 'Maja — Viral TikTok & Reels',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Upbeat Creator',
    styleTag: 'Viral Hook',
    description: 'Modern, upbeat, recognizable female creator voice for viral TikTok and Reels clips.',
    f0Hz: 224,
    formants: [720, 2060, 3120],
    warmth: 0.68,
    breathiness: 0.14,
    defaultSpeed: 1.08,
    speechLangCode: 'sr-RS',
    geminiVoiceName: 'Zephyr',
    geminiStylePrompt:
      'Bright, upbeat young Balkan female TikTok and Instagram Reels creator, lively natural Serbian/Croatian tone',
    edgeVoiceName: 'sr-RS-SophieNeural',
    defaultPitchHz: 4,
    previewSampleText: 'Čekaj, nemoj preskočiti ovaj video! Ovaj trik će ti potpuno promijeniti montažu.',
  },
  {
    id: 'vo-elena-studio',
    name: 'Elena — Crisp Studio Anchor',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Broadcast Pro',
    styleTag: 'News & Explainer',
    description: 'Crystal-clear broadcast studio voice for news, tutorials, and product reviews.',
    f0Hz: 204,
    formants: [680, 1940, 2980],
    warmth: 0.76,
    breathiness: 0.11,
    defaultSpeed: 1.03,
    speechLangCode: 'bs-BA',
    geminiVoiceName: 'Kore',
    geminiStylePrompt:
      'Crystal-clear, poised Bosnian/Croatian female broadcast TV anchor, authoritative and articulate',
    edgeVoiceName: 'bs-BA-VesnaNeural',
    defaultPitchHz: 0,
    previewSampleText: 'Evo najvažnijih detalja koje trebate znati za savršenu sinhronizaciju zvuka i slike.',
  },
  {
    id: 'vo-sara-aesthetic',
    name: 'Sara — Soft Aesthetic & ASMR',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Soft Intimate',
    styleTag: 'Aesthetic & Beauty',
    description: 'Gentle, soothing voice with soft breathy warmth for aesthetic, beauty, and calm edits.',
    f0Hz: 212,
    formants: [695, 1980, 3040],
    warmth: 0.9,
    breathiness: 0.28,
    defaultSpeed: 0.94,
    speechLangCode: 'hr-HR',
    geminiVoiceName: 'Zephyr',
    geminiStylePrompt:
      'Soft, gentle, calming Bosnian/Croatian female aesthetic voiceover, intimate, airy, soothing delivery',
    edgeVoiceName: 'bs-BA-VesnaNeural',
    defaultPitchHz: -4,
    previewSampleText: 'Udahni duboko i uživaj u svakom kadru koji donosi mir i inspiraciju.',
  },
  {
    id: 'vo-klara-promo',
    name: 'Klara — Commercial & Brand',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Agency Voice',
    styleTag: 'Ads & E-Commerce',
    description: 'Confident commercial female voice for product launches, brands, and UGC ads.',
    f0Hz: 218,
    formants: [705, 2010, 3070],
    warmth: 0.78,
    breathiness: 0.13,
    defaultSpeed: 1.05,
    speechLangCode: 'sr-RS',
    geminiVoiceName: 'Kore',
    geminiStylePrompt:
      'Confident, persuasive Balkan female commercial brand narrator, polished agency advertisement voice',
    edgeVoiceName: 'hr-HR-GabrijelaNeural',
    defaultPitchHz: 3,
    previewSampleText: 'Podigni svoj sadržaj na viši nivo uz profesionalnu montažu u samo nekoliko klikova.',
  },
  {
    id: 'vo-nina-podcast',
    name: 'Nina — Deep Podcast Alto',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Rich Alto',
    styleTag: 'Psychology & Docs',
    description: 'Rich, velvety female alto voice that builds trust in educational and psychology clips.',
    f0Hz: 182,
    formants: [635, 1810, 2850],
    warmth: 0.88,
    breathiness: 0.16,
    defaultSpeed: 0.97,
    speechLangCode: 'bs-BA',
    geminiVoiceName: 'Kore',
    geminiStylePrompt:
      'Rich, warm low-alto Serbian/Bosnian female podcast narrator, thoughtful, calm and trustworthy',
    edgeVoiceName: 'sr-RS-SophieNeural',
    defaultPitchHz: -6,
    previewSampleText: 'Psihologija pažnje pokazuje da prve tri sekunde odlučuju hoće li gledalac ostati.',
  },
  {
    id: 'vo-chloe-us',
    name: 'Chloe — Viral Creator (US)',
    gender: 'female',
    language: 'English (US)',
    accentLabel: 'California Bright',
    styleTag: 'TikTok & UGC',
    description: 'Bright, expressive American female voice loved by UGC creators and viral shorts.',
    f0Hz: 226,
    formants: [730, 2080, 3150],
    warmth: 0.72,
    breathiness: 0.15,
    defaultSpeed: 1.08,
    speechLangCode: 'en-US',
    geminiVoiceName: 'Zephyr',
    geminiStylePrompt:
      'Bright, expressive young California American female TikTok and UGC creator, natural conversational energy',
    edgeVoiceName: 'en-US-JennyNeural',
    defaultPitchHz: 3,
    previewSampleText: 'You are not going to believe how fast you can edit viral shorts right in your browser.',
  },
  {
    id: 'vo-sophia-cinema',
    name: 'Sophia — Velvet Narrator (US)',
    gender: 'female',
    language: 'English (US)',
    accentLabel: 'Warm Cinema Alto',
    styleTag: 'Story & Essay',
    description: 'Warm, cinematic female alto ideal for video essays, luxury brands, and storytelling.',
    f0Hz: 188,
    formants: [648, 1840, 2890],
    warmth: 0.89,
    breathiness: 0.19,
    defaultSpeed: 0.98,
    speechLangCode: 'en-US',
    geminiVoiceName: 'Kore',
    geminiStylePrompt:
      'Warm, velvety American female cinema narrator, poised video-essay storytelling tone',
    edgeVoiceName: 'en-US-AvaNeural',
    defaultPitchHz: -3,
    previewSampleText: 'Every unforgettable story begins with a single frame that captures your imagination.',
  },
  {
    id: 'vo-amelia-uk',
    name: 'Amelia — London Studio (UK)',
    gender: 'female',
    language: 'English (UK)',
    accentLabel: 'Modern British',
    styleTag: 'Editorial & Luxury',
    description: 'Sophisticated British female voice with poised cadence and studio clarity.',
    f0Hz: 206,
    formants: [685, 1950, 3010],
    warmth: 0.82,
    breathiness: 0.14,
    defaultSpeed: 1.0,
    speechLangCode: 'en-GB',
    geminiVoiceName: 'Kore',
    geminiStylePrompt:
      'Sophisticated modern British female studio narrator, crisp London editorial delivery',
    edgeVoiceName: 'en-GB-SoniaNeural',
    defaultPitchHz: 0,
    previewSampleText: 'Welcome to ClipStudio, where effortless design meets broadcast quality.',
  },
  {
    id: 'vo-mila-soft',
    name: 'Mila — Whisper Aesthetic (US)',
    gender: 'female',
    language: 'English (US)',
    accentLabel: 'Soft Airy',
    styleTag: 'Aesthetic & Calm',
    description: 'Gentle, intimate airy female voice for calming reels, wellness, and poetry.',
    f0Hz: 214,
    formants: [700, 1990, 3060],
    warmth: 0.91,
    breathiness: 0.3,
    defaultSpeed: 0.92,
    speechLangCode: 'en-US',
    geminiVoiceName: 'Zephyr',
    geminiStylePrompt:
      'Gentle, calm, airy American female voice for wellness, mindfulness, and soft aesthetic reels',
    edgeVoiceName: 'en-US-EmmaNeural',
    defaultPitchHz: -4,
    previewSampleText: 'Slow down for a moment and let the visuals tell the story in silence.',
  },
  {
    id: 'vo-hanna-de',
    name: 'Hanna — Creator Pro (DE)',
    gender: 'female',
    language: 'Deutsch (DE)',
    accentLabel: 'Modern Deutsch',
    styleTag: 'Reels & Marketing',
    description: 'Clear, friendly German female voice crafted for social clips and product videos.',
    f0Hz: 208,
    formants: [690, 1960, 3020],
    warmth: 0.8,
    breathiness: 0.14,
    defaultSpeed: 1.02,
    speechLangCode: 'de-DE',
    geminiVoiceName: 'Kore',
    geminiStylePrompt:
      'Clear, friendly modern German female social media creator voice, crisp Hochdeutsch',
    edgeVoiceName: 'de-DE-KatjaNeural',
    defaultPitchHz: 0,
    previewSampleText: 'Mit diesem Studio erstellst du professionelle Voiceovers und perfekte Untertitel.',
  },
  {
    id: 'vo-valeria-es',
    name: 'Valeria — Voz Viral (ES)',
    gender: 'female',
    language: 'Español',
    accentLabel: 'Latam / España',
    styleTag: 'TikTok & Shorts',
    description: 'Expressive, natural Spanish female voice for shorts, tutorials, and narrations.',
    f0Hz: 216,
    formants: [705, 2005, 3080],
    warmth: 0.81,
    breathiness: 0.15,
    defaultSpeed: 1.04,
    speechLangCode: 'es-ES',
    geminiVoiceName: 'Zephyr',
    geminiStylePrompt:
      'Expressive, natural, vibrant Spanish female narrator for TikTok shorts and tutorials',
    edgeVoiceName: 'es-ES-ElviraNeural',
    defaultPitchHz: 1,
    previewSampleText: 'Descubre cómo dar vida a tus videos con voces claras y subtítulos automáticos.',
  },
];

export function getVoiceOverPresetById(voiceId: string): VoiceOverPreset {
  return VOICE_OVER_PRESETS.find((v) => v.id === voiceId) ?? VOICE_OVER_PRESETS[0];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Formats speed multiplier (0.75..1.5) to Microsoft Neural SSML prosody rate string (e.g. "+15%", "-10%").
 */
export function formatEdgeRate(speed: number): string {
  const safe = clamp(Number.isFinite(speed) ? speed : 1.0, 0.65, 1.65);
  const pct = Math.round((safe - 1) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

/**
 * Formats pitch shift percentage (-20..+20) plus preset character Hz offset into a clean SSML pitch string.
 */
export function formatEdgePitch(pitchShiftPct: number, presetBasePitchHz = 0): string {
  const safePct = clamp(Number.isFinite(pitchShiftPct) ? pitchShiftPct : 0, -20, 20);
  const hz = Math.round(clamp(presetBasePitchHz + safePct * 0.9, -24, 24));
  return hz >= 0 ? `+${hz}Hz` : `${hz}Hz`;
}

/**
 * Parses a standard RIFF WAVE buffer to return its exact audio duration in seconds.
 */
export function parseWavDurationSec(bytes: Uint8Array): number | null {
  if (!bytes || bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff =
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave =
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') return null;

  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ' && offset + 8 + 12 <= bytes.byteLength) {
      byteRate = view.getUint32(offset + 8 + 8, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (byteRate <= 0 || dataSize <= 0) return null;
  return round2(dataSize / byteRate);
}

/**
 * Builds the FFmpeg audio filter chain for mastering neural TTS output to 44.1kHz stereo WAV
 * with optional speed/pitch adjustment (used when post-processing Gemini WAV output).
 */
export function buildVoiceOverFfmpegFilter(params: {
  speed: number;
  pitchShiftPct: number;
  applySpeedAndPitch: boolean;
  inputSampleRate?: number;
}): string {
  const filters: string[] = [];
  const inSr = params.inputSampleRate ?? 24000;

  if (params.applySpeedAndPitch) {
    const safeSpeed = clamp(Number.isFinite(params.speed) ? params.speed : 1.0, 0.7, 1.6);
    const safePitchPct = clamp(Number.isFinite(params.pitchShiftPct) ? params.pitchShiftPct : 0, -20, 20);
    // Natural pitch shift factor (subtle: +-20% slider -> +-12% semitone shift so voice stays natural)
    const pitchFactor = 1 + (safePitchPct / 100) * 0.6;

    if (Math.abs(pitchFactor - 1) > 0.005) {
      const shiftedRate = Math.round(inSr * pitchFactor);
      filters.push(`asetrate=${shiftedRate}`);
      filters.push(`aresample=${VOICE_OVER_SAMPLE_RATE}`);
    }

    const compensatedTempo = clamp(safeSpeed / pitchFactor, 0.55, 1.9);
    if (Math.abs(compensatedTempo - 1) > 0.01) {
      filters.push(`atempo=${compensatedTempo.toFixed(4)}`);
    }
  }

  // Studio broadcast polish: remove sub-75Hz rumble, gentle clarity presence, smooth loudness
  filters.push('highpass=f=75');
  filters.push('acompressor=threshold=-18dB:ratio=2.4:attack=12:release=120:makeup=2');
  filters.push('alimiter=limit=0.95');

  return filters.join(',');
}

export interface VoiceOverWordTiming {
  word: string;
  startSec: number;
  endSec: number;
  pauseAfterSec: number;
}

/**
 * Computes natural speech cadence word timings for a script based on syllable length,
 * punctuation pauses (commas, periods, questions), and speech speed multiplier.
 */
export function computeVoiceOverWordTimings(
  scriptText: string,
  speed = 1.0
): { words: VoiceOverWordTiming[]; totalDurationSec: number } {
  const safeSpeed = clamp(Number.isFinite(speed) ? speed : 1.0, 0.6, 1.8);
  const tokens = (scriptText || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { words: [], totalDurationSec: 0 };
  }

  const words: VoiceOverWordTiming[] = [];
  let cursor = 0.06; // gentle lead-in

  for (let i = 0; i < tokens.length; i += 1) {
    const raw = tokens[i];
    const cleanLen = raw.replace(/[^a-zA-Z0-9čćžšđČĆŽŠĐäöüßÄÖÜáéíóúñ]/g, '').length;
    const vowelMatches = raw.match(/[aeiouyAEIOUYäöüáéíóú]+/g);
    const syllables = Math.max(1, vowelMatches ? vowelMatches.length : Math.ceil(cleanLen / 3));

    const baseWordDur = (0.14 + syllables * 0.085 + Math.min(4, cleanLen * 0.012)) / safeSpeed;
    const hasPeriod = /[.!?…]$/.test(raw);
    const hasComma = /[,;:—–-]$/.test(raw);
    const pauseAfterSec = (hasPeriod ? 0.24 : hasComma ? 0.12 : 0.03) / safeSpeed;

    const startSec = round2(cursor);
    const endSec = round2(cursor + Math.max(0.11, baseWordDur));
    words.push({
      word: raw,
      startSec,
      endSec,
      pauseAfterSec: round2(pauseAfterSec),
    });

    cursor = endSec + pauseAfterSec;
  }

  const totalDurationSec = round2(Math.max(0.6, cursor + 0.08));
  return { words, totalDurationSec };
}

/**
 * Generates word-synced CaptionSegment[] from the Voice Over script.
 * When `actualDurationSec` is passed (from the real neural audio file), all word timestamps
 * are proportionally calibrated to match the exact spoken duration without drift.
 */
export function buildSyncedCaptionsFromVoiceOver(
  scriptText: string,
  startOffsetSec = 0,
  speed = 1.0,
  maxWordsPerSegment = 5,
  actualDurationSec?: number
): { segments: CaptionSegment[]; durationSec: number } {
  const { words, totalDurationSec } = computeVoiceOverWordTimings(scriptText, speed);
  if (words.length === 0) {
    return { segments: [], durationSec: 0 };
  }

  const safeOffset = Math.max(0, Number.isFinite(startOffsetSec) ? startOffsetSec : 0);
  const targetDuration =
    actualDurationSec && Number.isFinite(actualDurationSec) && actualDurationSec > 0.25
      ? round2(actualDurationSec)
      : totalDurationSec;
  const scale = totalDurationSec > 0 ? targetDuration / totalDurationSec : 1;

  const segments: CaptionSegment[] = [];
  let chunk: CaptionWord[] = [];
  let segIndex = 1;

  const flushChunk = () => {
    if (chunk.length === 0) return;
    segments.push({
      id: `vo-seg-${segIndex++}`,
      start: chunk[0].start,
      end: chunk[chunk.length - 1].end,
      text: chunk.map((w) => w.word).join(' '),
      words: chunk,
    });
    chunk = [];
  };

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const wStart = round2(safeOffset + w.startSec * scale);
    const wEnd = round2(Math.max(wStart + 0.08, safeOffset + w.endSec * scale));
    chunk.push({
      word: w.word,
      start: wStart,
      end: wEnd,
    });

    const endsSentence = /[.!?…]$/.test(w.word);
    const endsClause = /[,;:]$/.test(w.word) && chunk.length >= 3;
    if (chunk.length >= maxWordsPerSegment || endsSentence || endsClause) {
      flushChunk();
    }
  }
  flushChunk();

  return {
    segments,
    durationSec: targetDuration,
  };
}
