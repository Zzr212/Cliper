import fs from 'node:fs';
import path from 'node:path';
import type { ExportFormat, ExportPlatform, ExportQuality, VideoSource } from '../types/studio';

export type BackgroundJobKind = 'upload' | 'export';
export type BackgroundJobStatus = 'queued' | 'processing' | 'ready' | 'error' | 'canceled';

export interface BackgroundExportResult {
  jobId: string;
  filename: string;
  mimeType: string;
  outPath: string;
  audioStatus: 'included' | 'missing';
  format: ExportFormat;
  quality: ExportQuality;
  platform: ExportPlatform;
  videoTitle?: string;
  sizeBytes?: number;
}

export interface BackgroundUserJob {
  id: string;
  userId: string;
  kind: BackgroundJobKind;
  status: BackgroundJobStatus;
  title: string;
  progressPct: number;
  message: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  acknowledged: boolean;
  uploadSource?: VideoSource;
  exportResult?: BackgroundExportResult;
  error?: string;
}

export interface BackgroundJobClientView {
  id: string;
  kind: BackgroundJobKind;
  status: BackgroundJobStatus;
  title: string;
  progressPct: number;
  message: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  acknowledged: boolean;
  uploadSource?: VideoSource;
  exportResult?: Omit<BackgroundExportResult, 'outPath'> & { downloadUrl: string };
  error?: string;
  queueWaiting?: boolean;
  queuePosition?: number;
  queueTotal?: number;
}

export const DEFAULT_BACKGROUND_JOB_TTL_MS = 24 * 60 * 60 * 1000;

interface PersistedJobFile {
  version: 1;
  jobs: BackgroundUserJob[];
}

export function toClientJobView(job: BackgroundUserJob): BackgroundJobClientView {
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    title: job.title,
    progressPct: job.progressPct,
    message: job.message,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    ...(job.completedAt !== undefined ? { completedAt: job.completedAt } : {}),
    acknowledged: job.acknowledged,
    ...(job.uploadSource ? { uploadSource: job.uploadSource } : {}),
    ...(job.exportResult
      ? {
          exportResult: {
            jobId: job.exportResult.jobId,
            filename: job.exportResult.filename,
            mimeType: job.exportResult.mimeType,
            audioStatus: job.exportResult.audioStatus,
            format: job.exportResult.format,
            quality: job.exportResult.quality,
            platform: job.exportResult.platform,
            videoTitle: job.exportResult.videoTitle,
            sizeBytes: job.exportResult.sizeBytes,
            downloadUrl: `/api/export/download/${encodeURIComponent(job.exportResult.jobId)}`,
          },
        }
      : {}),
    ...(job.error ? { error: job.error } : {}),
  };
}

/**
 * Persistent per-user background job registry for uploads and exports.
 * Survives page closes, sign-outs/sign-ins, and server restarts for 24 hours.
 */
export class BackgroundUserJobStore {
  private readonly filePath: string;
  private readonly jobs = new Map<string, BackgroundUserJob>();
  private readonly ttlMs: number;

