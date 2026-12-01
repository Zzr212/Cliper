export interface FfmpegResourceProfile {
  isLowResource: boolean;
  totalMemMb: number;
  cpuCount: number;
  maxConcurrency: number;
  ffmpegThreads: number;
  x264Preset: 'ultrafast' | 'veryfast';
  x264MemoryArgs: string[];
  maxUploadDimension: number;
  ffmpegTimeoutMs: number;
  sequentialProbing: boolean;
}

export function computeFfmpegResourceProfile(opts: {
  totalMemMb: number;
  cpuCount: number;
  forceLowResource?: boolean;
  maxConcurrencyOverride?: number;
}): FfmpegResourceProfile {
  const safeMem = Math.max(256, Math.round(Number(opts.totalMemMb) || 1024));
  const safeCpu = Math.max(1, Math.round(Number(opts.cpuCount) || 1));
  const isLowResource = Boolean(opts.forceLowResource) || safeMem <= 2200 || safeCpu <= 2;

  const defaultConcurrency = isLowResource
    ? 1
    : Math.min(4, Math.max(2, Math.floor(safeCpu / 2)));

  const override = Number(opts.maxConcurrencyOverride);
  const maxConcurrency =
    Number.isFinite(override) && override >= 1
      ? Math.min(8, Math.floor(override))
      : defaultConcurrency;

  if (isLowResource) {
    return {
      isLowResource: true,
      totalMemMb: safeMem,
      cpuCount: safeCpu,
      maxConcurrency,
      ffmpegThreads: 1,
      x264Preset: 'ultrafast',
      x264MemoryArgs: ['-threads', '1', '-rc-lookahead', '10', '-refs', '1', '-bf', '0'],
      maxUploadDimension: 1280,
      ffmpegTimeoutMs: 600000,
      sequentialProbing: true,
    };
  }

  const threads = Math.min(4, Math.max(2, safeCpu));
  return {
    isLowResource: false,
    totalMemMb: safeMem,
    cpuCount: safeCpu,
    maxConcurrency,
    ffmpegThreads: threads,
    x264Preset: 'veryfast',
    x264MemoryArgs: ['-threads', String(threads)],
    maxUploadDimension: 1920,
    ffmpegTimeoutMs: 240000,
    sequentialProbing: false,
  };
}

export function buildUploadScaleFilter(maxDimension: number): string {
  const cap = Math.max(480, Math.min(3840, Math.round(maxDimension)));
  return `scale='min(${cap},iw)':'min(${cap},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p`;
}

export function canStreamCopyUploadedVideo(params: {
  ext: string;
  vCodec: string;
  isStandard8Bit420: boolean;
  hasMuxedYtAudio: boolean;
}): boolean {
  const cleanExt = params.ext.toLowerCase();
  const isMp4CompatibleContainer =
    cleanExt === '.mp4' || cleanExt === '.mov' || cleanExt === '.m4v';
  return (
    isMp4CompatibleContainer &&
    params.vCodec.toLowerCase() === 'h264' &&
    params.isStandard8Bit420 &&
    !params.hasMuxedYtAudio
  );
}

export function sanitizeJobId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(trimmed)) return null;
  return trimmed;
}

export class AsyncTaskQueue {
  private readonly maxConcurrency: number;
  private running = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(maxConcurrency = 1) {
    this.maxConcurrency = Math.max(1, Math.floor(maxConcurrency));
  }

  get activeCount(): number {
    return this.running;
  }

  get pendingCount(): number {
    return this.waiting.length;
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.running += 1;
        Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            this.running = Math.max(0, this.running - 1);
            const next = this.waiting.shift();
            if (next) next();
          });
      };

      if (this.running < this.maxConcurrency) {
        start();
      } else {
        this.waiting.push(start);
      }
    });
  }
}
