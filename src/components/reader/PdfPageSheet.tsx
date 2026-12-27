import React, { useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { readBinaryBlob } from '../../core/storage/db';
import { BottomSheet } from '../ui/BottomSheet';

interface PdfPageSheetProps {
  open: boolean;
  onClose: () => void;
  blobId?: string;
  initialPage?: number;
}

/**
 * Renders original PDF page canvas via pdfjs-dist so complex diagrams/charts
 * remain faithfully viewable alongside structured text & cloze cards.
 */
export const PdfPageSheet: React.FC<PdfPageSheetProps> = ({
  open,
  onClose,
  blobId,
  initialPage = 1,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pageNo, setPageNo] = useState(initialPage);
  const [numPages, setNumPages] = useState(1);
  const [error, setError] = useState('');

  useEffect(() => {
    setPageNo(initialPage);
  }, [initialPage, open]);

  useEffect(() => {
    if (!open || !blobId) return;
    let cancelled = false;
    setError('');
    (async () => {
      try {
        const stored = await readBinaryBlob(blobId);
        if (!stored || cancelled) {
          setError('未找到本地保存的 PDF 原文件');
          return;
        }
        const pdfjs = await import('pdfjs-dist');
        try {
          pdfjs.GlobalWorkerOptions.workerSrc = new URL(
            'pdfjs-dist/build/pdf.worker.min.mjs',
            import.meta.url
          ).toString();
        } catch {
          // ignore
        }
        const doc = await pdfjs.getDocument({ data: new Uint8Array(stored.data.slice(0)) }).promise;
        if (cancelled) return;
        setNumPages(doc.numPages);
        const target = Math.min(Math.max(1, pageNo), doc.numPages);
        const page = await doc.getPage(target);
        const viewport = page.getViewport({ scale: 1.4 });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'PDF 原页渲染失败');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, blobId, pageNo]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="原版 PDF 对照"
      detent="full"
      headerRight={
        <div className="flex items-center gap-1 tabular-nums" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
          <button
            type="button"
            disabled={pageNo <= 1}
            onClick={() => setPageNo((p) => Math.max(1, p - 1))}
            className="w-8 h-8 rounded-full flex items-center justify-center border-0 cursor-pointer disabled:opacity-40"
            style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
          >
            <CaretLeft size={16} />
          </button>
          <span className="px-1">{pageNo} / {numPages}</span>
          <button
            type="button"
            disabled={pageNo >= numPages}
            onClick={() => setPageNo((p) => Math.min(numPages, p + 1))}
            className="w-8 h-8 rounded-full flex items-center justify-center border-0 cursor-pointer disabled:opacity-40"
            style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
          >
            <CaretRight size={16} />
          </button>
        </div>
      }
    >
      {error ? (
        <div className="py-12 text-center" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
          {error}
        </div>
      ) : (
        <div className="flex justify-center">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="PDF 原页预览"
            className="max-w-full h-auto rounded-lg"
            style={{ border: '0.5px solid var(--hairline)' }}
          />
        </div>
      )}
    </BottomSheet>
  );
};
