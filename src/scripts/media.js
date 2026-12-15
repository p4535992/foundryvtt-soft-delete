/**
 * Validate local filenames, upload types and one-byte markers.
 * @module
 */

export const SMALL_FILE_LIMIT = 50;
export const ROOTS = Object.freeze(["modules", "worlds"]);

// Work with decoded, data-relative paths only. Decode server replies per segment,
// so an encoded separator can never turn a single entry into a different path.
/** Return a decoded local path or null when any segment falls outside the allowed scope. */
export function safePath(path, encoded = false) {
  if (typeof path !== "string") return null;
  let parts = path.split("/");
  if (!ROOTS.includes(parts[0])) return null;
  if (encoded) {
    try {
      parts = parts.map(decodeURIComponent);
    } catch {
      return null;
    }
  }
  for (const part of parts) {
    if (!/^[\p{L}\p{N}\p{M} _.,()+@'![\]-]+$/u.test(part)) return null;
    if (/^[. ]|[. ]$|^systems$/i.test(part) || part.normalize("NFC") !== part) return null;
  }
  return parts.join("/");
}

/** Get the directory containing a validated file or folder. */
export function parent(path) {
  return path.slice(0, path.lastIndexOf("/"));
}

/** Return a path’s final component with its original case and extension. */
export function nameOf(path) {
  return path.slice(path.lastIndexOf("/") + 1);
}

// The two runtime lists have different meanings. An extension allowed for a
// new upload may still be ineligible for replacement. Never invent a MIME.
const aliases = new Map([
  ["jpeg", "jpg"],
  ["m4v", "mp4"],
  ["yml", "yaml"],
]);

/** Resolve the format and MIME type when Foundry permits the upload and replacement. */
export function fileInfo(path) {
  if (!safePath(path) || path.split("/").length < 3) return null;
  const ext = nameOf(path)
    .match(/\.([a-z0-9_-]+)$/i)?.[1]
    .toLowerCase();
  const types = CONST.UPLOADABLE_FILE_EXTENSIONS;
  if (!ext || !Object.hasOwn(types, ext)) return null;
  const type = types[ext];
  if (typeof type !== "string" || !type || !CONST.MEDIA_MIME_TYPES.includes(type)) return null;
  const format = aliases.get(ext) ?? ext;
  return { format, type, kind: type === "application/pdf" ? "pdf" : type.split("/")[0] };
}

// Never upload a zero-length body. All formats use the same one-byte marker.
/** Create a fresh marker consisting of exactly one zero byte. */
export function placeholder() {
  return Uint8Array.of(0);
}

/** Identify manifests, data and packs that require the GM to type the filename. */
export function needsName(path) {
  return (
    /^(modules\/[^/]+\/module|worlds\/[^/]+\/world)\.json$/i.test(path) ||
    /^(modules|worlds)\/[^/]+\/(packs|data)\//i.test(path)
  );
}

// Reject obvious mislabelled files. These checks read a small prefix only.
// In particular, never inject or display a selected SVG in the settings window.
/** Check known media signatures before an overwrite without rendering file contents. */
export function matchesHeader(format, bytes) {
  const magic = String.fromCharCode(...bytes.slice(0, 256));
  switch (format) {
    case "jpg":
      return magic.startsWith("\xff\xd8\xff");
    case "png":
    case "apng":
      return magic.startsWith("\x89PNG\r\n\x1a\n");
    case "webp":
      return magic.startsWith("RIFF") && magic.startsWith("WEBP", 8);
    case "gif":
      return /^GIF8[79]a/.test(magic);
    case "bmp":
      return magic.startsWith("BM");
    case "tiff":
      return magic.startsWith("II*\x00") || magic.startsWith("MM\x00*");
    case "avif":
      return magic.startsWith("ftyp", 4) && /avif|avis/.test(magic);
    case "svg":
      return /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(new TextDecoder().decode(bytes));
    case "wav":
      return magic.startsWith("RIFF") && magic.startsWith("WAVE", 8);
    case "flac":
      return magic.startsWith("fLaC");
    case "mid":
      return magic.startsWith("MThd");
    case "mp3":
      return magic.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224);
    case "aac":
      return magic.startsWith("ADIF") || (bytes[0] === 255 && (bytes[1] & 246) === 240);
    case "ogg":
    case "ogv":
    case "opus":
      return magic.startsWith("OggS") && /OpusHead|vorbis|theora|FLAC|Speex/.test(magic);
    case "webm":
      return magic.startsWith("\x1a\x45\xdf\xa3") && magic.includes("webm");
    case "m4a":
    case "mp4":
      return magic.startsWith("ftyp", 4) && /isom|iso[2-9]|mp4[12]|M4[AV]|avc1|dash/.test(magic);
    default:
      return true;
  }
}
