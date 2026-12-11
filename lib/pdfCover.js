const COVER_WIDTH = 1600;
const THUMB_WIDTH = 520;
const MAX_PREVIEW_PAGES = 24;

function canvasToJpeg(sourceCanvas, maxWidth, quality) {
  const scale = Math.min(1, maxWidth / sourceCanvas.width);
  const w = Math.max(1, Math.round(sourceCanvas.width * scale));
  const h = Math.max(1, Math.round(sourceCanvas.height * scale));
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  return new Promise((resolve, reject) => {
    out.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode PDF cover."))),
      "image/jpeg",
      quality
    );
  });
}

async function openPdfDocument(file) {
  const pdfjsLib = await import(/* webpackIgnore: true */ "/pdf.min.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  return { pdf, loadingTask };
}

async function closePdfDocument(pdf, loadingTask) {
  try {
    if (pdf && typeof pdf.cleanup === "function") await pdf.cleanup();
  } catch {
    // ignore cleanup error
  }
  try {
    if (loadingTask && typeof loadingTask.destroy === "function") await loadingTask.destroy();
  } catch {
    // ignore destroy error
  }
}

async function renderPageToCanvas(pdf, pageNumber, targetWidth) {
  const page = await pdf.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const renderScale = Math.min(3, Math.max(0.5, targetWidth / baseViewport.width));
  const viewport = page.getViewport({ scale: renderScale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

/**
 * Renders thumbnail previews for pages of a PDF File so the user can pick a cover frame.
 */
export async function renderPdfPageThumbnails(file) {
  const { pdf, loadingTask } = await openPdfDocument(file);
  try {
    const totalPages = pdf.numPages;
    const count = Math.min(totalPages, MAX_PREVIEW_PAGES);
    const pages = [];

    for (let i = 1; i <= count; i++) {
      const canvas = await renderPageToCanvas(pdf, i, THUMB_WIDTH);
      const thumbBlob = await canvasToJpeg(canvas, THUMB_WIDTH, 0.8);
      pages.push({
        pageNumber: i,
        thumbBlob,
        previewUrl: URL.createObjectURL(thumbBlob),
      });
    }

    return { totalPages, pages };
  } finally {
    await closePdfDocument(pdf, loadingTask);
  }
}

/**
 * Renders a specific page of a PDF File into full and thumbnail JPEG blobs for the cover.
 */
export async function renderPdfPageCover(file, pageNumber = 1) {
  const { pdf, loadingTask } = await openPdfDocument(file);
  try {
    const safePage = Math.max(1, Math.min(pageNumber, pdf.numPages));
    const canvas = await renderPageToCanvas(pdf, safePage, COVER_WIDTH);
    const [fullBlob, thumbBlob] = await Promise.all([
      canvasToJpeg(canvas, COVER_WIDTH, 0.86),
      canvasToJpeg(canvas, THUMB_WIDTH, 0.8),
    ]);
    return {
      fullBlob,
      thumbBlob,
      previewUrl: URL.createObjectURL(thumbBlob),
    };
  } finally {
    await closePdfDocument(pdf, loadingTask);
  }
}
