import type { ExportQuality } from '../types/studio';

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

/**
 * On low-resource servers (1/8 OCPU / 1 GB RAM), browser-captured VP8/VP9 WebM files
 * can be accepted directly without a 60-120s CPU-heavy H.264 transcode during upload,
 * because the recording browser already decodes its own WebM codec natively and export
 * handles final MP4 conversion.
 */
export function canDirectAcceptWebmUpload(params: {
  ext: string;
  vCodec: string;
  isLowResource: boolean;
  hasMuxedYtAudio: boolean;
}): boolean {
  const cleanExt = params.ext.toLowerCase();
  const codec = params.vCodec.toLowerCase();
  return (
    params.isLowResource &&
    cleanExt === '.webm' &&
    (codec === 'vp8' || codec === 'vp9') &&
    !params.hasMuxedYtAudio
  );
}

/**
 * When the browser's hardware MediaRecorder already encoded the canvas export directly
 * to 8-bit 4:2:0 H.264 MP4 at the exact requested dimensions, the server can stream-copy
 * the video (`-c:v copy`) and only mux clean audio, slashing export time from ~120s to ~2s.
 */
export function canStreamCopyExportVideo(params: {
  safeExt: 'mp4' | 'webm' | 'mov';
  vCodec: string;
  isStandard8Bit420: boolean;
  inputWidth: number;
  inputHeight: number;
  targetWidth: number;
  targetHeight: number;
}): boolean {
  if (params.safeExt !== 'mp4' && params.safeExt !== 'mov') return false;
  if (params.vCodec.toLowerCase() !== 'h264' || !params.isStandard8Bit420) return false;
  return (
    params.inputWidth > 0 &&
    params.inputHeight > 0 &&
    params.inputWidth === params.targetWidth &&
    params.inputHeight === params.targetHeight
  );
}

export interface YouTubeAudioMuxPlan {
  outExt: '.webm' | '.mp4';
  videoArgs: string[];
  audioCodec: 'libopus' | 'aac';
  faststart: boolean;
}

/**
 * Chooses the fastest valid container & video stream strategy when attaching clean YouTube audio
 * to a recorded clip. Crucially prevents FFmpeg from trying to `-c:v copy` VP8/VP9 into `.mp4`,
 * and avoids 60-180s software libx264 re-encoding on low-resource VPS servers.
 */
export function buildYouTubeAudioMuxPlan(params: {
  mediaExt: string;
  vCodec: string;
  isStandard8Bit420: boolean;
  isLowResource: boolean;
  preserveWebmContainer?: boolean;
  uploadScaleFilter: string;
  x264Preset: 'ultrafast' | 'veryfast';
  x264MemoryArgs: string[];
}): YouTubeAudioMuxPlan {
  const cleanExt = params.mediaExt.toLowerCase();
  const codec = params.vCodec.toLowerCase();

  if (
    cleanExt === '.webm' &&
    (codec === 'vp8' || codec === 'vp9' || codec === '') &&
    (params.isLowResource || params.preserveWebmContainer)
  ) {
    return {
      outExt: '.webm',
      videoArgs: ['-c:v', 'copy'],
      audioCodec: 'libopus',
      faststart: false,
    };
  }

  if (
    canStreamCopyUploadedVideo({
      ext: cleanExt,
      vCodec: codec,
      isStandard8Bit420: params.isStandard8Bit420,
      hasMuxedYtAudio: false,
    })
  ) {
    return {
      outExt: '.mp4',
      videoArgs: ['-c:v', 'copy'],
      audioCodec: 'aac',
      faststart: true,
    };
  }

  return {
    outExt: '.mp4',
    videoArgs: [
      '-vf',
      params.uploadScaleFilter,
      '-c:v',
      'libx264',
      '-profile:v',
      'main',
      '-level',
      '4.1',
      '-preset',
      params.x264Preset,
      '-crf',
      params.isLowResource ? '23' : '21',
      '-pix_fmt',
      'yuv420p',
      ...params.x264MemoryArgs,
    ],
    audioCodec: 'aac',
    faststart: true,
  };
}

