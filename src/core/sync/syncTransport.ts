import JSZip from 'jszip';
import type {
  AiProviderConfig,
  AppSettings,
  Book,
  Chapter,
  DiagnosticSnapshot,
  Flashcard,
  Highlight,
  ReviewLog,
  SkillPackage,
  StudySessionSlice,
} from '../domain/types';
import { db, type MemoryBookDatabase } from '../storage/db';
import { bridgeFetch } from '../platform/nativeBridge';

export interface BackupSnapshot {
  schemaVersion: 1;
  exportedAt: number;
  books: Book[];
  chapters: Chapter[];
  highlights: Highlight[];
  flashcards: Flashcard[];
  studySlices: StudySessionSlice[];
  reviewLogs: ReviewLog[];
  skills: SkillPackage[];
  providers: AiProviderConfig[];
  diagnostics: DiagnosticSnapshot[];
  settings?: AppSettings;
}

export interface SyncResult {
  ok: boolean;
  message: string;
  itemsCount?: number;
  cursor?: string;
}

export interface SyncTransport {
  readonly id: 'local-archive' | 'webdav' | 'cloud-server';
  readonly label: string;
  testConnection(): Promise<SyncResult>;
  push(snapshot: BackupSnapshot): Promise<SyncResult>;
  pull(): Promise<BackupSnapshot | null>;
}

/**
 * Strips all API keys & cloud credentials by default to prevent secret leaks in backups.
 */
export async function exportSnapshotFromDb(
  options: { includeSecrets?: boolean } = {},
  database: MemoryBookDatabase = db
): Promise<BackupSnapshot> {
  const [books, chapters, highlights, flashcards, studySlices, reviewLogs, skills, providers, diagnostics, settings] =
    await Promise.all([
      database.books.toArray(),
      database.chapters.toArray(),
      database.highlights.toArray(),
      database.flashcards.toArray(),
      database.studySlices.toArray(),
      database.reviewLogs.toArray(),
      database.skills.toArray(),
      database.providers.toArray(),
      database.diagnostics.toArray(),
      database.settings.get('singleton'),
    ]);

  const safeProviders = options.includeSecrets
    ? providers
    : providers.map((p) => ({ ...p, apiKey: '' }));

  const safeSettings = settings && !options.includeSecrets
    ? {
        ...settings,
        mubuToken: undefined,
        obsidianRestKey: undefined,
        webdavPassword: undefined,
        cloudServerToken: undefined,
      }
    : settings;

  return {
    schemaVersion: 1,
    exportedAt: Date.now(),
    books,
    chapters,
    highlights,
    flashcards,
    studySlices,
    reviewLogs,
    skills,
    providers: safeProviders,
    diagnostics,
    settings: safeSettings,
  };
}

export async function importSnapshotIntoDb(
  snapshot: BackupSnapshot,
  mode: 'merge' | 'replace' = 'merge',
  database: MemoryBookDatabase = db
): Promise<{ importedBooks: number; importedCards: number }> {
  await database.transaction(
    'rw',
    [
      database.books,
      database.chapters,
      database.highlights,
      database.flashcards,
      database.studySlices,
      database.reviewLogs,
      database.skills,
      database.providers,
      database.diagnostics,
      database.settings,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          database.books.clear(),
          database.chapters.clear(),
          database.highlights.clear(),
          database.flashcards.clear(),
          database.studySlices.clear(),
          database.reviewLogs.clear(),
        ]);
      }
      if (snapshot.books.length) await database.books.bulkPut(snapshot.books);
      if (snapshot.chapters.length) await database.chapters.bulkPut(snapshot.chapters);
      if (snapshot.highlights.length) await database.highlights.bulkPut(snapshot.highlights);
      if (snapshot.flashcards.length) await database.flashcards.bulkPut(snapshot.flashcards);
      if (snapshot.studySlices.length) await database.studySlices.bulkPut(snapshot.studySlices);
      if (snapshot.reviewLogs.length) await database.reviewLogs.bulkPut(snapshot.reviewLogs);
      if (snapshot.skills.length) await database.skills.bulkPut(snapshot.skills);
      if (snapshot.diagnostics.length) await database.diagnostics.bulkPut(snapshot.diagnostics);

      // Preserve existing local API keys when imported provider has empty key
      for (const incoming of snapshot.providers) {
        const existing = await database.providers.get(incoming.id);
        await database.providers.put({
          ...incoming,
          apiKey: incoming.apiKey || existing?.apiKey || '',
        });
      }

      if (snapshot.settings) {
        const cur = await database.settings.get('singleton');
        await database.settings.put({
          ...cur,
          ...snapshot.settings,
          id: 'singleton',
          webdavPassword: snapshot.settings.webdavPassword || cur?.webdavPassword,
          mubuToken: snapshot.settings.mubuToken || cur?.mubuToken,
          obsidianRestKey: snapshot.settings.obsidianRestKey || cur?.obsidianRestKey,
          cloudServerToken: snapshot.settings.cloudServerToken || cur?.cloudServerToken,
        });
      }
    }
  );
  return {
    importedBooks: snapshot.books.length,
    importedCards: snapshot.flashcards.length,
  };
}