  constructor(filePath: string, ttlMs = DEFAULT_BACKGROUND_JOB_TTL_MS) {
    this.filePath = filePath;
    this.ttlMs = ttlMs;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedJobFile>;
      if (!Array.isArray(parsed.jobs)) return;
      const now = Date.now();
      for (const item of parsed.jobs) {
        if (!item || typeof item.id !== 'string' || typeof item.userId !== 'string') continue;
        if (now - (item.updatedAt || item.createdAt || 0) > this.ttlMs) continue;
        // If the server restarted mid-processing, mark stale in-flight jobs as failed so users aren't stuck forever
        if (item.status === 'queued' || item.status === 'processing') {
          item.status = 'error';
          item.error = 'Server restarted before this job finished. Please try again.';
          item.updatedAt = now;
        }
        this.jobs.set(item.id, item);
      }
    } catch {
      // Ignore corrupt store file and start clean
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload: PersistedJobFile = {
        version: 1,
        jobs: Array.from(this.jobs.values()),
      };
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Ignore disk write failure on read-only FS
    }
  }

  upsertJob(job: BackgroundUserJob): BackgroundUserJob {
    const clean: BackgroundUserJob = {
      ...job,
      progressPct: Math.max(0, Math.min(100, Math.round(job.progressPct))),
    };
    this.jobs.set(clean.id, clean);
    this.saveToDisk();
    return clean;
  }

  updateJob(
    id: string,
    patch: Partial<Omit<BackgroundUserJob, 'id' | 'userId' | 'kind' | 'createdAt'>>
  ): BackgroundUserJob | null {
    const existing = this.jobs.get(id);
    if (!existing) return null;
    const next: BackgroundUserJob = {
      ...existing,
      ...patch,
      updatedAt: patch.updatedAt ?? Date.now(),
    };
    if (next.progressPct !== undefined) {
      next.progressPct = Math.max(0, Math.min(100, Math.round(next.progressPct)));
    }
    this.jobs.set(id, next);
    this.saveToDisk();
    return next;
  }

  getJob(id: string): BackgroundUserJob | null {
    return this.jobs.get(id) ?? null;
  }

  getJobForUser(id: string, userId: string): BackgroundUserJob | null {
    const job = this.jobs.get(id);
    if (!job || job.userId !== userId) return null;
    return job;
  }

  /**
   * Lists unacknowledged jobs for a specific user (active OR recently completed),
   * newest first. Strictly filters out canceled jobs and other users' jobs.
   */
  listPendingForUser(userId: string): BackgroundUserJob[] {
    if (!userId) return [];
    const results: BackgroundUserJob[] = [];
    for (const job of this.jobs.values()) {
      if (job.userId !== userId) continue;
      if (job.status === 'canceled') continue;
      if (job.acknowledged && (job.status === 'ready' || job.status === 'error')) continue;
      results.push(job);
    }
    results.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
    return results;
  }

  acknowledgeJob(id: string, userId: string): boolean {
    const job = this.jobs.get(id);
    if (!job || job.userId !== userId) return false;
    job.acknowledged = true;
    job.updatedAt = Date.now();
    this.jobs.set(id, job);
    this.saveToDisk();
    return true;
  }

  markCanceled(id: string, reason = 'Canceled by user.'): boolean {
    const job = this.jobs.get(id);
    if (!job) return false;
    job.status = 'canceled';
    job.acknowledged = true;
    job.error = reason;
    job.updatedAt = Date.now();
    this.jobs.set(id, job);
    this.saveToDisk();
    return true;
  }

  /**
   * Returns a set of file basenames currently referenced by non-expired jobs
   * so the periodic stale-file reaper does not delete an un-downloaded background export or upload!
   */
  getProtectedFileNames(): Set<string> {
    const names = new Set<string>();
    for (const job of this.jobs.values()) {
      if (job.status === 'canceled') continue;
      if (job.exportResult?.outPath) {
        names.add(path.basename(job.exportResult.outPath));
      }
      if (job.uploadSource?.streamUrl) {
        const cleanUrl = job.uploadSource.streamUrl.split('?')[0];
        const seg = path.basename(cleanUrl);
        if (seg) {
          names.add(seg);
          names.add(`${seg}.mp4`);
          names.add(`${seg}.webm`);
        }
      }
      if (job.uploadSource?.id) {
        names.add(`${job.uploadSource.id}.mp4`);
        names.add(`${job.uploadSource.id}.webm`);
      }
    }
    return names;
  }

  pruneExpired(now = Date.now(), exportDir?: string): number {
    let removed = 0;
    const resolvedExportDir = exportDir ? path.resolve(exportDir) : null;
    for (const [id, job] of this.jobs.entries()) {
      if (job.status === 'queued' || job.status === 'processing') continue;
      const age = now - (job.completedAt || job.updatedAt || job.createdAt);
      if (age > this.ttlMs) {
        if (resolvedExportDir && job.exportResult?.outPath) {
          const resolvedOut = path.resolve(job.exportResult.outPath);
          if (resolvedOut.startsWith(resolvedExportDir + path.sep)) {
            try {
              if (fs.existsSync(resolvedOut)) fs.unlinkSync(resolvedOut);
            } catch {
              // Ignore unlink race
            }
          }
        }
        this.jobs.delete(id);
        removed += 1;
      }
    }
    if (removed > 0) this.saveToDisk();
    return removed;
  }
}
