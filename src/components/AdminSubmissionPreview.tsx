"use client";

import { useEffect, useRef, useState } from "react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import type { Presentation } from "pptx-wasm";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

type PreviewFileType = "pdf" | "pptx";

export function AdminSubmissionPreview({
  id,
  versionId,
  filename,
  versionNumber,
  fileType,
  onClose,
}: {
  id: string;
  versionId: string;
  filename: string;
  versionNumber: number;
  fileType: PreviewFileType;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const presentationRef = useRef<Presentation | null>(null);
  const pdfDocumentRef = useRef<PDFDocumentProxy | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideCount, setSlideCount] = useState(0);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [slideText, setSlideText] = useState<{
    versionId: string;
    slideIndex: number;
    text: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadPresentation() {
      setLoading(true);
      setError(null);
      setReady(false);
      setSlideIndex(0);
      setSlideCount(0);
      setSlideText(null);

      try {
        const response = await fetch(
          `/api/submissions/download?versionId=${encodeURIComponent(versionId)}&preview=1`,
          { cache: "no-store", signal: controller.signal }
        );
        if (!response.ok) {
          throw new Error(
            response.status === 409
              ? "Preview is available only after the security scan is complete."
              : "Unable to load this file preview."
          );
        }

        const bytes = await response.arrayBuffer();
        if (fileType === "pdf") {
          const pdfjs = await import("pdfjs-dist");
          pdfjs.GlobalWorkerOptions.workerSrc = new URL(
            "pdfjs-dist/build/pdf.worker.min.mjs",
            import.meta.url
          ).toString();
          const loaded = await pdfjs.getDocument({
            data: bytes,
            isEvalSupported: false,
          }).promise;

          if (!active) {
            await loaded.destroy();
            return;
          }

          pdfDocumentRef.current = loaded;
          setSlideCount(loaded.numPages);
        } else {
          const { Presentation } = await import("pptx-wasm");
          const loaded = await Presentation.open(bytes, {
            signal: controller.signal,
            useEmbeddedFonts: false,
          });

          if (loaded.slideCount === 0) {
            loaded.destroy();
            throw new Error("This presentation has no previewable slides.");
          }

          if (!active) {
            loaded.destroy();
            return;
          }

          presentationRef.current = loaded;
          setSlideCount(loaded.slideCount);
        }

        setReady(true);
      } catch (loadError) {
        if (!active || controller.signal.aborted) return;
        setError(
          loadError instanceof Error && loadError.message.includes("security scan")
            ? loadError.message
            : "Unable to load this file preview."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadPresentation();
    return () => {
      active = false;
      controller.abort();
      presentationRef.current?.destroy();
      presentationRef.current = null;
      void pdfDocumentRef.current?.destroy();
      pdfDocumentRef.current = null;
    };
  }, [fileType, versionId]);

  useEffect(() => {
    if (!ready || !slideCount) return;

    const canvas = canvasRef.current;
    const presentation = presentationRef.current;
    const pdfDocument = pdfDocumentRef.current;
    if (!canvas || (fileType === "pdf" ? !pdfDocument : !presentation)) return;

    let active = true;
    let renderRequest = 0;
    let activePdfRender: RenderTask | null = null;
    let unsubscribeAssets: (() => void) | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const draw = async () => {
      const requestId = ++renderRequest;
      setSlideText(null);

      if (fileType === "pdf" && pdfDocument) {
        if (activePdfRender) {
          const previousRender = activePdfRender;
          previousRender.cancel();
          try {
            await previousRender.promise;
          } catch {
            // A cancelled render is expected when changing pages or resizing.
          }
        }
        if (!active || requestId !== renderRequest) return;

        try {
          const page = await pdfDocument.getPage(slideIndex + 1);
          if (!active || requestId !== renderRequest) return;

          const viewportElement = canvas.parentElement;
          const baseViewport = page.getViewport({ scale: 1 });
          const maxWidth = viewportElement?.clientWidth || 960;
          const maxHeight = viewportElement?.clientHeight || 540;
          const scale = Math.min(
            maxWidth / baseViewport.width,
            maxHeight / baseViewport.height,
            1.5
          );
          const viewport = page.getViewport({ scale });
          const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas is unavailable.");

          canvas.width = Math.floor(viewport.width * pixelRatio);
          canvas.height = Math.floor(viewport.height * pixelRatio);
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;

          const renderTask = page.render({
            canvas,
            canvasContext: context,
            viewport,
            transform:
              pixelRatio === 1
                ? undefined
                : [pixelRatio, 0, 0, pixelRatio, 0, 0],
            background: "#ffffff",
          });
          activePdfRender = renderTask;
          await renderTask.promise;
          if (!active || requestId !== renderRequest) return;
          setError(null);
        } catch {
          if (active && requestId === renderRequest) {
            setError("Unable to render this page.");
          }
        }
        return;
      }

      if (!presentation) return;
      try {
        await presentation.render(slideIndex, canvas, { fit: "contain" });
        if (!active || requestId !== renderRequest) return;
        setSlideText({
          versionId,
          slideIndex,
          text: presentation.text(slideIndex),
        });
        setError(null);
      } catch {
        if (active && requestId === renderRequest) {
          setError("Unable to render this slide.");
        }
      }
    };

    if (presentation) {
      unsubscribeAssets = presentation.onAssetsReady(() => void draw());
    }
    void draw();
    resizeObserver = new ResizeObserver(() => void draw());
    resizeObserver.observe(canvas.parentElement ?? canvas);

    return () => {
      active = false;
      renderRequest += 1;
      activePdfRender?.cancel();
      resizeObserver?.disconnect();
      unsubscribeAssets?.();
    };
  }, [fileType, ready, slideCount, slideIndex, versionId]);

  return (
    <section
      id={id}
      aria-label={`Preview of ${filename}, version ${versionNumber}`}
      className="mt-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-[var(--ink-navy)]">
            {fileType === "pdf" ? "PDF Preview" : "PPTX Preview"} · v{versionNumber}
          </h3>
          <p className="mt-1 break-all text-xs text-[var(--muted-soft)]">{filename}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-page)]"
        >
          Close preview
        </button>
      </div>

      {loading && (
        <p role="status" className="mt-4 text-sm text-[var(--muted-soft)]">
          Loading file preview...
        </p>
      )}
      {error && (
        <AlertBanner variant="error" className="mt-4">
          {error}
        </AlertBanner>
      )}

      <div className="mt-4 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-white">
        <div className="flex aspect-video w-full items-center justify-center">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${fileType === "pdf" ? "Page" : "Slide"} ${slideIndex + 1} of ${slideCount || "file"}`}
            className={
              fileType === "pdf"
                ? "block max-h-full max-w-full"
                : "block h-full w-full"
            }
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className="text-sm font-medium text-[var(--ink-navy)]">
          {slideCount
            ? `${fileType === "pdf" ? "Page" : "Slide"} ${slideIndex + 1} of ${slideCount}`
            : " "}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSlideIndex((index) => Math.max(0, index - 1))}
            disabled={!ready || slideIndex === 0}
            className="rounded border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-page)] disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() =>
              setSlideIndex((index) => Math.min(slideCount - 1, index + 1))
            }
            disabled={!ready || slideIndex >= slideCount - 1}
            className="rounded border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-page)] disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>

      {slideText?.versionId === versionId &&
        slideText.slideIndex === slideIndex &&
        slideText.text && (
        <details className="mt-3 text-xs text-[var(--muted-soft)]">
          <summary className="cursor-pointer font-semibold">
            Show text on this slide
          </summary>
          <p className="mt-2 whitespace-pre-wrap">{slideText.text}</p>
        </details>
      )}
      <p className="mt-3 text-xs text-[var(--muted-soft)]">
        Preview is rendered in this browser; the presentation is not sent to an external
        viewer.
      </p>
    </section>
  );
}
