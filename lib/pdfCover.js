const COVER_WIDTH = 1600;
const THUMB_WIDTH = 520;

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

/**
 * Renders page 1 of a PDF File into full and thumbnail JPEG blobs.
 */
export async function renderPdfFirstPage(file) {
  const pdfjsLib = await import(/* webpackIgnore: true */ "/pdf.min.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;

  try {
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderScale = Math.min(3, Math.max(1, COVER_WIDTH / baseViewport.width));
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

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
    await pdf.destroy();
  }
}
