// Node 22.12 compatibility shim for jsdom 31 / undici 8 expecting zlib.createZstdDecompress (added in Node 22.15+)
const zlib = require('node:zlib')
if (typeof zlib.createZstdDecompress !== 'function') {
  zlib.createZstdDecompress = () => {
    throw new Error('zstd decompression requires Node.js >= 22.15')
  }
}
