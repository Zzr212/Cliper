/**
 * Pure watchdog & finalization helpers that prevent browser video exports from
 * stalling at ~68%–70% during clip playback end, MediaRecorder.stop(), or AudioContext.close().
 */

export interface MediaRecorderAudioCaptureInput {
  videoId?: string;
  youtubeId?: string;
  hasSourceAudio?: boolean;
  outroSoundSec: number;
}

/**
 * Determines whether browser MediaRecorder needs a live WebAudio MediaStreamDestination track.
 * When the server already holds authoritative source media (`videoId` or `youtubeId`), the server
 * muxes lossless source audio, End Scene audio, and Music/SFX tracks cleanly via FFmpeg, so
 * recording video-only canvas frames avoids mobile Safari/Chrome MediaRecorder + AudioContext
 * hangs at 70% and allows muted <video> playback (never blocked by autoplay policies).
 */
export function shouldCaptureAudioInMediaRecorder(
  input: MediaRecorderAudioCaptureInput
): boolean {
  const hasServerVideo = Boolean(input.videoId && input.videoId.trim().length > 0);
  const hasServerYoutube = Boolean(input.youtubeId && input.youtubeId.trim().length > 0);
  if (hasServerVideo || hasServerYoutube) {
    return false;
  }
  return input.hasSourceAudio !== false || input.outroSoundSec > 0.1;
}

export interface ClipPlaybackTickState {
  currentTime: number;
  clipStart: number;
  clipEnd: number;
  videoEnded: boolean;
  videoPaused: boolean;
  elapsedWallMs: number;
  expectedDurationMs: number;
  stalledMs: number;
}

export type ClipPlaybackTickAction = 'continue' | 'nudge' | 'done';

/**
 * Evaluates whether a rendering clip frame loop should continue, nudge a stalled/paused
 * <video> element back into playback, or finish cleanly so exports never hang near clip end.
 */
export function evaluateClipPlaybackTick(
  state: ClipPlaybackTickState
): ClipPlaybackTickAction {
  const {
    currentTime,
    clipEnd,
    videoEnded,
    videoPaused,
    elapsedWallMs,
    expectedDurationMs,
    stalledMs,
  } = state;

  if (videoEnded || currentTime >= clipEnd - 0.025) {
    return 'done';
  }

  // Some FFmpeg / YouTube clips end 0.03s–0.35s earlier than nominal clipEnd without firing `ended`
  if (stalledMs >= 2200 && currentTime >= clipEnd - 0.45) {
    return 'done';
  }

  // Hard stall ceiling: if video time stops advancing for >= 4.5s, finish clip cleanly
  if (stalledMs >= 4500) {
    return 'done';
  }

  // Wall-clock ceiling prevents infinite loops if browser throttles video clock severely
  const maxWallMs = Math.max(10_000, expectedDurationMs * 2.6 + 6000);
  if (elapsedWallMs >= maxWallMs) {
    return 'done';
  }

  if (videoPaused || stalledMs >= 1200) {
    return 'nudge';
  }

  return 'continue';
}

export interface RecorderLike {
  state: 'inactive' | 'recording' | 'paused';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onstop: ((ev: any) => unknown) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onerror: ((ev: any) => unknown) | null;
  stop: () => void;
  requestData?: () => void;
}

export interface MediaStreamLike {
  getTracks: () => Array<{ stop: () => void }>;
}

/**
 * Safely finalizes a MediaRecorder without ever hanging on browsers (notably mobile Safari
 * and Android Chrome) where `recorder.stop()` can fail to fire `onstop` or where the recorder
 * already became `inactive` due to an internal encoder error.
 */
export async function finalizeMediaRecorderSafely(params: {
  recorder: RecorderLike;
  chunks: Blob[];
  mimeType: string;
  stream?: MediaStreamLike | null;
  signal?: AbortSignal;
  nudgeTracksAfterMs?: number;
  timeoutMs?: number;
}): Promise<Blob> {
  const {
    recorder,
    chunks,
    mimeType,
    stream,
    signal,
    nudgeTracksAfterMs = 1200,
    timeoutMs = 4500,
  } = params;

  const stopStreamTracks = () => {
    if (!stream) return;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore already-stopped track errors
      }
    }
  };

  if (signal?.aborted) {
    stopStreamTracks();
    const err = new Error('Export canceled.');
    err.name = 'AbortError';
    throw err;
  }

  // If recorder already stopped (e.g. due to prior error or track end), return buffered chunks immediately
  if (recorder.state === 'inactive') {
    stopStreamTracks();
    return new Blob(chunks, { type: mimeType });
  }

  return await new Promise<Blob>((resolve, reject) => {
    let settled = false;
    let nudgeTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (nudgeTimer !== null) {
        clearTimeout(nudgeTimer);
        nudgeTimer = null;
      }
      if (hardTimer !== null) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
      signal?.removeEventListener('abort', onAbort);
    };

    const finishWithBlob = () => {
      if (settled) return;
      settled = true;
      cleanup();
      stopStreamTracks();
      resolve(new Blob(chunks, { type: mimeType }));
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore
      }
      stopStreamTracks();
      const err = new Error('Export canceled.');
      err.name = 'AbortError';
      reject(err);
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    const prevOnStop = recorder.onstop;
    recorder.onstop = (ev: unknown) => {
      try {
        prevOnStop?.(ev);
      } catch {
        // Ignore
      }
      finishWithBlob();
    };

    const prevOnError = recorder.onerror;
    recorder.onerror = (ev: unknown) => {
      try {
        prevOnError?.(ev);
      } catch {
        // Ignore
      }
      finishWithBlob();
    };

    // Nudge stalled encoders by ending MediaStream tracks if onstop hasn't arrived quickly
    nudgeTimer = setTimeout(() => {
      if (!settled) {
        stopStreamTracks();
      }
    }, Math.max(100, nudgeTracksAfterMs));

    // Hard finalization cap guarantees we NEVER hang at 70%
    hardTimer = setTimeout(() => {
      finishWithBlob();
    }, Math.max(250, timeoutMs));

    try {
      if (recorder.state === 'recording' && typeof recorder.requestData === 'function') {
        try {
          recorder.requestData();
        } catch {
          // Ignore browsers that reject requestData right before stop
        }
      }
      recorder.stop();
    } catch {
      finishWithBlob();
    }
  });
}

/**
 * Closes an AudioContext with a strict timeout so suspended/interrupted iOS Safari
 * AudioContexts can never freeze the export pipeline at 70%.
 */
export async function closeAudioContextSafely(
  ctx: { close: () => Promise<void> } | null | undefined,
  timeoutMs = 350
): Promise<void> {
  if (!ctx) return;
  await Promise.race([
    ctx.close().catch(() => {}),
    new Promise<void>((resolve) => {
      setTimeout(resolve, Math.max(50, timeoutMs));
    }),
  ]);
}
