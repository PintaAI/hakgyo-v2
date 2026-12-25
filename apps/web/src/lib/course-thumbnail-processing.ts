import type { CourseThumbnailContentType } from "~/lib/course-thumbnail";
import { decodeImage } from "~/lib/organization-logo-processing";

/** Wide enough for a cover on a high-density screen and for link previews. */
export const MAX_COURSE_THUMBNAIL_WIDTH = 1200;

function encode(
  canvas: HTMLCanvasElement,
  contentType: CourseThumbnailContentType,
) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, contentType, 0.8);
  });
}

/**
 * A smaller copy of a picked cover. The app downloads every class cover on
 * its first open, often on a slow connection, so a photo straight from a
 * camera must not be stored as it is. Returns the file itself when it is
 * already small, cannot be read here, or is a GIF (which may be animated).
 */
export async function shrinkCourseThumbnail(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  const decoded = await decodeImage(file).catch(() => null);
  if (!decoded) return file;

  try {
    const scale = Math.min(1, MAX_COURSE_THUMBNAIL_WIDTH / decoded.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(decoded.width * scale));
    canvas.height = Math.max(1, Math.round(decoded.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    // JPEG has no transparency; without this it would turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);

    let blob = await encode(canvas, "image/webp");
    // Browsers that cannot write WebP (Safari) return a PNG instead.
    if (blob?.type !== "image/webp") blob = await encode(canvas, "image/jpeg");
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name, {
      type: blob.type,
      lastModified: file.lastModified,
    });
  } finally {
    decoded.close();
  }
}
