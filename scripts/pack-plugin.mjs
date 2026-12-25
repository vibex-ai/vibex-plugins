#!/usr/bin/env node
/**
 * Deterministic `.vbxpkg` archive packer for Vibex plugins (Node.js 22+,
 * zero external dependencies).
 *
 * Validates `vibex-plugin.json`, collects publishable files in sorted order
 * (rejecting symlinks and hidden/build directories), writes a standard Deflate
 * ZIP archive with fixed DOS timestamp 1980-01-01 00:00:00, verifies the
 * archive size ceiling, and emits `<slug>-<version>.vbxpkg` + `CHECKSUMS.sha256`.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

import {
  PLUGIN_MAX_ARCHIVE_BYTES,
  PLUGIN_MAX_THEME_ARCHIVE_BYTES,
  validateManifest,
} from "./plugin-check.mjs";

const IGNORED_NAMES = new Set([
  ".git",
  ".gitignore",
  ".DS_Store",
  "Thumbs.db",
  "node_modules",
  "target",
  "CHECKSUMS.sha256",
]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(rootDir, currentDir = rootDir, out = []) {
  const entries = fs
    .readdirSync(currentDir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name) || entry.name.endsWith(".vbxpkg")) {
      continue;
    }
    const full = path.join(currentDir, entry.name);
    const stat = fs.lstatSync(full);
    if (stat.isSymbolicLink()) {
      throw new Error(`Symlinks are forbidden inside plugin archives: ${path.relative(rootDir, full)}`);
    }
    if (stat.isDirectory()) {
      collectFiles(rootDir, full, out);
    } else if (stat.isFile()) {
      const rel = path.relative(rootDir, full).split(path.sep).join("/");
      out.push({ rel, bytes: fs.readFileSync(full) });
    }
  }
  return out;
}

/**
 * Builds a deterministic standard Deflate ZIP buffer from `{ rel, bytes }[]`.
 */
export function buildDeterministicZip(files) {
  const sorted = [...files].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Fixed DOS date/time: 1980-01-01 00:00:00
  const dosTime = 0x0000;
  const dosDate = 0x0021;

  for (const { rel, bytes } of sorted) {
    const nameBuf = Buffer.from(rel, "utf8");
    const raw = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const crc = crc32(raw);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // compression method: Deflate
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // disk with central dir
  eocd.writeUInt16LE(sorted.length, 8); // entries on this disk
  eocd.writeUInt16LE(sorted.length, 10); // total entries
  eocd.writeUInt32LE(centralBuf.length, 12); // size of central dir
  eocd.writeUInt32LE(offset, 16); // offset of central dir
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function packPluginDirectory({ pluginDir, outDir }) {
  const manifestPath = path.join(pluginDir, "vibex-plugin.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing vibex-plugin.json in ${pluginDir}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const errors = validateManifest(manifest);
  if (errors.length > 0) {
    throw new Error(
      `Invalid vibex-plugin.json: ${errors.map((e) => `[${e.code}] ${e.message}`).join("; ")}`,
    );
  }

  const files = collectFiles(pluginDir);
  const archiveBytes = buildDeterministicZip(files);
  const maxBytes =
    manifest.category === "theme" || (manifest.contributes?.themes?.length ?? 0) > 0
      ? PLUGIN_MAX_THEME_ARCHIVE_BYTES
      : PLUGIN_MAX_ARCHIVE_BYTES;
  if (archiveBytes.length > maxBytes) {
    throw new Error(
      `Archive size ${archiveBytes.length} bytes exceeds ceiling of ${maxBytes} bytes`,
    );
  }

  const archiveName = `${manifest.slug}-${manifest.version}.vbxpkg`;
  const sha256 = crypto.createHash("sha256").update(archiveBytes).digest("hex");

  fs.mkdirSync(outDir, { recursive: true });
  const archivePath = path.join(outDir, archiveName);
  const checksumPath = path.join(outDir, "CHECKSUMS.sha256");
  fs.writeFileSync(archivePath, archiveBytes);
  fs.writeFileSync(checksumPath, `${sha256}  ${archiveName}\n`, "utf8");

  return {
    manifest,
    archiveName,
    archivePath,
    checksumPath,
    sizeBytes: archiveBytes.length,
    sha256,
    fileCount: files.length,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const dirIdx = args.indexOf("--dir");
  const outIdx = args.indexOf("--out-dir");
  if (dirIdx < 0 || !args[dirIdx + 1]) {
    console.error("Usage: node scripts/pack-plugin.mjs --dir <plugin-dir> [--out-dir <dir>]");
    process.exit(2);
  }
  const pluginDir = path.resolve(args[dirIdx + 1]);
  const outDir = path.resolve(outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : "dist-release");
  const result = packPluginDirectory({ pluginDir, outDir });
  console.log(
    `Packed ${result.archiveName} (${result.fileCount} files, ${result.sizeBytes} bytes, sha256=${result.sha256}) -> ${outDir}`,
  );
}
