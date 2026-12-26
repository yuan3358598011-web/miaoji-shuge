import { describe, expect, it } from 'vitest';
import { MemoryBookDatabase, refreshBookCounts } from '../storage/db';
import {
  CloudServerSyncAdapter,
  exportSnapshotFromDb,
  importSnapshotIntoDb,
  LocalArchiveTransport,
  packRembookArchive,
  unpackRembookArchive,
} from '../sync/syncTransport';
import { PluginHost, stripSensitiveKeys } from '../plugins/pluginHost';

describe('Storage, Sync & Dual-Mode Plugin Seam', () => {
  it('round-trips books, highlights, and FSRS flashcards via .rembook.zip while stripping API keys by default', async () => {
    const srcDb = new MemoryBookDatabase('test-sync-src-' + Date.now());
    const dstDb = new MemoryBookDatabase('test-sync-dst-' + Date.now());

    await srcDb.books.put({
      id: 'b1',
      title: '传播学概论',
      tags: ['考研'],
      origin: 'local',
      primaryFormat: 'pdf',
      coverVariant: 'ivory',
      sourceBlobIds: [],
      chapterCount: 1,
      highlightCount: 1,
      lastOpenedAt: 1000,
      progressPct: 50,
      createdAt: 1000,
      updatedAt: 1000,
    });
    await srcDb.chapters.put({
      id: 'c1',
      bookId: 'b1',
      title: '第一章',
      order: 0,
      sourceFileName: 'ch1.pdf',
      sourceFormat: 'pdf',
      blocks: [{ id: 'blk1', type: 'paragraph', text: '拉斯韦尔提出5W模式。' }],
      structuredNoteMd: '- 5W模式',
      createdAt: 1000,
    });
    await srcDb.highlights.put({
      id: 'h1',
      bookId: 'b1',
      chapterId: 'c1',
      blockId: 'blk1',
      text: '5W模式',
      startOffset: 6,
      endOffset: 10,
      source: 'manual',
      createdAt: 1000,
    });
    await srcDb.flashcards.put({
      id: 'fc1',
      bookId: 'b1',
      chapterId: 'c1',
      highlightId: 'h1',
      kind: 'cloze',
      front: '拉斯韦尔提出【______】。',
      back: '5W模式',
      stability: 4.2,
      difficulty: 4.8,
      elapsedDays: 1,
      scheduledDays: 4,
      reps: 2,
      lapses: 0,
      state: 'review',
      dueAt: 5000,
      createdAt: 1000,
    });
    await srcDb.providers.put({
      id: 'deepseek',
      name: 'DeepSeek',
      protocol: 'openai',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-SUPER-SECRET-KEY',
      model: 'deepseek-chat',
      inputPricePerMillionCny: 2,
      cachedInputPricePerMillionCny: 0.5,
      outputPricePerMillionCny: 8,
      maxTokensPerTask: 50000,
      dailyTokenBudget: 200000,
      isActive: true,
    });

    await refreshBookCounts('b1', srcDb);
    const exported = await exportSnapshotFromDb({}, srcDb);
    expect(exported.providers[0].apiKey).toBe('');

    const zipBlob = await packRembookArchive(exported);
    const unpacked = await unpackRembookArchive(zipBlob);
    await importSnapshotIntoDb(unpacked, 'replace', dstDb);

    expect(await dstDb.books.count()).toBe(1);
    expect((await dstDb.flashcards.get('fc1'))?.stability).toBe(4.2);
    expect((await dstDb.providers.get('deepseek'))?.apiKey).toBe('');

    // Ensure LocalArchiveTransport and reserved CloudServerSyncAdapter honor SyncTransport
    const localSync = new LocalArchiveTransport();
    const pushed = await localSync.push(exported);
    expect(pushed.ok).toBe(true);
    expect((await localSync.pull())?.books.length).toBe(1);

    const cloud = new CloudServerSyncAdapter('', '');
    const health = await cloud.testConnection();
    expect(health.ok).toBe(false);

    await srcDb.delete();
    await dstDb.delete();
  });

  it('strips secret keys before crossing the dual-mode PluginHost boundary', async () => {
    const host = new PluginHost();
    host.register({
      id: 'p1',
      name: 'Test Plugin',
      version: '1.0.0',
      description: 'demo',
      runtime: 'sandbox-js',
      hooks: ['onExtractHighlights'],
      enabled: true,
    });

    const sanitized = stripSensitiveKeys({
      text: 'hello',
      apiKey: 'sk-123',
      nested: { token: 'abc', safe: 42 },
    });
    expect(sanitized).toEqual({ text: 'hello', nested: { safe: 42 } });

    const missing = await host.invoke('p1', { hook: 'onParseFile', input: {} });
    expect(missing.ok).toBe(false);
  });
});
