// The game folder's reader in node (17.12.2026, BACKLOG 111 / 131): the same interface as the page's over its folder handle
// (web/game-folder.js reader) - {size, read(path, offset, length) -> Promise<Uint8Array>, list(dir), stat(path), file, text},
// paths relative to the game folder. Read only.
//   const reader = require('./reader.cjs')(root = 'C:/Games/World_of_Tanks_NA')
'use strict';
const fs = require('fs'), path = require('path');
module.exports = function nodeReader(root) {
  root = root || process.env.BULLBA_GAME || 'C:/Games/World_of_Tanks_NA';
  const full = (p) => path.join(root, String(p || '').replace(/\\/g, '/'));
  const fds = new Map();
  function fd(p) { if (!fds.has(p)) fds.set(p, fs.openSync(full(p), 'r')); return fds.get(p); }
  return {
    root,
    size: async (p) => fs.statSync(full(p)).size,
    read: async (p, offset, length) => {
      if (offset == null) return new Uint8Array(fs.readFileSync(full(p)));
      if (length == null) length = fs.fstatSync(fd(p)).size - offset;
      const b = Buffer.alloc(length), n = fs.readSync(fd(p), b, 0, length, offset);
      return new Uint8Array(b.buffer, b.byteOffset, n);
    },
    text: async (p) => fs.readFileSync(full(p), 'utf8'),
    list: async (p) => fs.readdirSync(full(p)),
    stat: async (p) => { try { const s = fs.statSync(full(p)); return { size: s.size, mtime: Math.floor(s.mtimeMs / 1000), dir: s.isDirectory() }; } catch (e) { return null; } },
    file: async (p) => ({ size: fs.statSync(full(p)).size }),
    close: () => { fds.forEach((d) => fs.closeSync(d)); fds.clear(); }
  };
};
