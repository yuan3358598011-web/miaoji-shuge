import Dexie, { type Table } from 'dexie';
import type {
  AiCacheEntry,
  AiProviderConfig,
  AiUsageLedger,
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
import { DEFAULT_SETTINGS } from '../domain/types';
import { arrayBufferToBase64, base64ToUint8Array } from '../platform/nativeBridge';

export interface StoredFileBlob {
  id: string;
  name: string;
  mimeType: string;
  data: ArrayBuffer;
  createdAt: number;
}

export class MemoryBookDatabase extends Dexie {
  books!: Table<Book, string>;
  chapters!: Table<Chapter, string>;
  highlights!: Table<Highlight, string>;
  flashcards!: Table<Flashcard, string>;
  studySlices!: Table<StudySessionSlice, string>;
  reviewLogs!: Table<ReviewLog, string>;
  skills!: Table<SkillPackage, string>;
  providers!: Table<AiProviderConfig, string>;
  aiUsage!: Table<AiUsageLedger, string>;
  aiCache!: Table<AiCacheEntry, string>;
  diagnostics!: Table<DiagnosticSnapshot, string>;
  settings!: Table<AppSettings, string>;
  fileBlobs!: Table<StoredFileBlob, string>;

  constructor(name = 'MiaojiShugeDB') {
    super(name);
    this.version(1).stores({
      books: 'id, origin, lastOpenedAt, updatedAt, *tags',
      chapters: 'id, bookId, [bookId+order], contentHash',
      highlights: 'id, bookId, chapterId, [bookId+chapterId], blockId, source',
      flashcards: 'id, bookId, chapterId, highlightId, dueAt, [dueAt+bookId], state',
      studySlices: 'id, dateKey, bookId, [dateKey+bookId], startedAt',
      reviewLogs: 'id, cardId, bookId, reviewedAt',
      skills: 'id, name, builtIn',
      providers: 'id, isActive, protocol',
      aiUsage: 'id',
      aiCache: 'hash, createdAt',
      diagnostics: 'id',
      settings: 'id',
      fileBlobs: 'id, createdAt',
    });
  }
}

export const db = new MemoryBookDatabase();

export async function getSettings(database: MemoryBookDatabase = db): Promise<AppSettings> {
  const existing = await database.settings.get('singleton');
  if (existing) return existing;
  await database.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function updateSettings(
  patch: Partial<AppSettings>,
  database: MemoryBookDatabase = db
): Promise<AppSettings> {
  const cur = await getSettings(database);
  const next: AppSettings = { ...cur, ...patch, id: 'singleton' };
  await database.settings.put(next);
  return next;
}

/**
 * Separated binary sandbox storage (OPFS on Web, native filesDir on Android/HarmonyOS,
 * falling back to IndexedDB `fileBlobs` table so tests and older WebViews stay reliable).
 */
export async function saveBinaryBlob(
  id: string,
  name: string,
  mimeType: string,
  data: ArrayBuffer,
  database: MemoryBookDatabase = db
): Promise<string> {
  if (typeof window !== 'undefined' && window.__NATIVE_BRIDGE__?.saveFile) {
    try {
      await window.__NATIVE_BRIDGE__.saveFile(id, arrayBufferToBase64(data));
      await database.fileBlobs.put({ id, name, mimeType, data: new ArrayBuffer(0), createdAt: Date.now() });
      return id;
    } catch {
      // Fallback to IndexedDB blob table
    }
  }
  await database.fileBlobs.put({ id, name, mimeType, data, createdAt: Date.now() });
  return id;
}

export async function readBinaryBlob(
  id: string,
  database: MemoryBookDatabase = db
): Promise<StoredFileBlob | null> {
  const meta = await database.fileBlobs.get(id);
  if (!meta) return null;
  if (meta.data.byteLength > 0) return meta;
  if (typeof window !== 'undefined' && window.__NATIVE_BRIDGE__?.readFile) {
    const b64 = await window.__NATIVE_BRIDGE__.readFile(id);
    if (b64) {
      const bytes = base64ToUint8Array(b64);
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      return { ...meta, data: copy };
    }
  }
  return meta;
}

export async function deleteBookCascade(bookId: string, database: MemoryBookDatabase = db): Promise<void> {
  await database.transaction(
    'rw',
    [database.books, database.chapters, database.highlights, database.flashcards, database.studySlices, database.reviewLogs, database.fileBlobs],
    async () => {
      const book = await database.books.get(bookId);
      if (book) {
        const blobIds = [...book.sourceBlobIds];
        if (book.customCoverBlobId) blobIds.push(book.customCoverBlobId);
        for (const bid of blobIds) {
          await database.fileBlobs.delete(bid);
          if (typeof window !== 'undefined' && window.__NATIVE_BRIDGE__?.deleteFile) {
            await window.__NATIVE_BRIDGE__.deleteFile(bid).catch(() => undefined);
          }
        }
      }
      await database.chapters.where('bookId').equals(bookId).delete();
      await database.highlights.where('bookId').equals(bookId).delete();
      await database.flashcards.where('bookId').equals(bookId).delete();
      await database.studySlices.where('bookId').equals(bookId).delete();
      await database.reviewLogs.where('bookId').equals(bookId).delete();
      await database.books.delete(bookId);
    }
  );
}

export async function refreshBookCounts(bookId: string, database: MemoryBookDatabase = db): Promise<void> {
  const [chapterCount, highlightCount] = await Promise.all([
    database.chapters.where('bookId').equals(bookId).count(),
    database.highlights.where('bookId').equals(bookId).count(),
  ]);
  const cards = await database.flashcards.where('bookId').equals(bookId).toArray();
  const learned = cards.filter((c) => c.reps > 0 && c.state !== 'relearning').length;
  const progressPct = cards.length > 0 ? Math.round((learned / cards.length) * 100) : 0;
  await database.books.update(bookId, {
    chapterCount,
    highlightCount,
    progressPct,
    updatedAt: Date.now(),
  });
}
