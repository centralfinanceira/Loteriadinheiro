import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const INCLUDE_ROOT_FILES = [
  '.env.example',
  '.gitignore',
  'eslint.config.mjs',
  'firebase-applet-config.json',
  'firebase-blueprint.json',
  'firestore.rules',
  'index.html',
  'metadata.json',
  'netlify.toml',
  'package.json',
  'server.ts',
  'tsconfig.json',
  'vite.config.ts',
];

const INCLUDE_DIRS = ['netlify', 'server', 'src', 'tests'];

function collectFilesFromDir(rootDir: string, relDir: string, out: string[]): void {
  const fullDir = path.join(rootDir, relDir);
  if (!fs.existsSync(fullDir)) return;

  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const relPath = path.posix.join(relDir, entry.name);
    if (entry.isDirectory()) {
      collectFilesFromDir(rootDir, relPath, out);
    } else if (entry.isFile()) {
      out.push(relPath);
    }
  }
}

function buildZipBuffer(files: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const crc = zlib.crc32(file.data) >>> 0;
    const compressed = zlib.deflateRawSync(file.data);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(file.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    localParts.push(localHeader, compressed);
    centralParts.push(centralHeader);
    offset += localHeader.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function createProjectZipBuffer(rootDir = process.cwd()): Buffer {
  const relPaths: string[] = [];

  for (const file of INCLUDE_ROOT_FILES) {
    if (fs.existsSync(path.join(rootDir, file))) {
      relPaths.push(file);
    }
  }
  for (const dir of INCLUDE_DIRS) {
    collectFilesFromDir(rootDir, dir, relPaths);
  }

  const entries = relPaths
    .sort((a, b) => a.localeCompare(b))
    .map((relPath) => ({
      name: `lotometrica-app/${relPath}`,
      data: fs.readFileSync(path.join(rootDir, relPath)),
    }));

  return buildZipBuffer(entries);
}
