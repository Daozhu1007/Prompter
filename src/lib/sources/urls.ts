/**
 * URL auto-detection (v0.5 rich input): http/https URLs typed directly in the
 * idea text become URL sources alongside explicit "Add link" chips. Both
 * produce the same SourceRef kind "url" — the chip input is the explicit path,
 * detection is the convenience path.
 */

/**
 * Extracts unique http/https URLs from free text. Trailing sentence
 * punctuation (`.`, `,`, `)`, …) is stripped so "see https://x.io/repo." does
 * not produce a dead link. Order of first appearance is preserved.
 */
export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'`]+/g) ?? [];
  const cleaned = matches
    .map((url) => url.replace(/[.,;:!?)\]}>'"]+$/, ""))
    .filter((url) => isHttpUrl(url));
  return [...new Set(cleaned)];
}

/** True for well-formed http/https absolute URLs only (ftp:, javascript: … → false). */
export function isHttpUrl(candidate: string): boolean {
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
