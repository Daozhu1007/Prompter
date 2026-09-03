import {
  IMAGE_JPEG_QUALITY,
  IMAGE_LONG_EDGE,
  MAX_TOTAL_IMAGE_PAYLOAD_BYTES,
} from "../constants";

/**
 * Client-side image preparation (v0.5 rich input, F2). Attach-time downscale
 * keeps the analyze payload small: long edge ≤ 1568px, JPEG ~0.85 — roughly a
 * few hundred KB per screenshot. Browser-only APIs (createImageBitmap,
 * canvas); the unit-test suite does not exercise these paths.
 */

export class ImageTooLargeError extends Error {
  constructor(message = "That image is too large after compression.") {
    super(message);
    this.name = "ImageTooLargeError";
  }
}

export async function downscaleImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, IMAGE_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context is unavailable.");
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", IMAGE_JPEG_QUALITY),
    );
    if (!blob) throw new Error("The image could not be encoded.");
    return blob;
  } finally {
    bitmap.close();
  }
}

/**
 * Base64 data URL round-trip is ~4/3 of the binary size; this is the
 * estimate the attach-time budget is enforced against.
 */
export function estimateDataUrlBytes(blob: Blob): number {
  return Math.ceil((blob.size * 4) / 3);
}

/** Rejects when adding `nextBlob` would push the combined payload over budget. */
export function assertImageBudget(currentBytes: number, nextBlob: Blob): void {
  if (currentBytes + estimateDataUrlBytes(nextBlob) > MAX_TOTAL_IMAGE_PAYLOAD_BYTES) {
    throw new ImageTooLargeError(
      "Image budget reached — remove an image or use a smaller screenshot.",
    );
  }
}

/** Isomorphic Blob → data URL (FileReader in the browser, base64 in Node). */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== "undefined") {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error("Reading the image failed."));
      reader.readAsDataURL(blob);
    });
  }
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < buffer.length; i += CHUNK) {
    binary += String.fromCharCode(...buffer.subarray(i, i + CHUNK));
  }
  return `data:application/octet-stream;base64,${btoa(binary)}`;
}