export function sanitizeJobId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeExportQuality(raw: unknown): ExportQuality {
  if (raw === '720p' || raw === '480p' || raw === '1080p') {
    return raw;
  }
  return '1080p';
}

export interface QueuePositionSnapshot {
  waiting: boolean;
  position: number;
  total: number;
}

export interface EnqueueTaskOptions {
  signal?: AbortSignal;
  onAbort?: () => void;
}

function makeQueueAbortError(message = 'Job was canceled.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export class AsyncTaskQueue {
  private readonly maxConcurrency: number;
  private readonly activeTasks = new Map<string, { onAbort?: () => void }>();
  private readonly waiting: Array<{
    id: string;
    start: () => void;
    cancel: () => void;
  }> = [];
  private seq = 0;

  constructor(maxConcurrency = 1) {
    this.maxConcurrency = Math.max(1, Math.floor(maxConcurrency));
  }

  get activeCount(): number {
    return this.activeTasks.size;
  }

  get pendingCount(): number {
    return this.waiting.length;
  }

  get totalCount(): number {
    return this.activeTasks.size + this.waiting.length;
  }

  getQueuePosition(taskId: string): QueuePositionSnapshot | null {
    const total = this.totalCount;
    if (this.activeTasks.has(taskId)) {
      return { waiting: false, position: 1, total: Math.max(1, total) };
    }
    const idx = this.waiting.findIndex((item) => item.id === taskId);
    if (idx === -1) return null;
    const position = this.activeTasks.size + idx + 1;
    return { waiting: true, position, total: Math.max(position, total) };
  }

  /**
   * Immediately removes a queued task from the queue (freeing slots for everyone behind it)
   * or triggers the registered abort handler if the task is currently running.
   */
  cancel(taskId: string): 'queued' | 'active' | null {
    const waitIdx = this.waiting.findIndex((item) => item.id === taskId);
    if (waitIdx !== -1) {
      const [removed] = this.waiting.splice(waitIdx, 1);
      removed.cancel();
      return 'queued';
    }
    const active = this.activeTasks.get(taskId);
    if (active) {
      try {
        active.onAbort?.();
      } catch {
        // Ignore abort callback failure
      }
      return 'active';
    }
    return null;
  }

  enqueue<T>(task: () => Promise<T>, options?: EnqueueTaskOptions): Promise<T> {
    const id = `task-${++this.seq}`;
    return this.enqueueWithId(id, task, options);
  }

  enqueueWithId<T>(
    taskId: string,
    task: () => Promise<T>,
    options?: EnqueueTaskOptions
  ): Promise<T> {
    const signal = options?.signal;
    if (signal?.aborted) {
      return Promise.reject(makeQueueAbortError());
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;

      const onSignalAbort = () => {
        this.cancel(taskId);
      };

      const cleanupSignal = () => {
        signal?.removeEventListener('abort', onSignalAbort);
      };

      const start = () => {
        if (settled) return;
        if (signal?.aborted) {
          settled = true;
          cleanupSignal();
          reject(makeQueueAbortError());
          const next = this.waiting.shift();
          if (next) next.start();
          return;
        }
        this.activeTasks.set(taskId, { onAbort: options?.onAbort });
        const finishTask = () => {
          this.activeTasks.delete(taskId);
          cleanupSignal();
          const next = this.waiting.shift();
          if (next) next.start();
        };
        Promise.resolve()
          .then(task)
          .then(
            (val) => {
              settled = true;
              finishTask();
              resolve(val);
            },
            (err) => {
              settled = true;
              finishTask();
              reject(err);
            }
          );
      };

      const cancelWaiting = () => {
        if (settled) return;
        settled = true;
        cleanupSignal();
        try {
          options?.onAbort?.();
        } catch {
          // Ignore abort callback failure
        }
        reject(makeQueueAbortError());
      };

      signal?.addEventListener('abort', onSignalAbort, { once: true });

      if (this.activeTasks.size < this.maxConcurrency) {
        start();
      } else {
        this.waiting.push({ id: taskId, start, cancel: cancelWaiting });
      }
    });
  }
}
