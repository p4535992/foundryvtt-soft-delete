import { documentBytes, documentKind } from "./documents.js";
import { PLACEHOLDERS } from "./placeholders.js";

export const ROOTS = Object.freeze(["modules", "worlds"]);

// Work with decoded, data-relative paths only. Decode server replies per segment,
// so an encoded separator can never turn a single entry into a different path.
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
    if (!/^[\p{L}\p{N}\p{M} _.,()+@'!\[\]-]+$/u.test(part)) return null;
    if (/^[. ]|[. ]$|^systems$/i.test(part) || part.normalize("NFC") !== part) return null;
  }
  return parts.join("/");
}

export function parent(path) {
  return path.slice(0, path.lastIndexOf("/"));
}

export function nameOf(path) {
  return path.slice(path.lastIndexOf("/") + 1);
}

// The two runtime lists have different meanings. An extension allowed for a
// new upload may still be ineligible for replacement. Never invent a MIME.
const aliases = new Map([["jpeg", "jpg"], ["m4v", "mp4"], ["yml", "yaml"]]);

export function fileInfo(path) {
  if (!safePath(path) || path.split("/").length < 3) return null;
  const ext = nameOf(path).match(/\.([a-z0-9_-]+)$/i)?.[1].toLowerCase();
  const types = CONST.UPLOADABLE_FILE_EXTENSIONS;
  if (!ext || !Object.hasOwn(types, ext)) return null;
  const type = types[ext];
  if (typeof type !== "string" || !type || !CONST.MEDIA_MIME_TYPES.includes(type)) return null;
  const format = aliases.get(ext) ?? ext;
  const kind = Object.hasOwn(PLACEHOLDERS, format) ? type.split("/")[0] : documentKind(format);
  return { format, type, kind };
}

export function placeholder(format) {
  if (!Object.hasOwn(PLACEHOLDERS, format)) return documentBytes(format);
  return Uint8Array.from(atob(PLACEHOLDERS[format]), (c) => c.charCodeAt(0));
}

export function needsName(path) {
  return /^(modules\/[^/]+\/module|worlds\/[^/]+\/world)\.json$/i.test(path)
    || /^(modules|worlds)\/[^/]+\/(packs|data)\//i.test(path);
}

// Reject obvious mislabelled files. These checks read a small prefix only.
// In particular, never inject or display a selected SVG in the settings window.
export function matchesHeader(format, bytes) {
  if (!Object.hasOwn(PLACEHOLDERS, format)) return true;
  const magic = String.fromCharCode(...bytes.slice(0, 256));
  switch (format) {
    case "jpg": return magic.startsWith("\xff\xd8\xff");
    case "png":
    case "apng": return magic.startsWith("\x89PNG\r\n\x1a\n");
    case "webp": return magic.startsWith("RIFF") && magic.startsWith("WEBP", 8);
    case "gif": return /^GIF8[79]a/.test(magic);
    case "bmp": return magic.startsWith("BM");
    case "tiff": return /^(II\x2a\x00|MM\x00\x2a)/.test(magic);
    case "avif": return magic.startsWith("ftyp", 4) && /avif|avis/.test(magic);
    case "svg": return /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(new TextDecoder().decode(bytes));
    case "wav": return magic.startsWith("RIFF") && magic.startsWith("WAVE", 8);
    case "flac": return magic.startsWith("fLaC");
    case "mid": return magic.startsWith("MThd");
    case "mp3": return magic.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224);
    case "aac": return magic.startsWith("ADIF") || (bytes[0] === 255 && (bytes[1] & 246) === 240);
    case "ogg":
    case "ogv":
    case "opus": return magic.startsWith("OggS") && /OpusHead|vorbis|theora|FLAC|Speex/.test(magic);
    case "webm": return magic.startsWith("\x1a\x45\xdf\xa3") && magic.includes("webm");
    case "m4a":
    case "mp4": return magic.startsWith("ftyp", 4) && /isom|iso[2-9]|mp4[12]|M4[AV]|avc1|dash/.test(magic);
    default: return false;
  }
}