export async function packRembookArchive(snapshot: BackupSnapshot): Promise<Blob> {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ app: 'miaoji-shuge', schemaVersion: snapshot.schemaVersion, exportedAt: snapshot.exportedAt }, null, 2));
  zip.file('snapshot.json', JSON.stringify(snapshot));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function unpackRembookArchive(data: ArrayBuffer | Uint8Array | Blob): Promise<BackupSnapshot> {
  const zip = await JSZip.loadAsync(data);
  const file = zip.file('snapshot.json');
  if (!file) throw new Error('无效的备份包：缺少 snapshot.json');
  const raw = await file.async('string');
  const parsed = JSON.parse(raw) as BackupSnapshot;
  if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.books)) {
    throw new Error('备份包版本不兼容或数据已损坏');
  }
  return parsed;
}

export class LocalArchiveTransport implements SyncTransport {
  readonly id = 'local-archive' as const;
  readonly label = '本地备份包 (.rembook.zip)';
  private lastBlob: Blob | null = null;

  async testConnection(): Promise<SyncResult> {
    return { ok: true, message: '本地归档通道已就绪' };
  }

  async push(snapshot: BackupSnapshot): Promise<SyncResult> {
    this.lastBlob = await packRembookArchive(snapshot);
    return { ok: true, message: '已生成 .rembook.zip 备份包', itemsCount: snapshot.books.length };
  }

  async pull(): Promise<BackupSnapshot | null> {
    if (!this.lastBlob) return null;
    return unpackRembookArchive(this.lastBlob);
  }
}

export class WebDavTransport implements SyncTransport {
  readonly id = 'webdav' as const;
  readonly label = 'WebDAV 无服务器同步';
  private url: string;
  private username: string;
  private password: string;
  private fileName = 'miaoji-shuge-sync.json';

  constructor(url: string, username: string, password: string) {
    this.url = url.replace(/\/+$/, '');
    this.username = username;
    this.password = password;
  }

  private authHeader(): string {
    const token = btoa(unescape(encodeURIComponent(`${this.username}:${this.password}`)));
    return `Basic ${token}`;
  }

  async testConnection(): Promise<SyncResult> {
    if (!this.url) return { ok: false, message: '请先填写 WebDAV 目录地址' };
    try {
      const res = await bridgeFetch({
        url: `${this.url}/`,
        method: 'PROPFIND',
        headers: { Authorization: this.authHeader(), Depth: '0' },
        timeoutMs: 10000,
      });
      return res.ok || res.status === 207
        ? { ok: true, message: 'WebDAV 连接成功' }
        : { ok: false, message: `连接失败（HTTP ${res.status}），请检查账号或应用密码` };
    } catch (err) {
      return { ok: false, message: `请求失败：${err instanceof Error ? err.message : '网络或跨域受限'}` };
    }
  }

  async push(snapshot: BackupSnapshot): Promise<SyncResult> {
    const res = await bridgeFetch({
      url: `${this.url}/${this.fileName}`,
      method: 'PUT',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(snapshot),
      timeoutMs: 25000,
    });
    if (!res.ok) throw new Error(`WebDAV 上传失败（HTTP ${res.status}）`);
    return { ok: true, message: '已同步至 WebDAV', itemsCount: snapshot.books.length };
  }

  async pull(): Promise<BackupSnapshot | null> {
    const res = await bridgeFetch({
      url: `${this.url}/${this.fileName}`,
      method: 'GET',
      headers: { Authorization: this.authHeader() },
      timeoutMs: 25000,
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`WebDAV 下载失败（HTTP ${res.status}）`);
    return JSON.parse(res.body) as BackupSnapshot;
  }
}

/**
 * Reserved official server sync adapter contract (no server deployed yet).
 * Future backend implements:
 *  - GET  /v1/sync/health
 *  - POST /v1/sync/push  { cursor, snapshot }
 *  - GET  /v1/sync/pull?cursor=...
 */
export class CloudServerSyncAdapter implements SyncTransport {
  readonly id = 'cloud-server' as const;
  readonly label = '官方云同步（预留接口）';
  private baseUrl: string;
  private token: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = token;
  }

  async testConnection(): Promise<SyncResult> {
    if (!this.baseUrl) {
      return { ok: false, message: '云同步服务端尚未配置，接口契约已就绪' };
    }
    const res = await bridgeFetch({
      url: `${this.baseUrl}/v1/sync/health`,
      method: 'GET',
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
      timeoutMs: 8000,
    });
    return res.ok
      ? { ok: true, message: '云端同步服务正常' }
      : { ok: false, message: `云端响应异常（HTTP ${res.status}）` };
  }

  async push(snapshot: BackupSnapshot): Promise<SyncResult> {
    if (!this.baseUrl) throw new Error('尚未配置自建服务器地址');
    const res = await bridgeFetch({
      url: `${this.baseUrl}/v1/sync/push`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: JSON.stringify({ snapshot, sentAt: Date.now() }),
    });
    if (!res.ok) throw new Error(`云端推送失败（HTTP ${res.status}）`);
    const parsed = JSON.parse(res.body || '{}') as { cursor?: string };
    return { ok: true, message: '已推送至云端', cursor: parsed.cursor, itemsCount: snapshot.books.length };
  }

  async pull(): Promise<BackupSnapshot | null> {
    if (!this.baseUrl) return null;
    const res = await bridgeFetch({
      url: `${this.baseUrl}/v1/sync/pull`,
      method: 'GET',
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (res.status === 404 || res.status === 204) return null;
    if (!res.ok) throw new Error(`云端拉取失败（HTTP ${res.status}）`);
    const parsed = JSON.parse(res.body) as { snapshot?: BackupSnapshot };
    return parsed.snapshot ?? null;
  }
}
