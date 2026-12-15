'use strict';
// A small ZIP writer (PKWARE APPNOTE 6.3.x): deflated or stored entries, UTF-8 names, Unix
// file modes and one fixed timestamp, so the same files always give the same bytes.
const zlib = require('zlib');

// Already-compressed formats are stored: deflating them again only costs time.
const STORE = /\.(gz|zip|xlsx|png|jpe?g|parquet)$/i;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
// zlib.crc32 exists from Node 22.2; the table is the fallback for older runtimes.
const crc32 = zlib.crc32 || (buf => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
});

// One compressed file, ready to go into any number of archives.
function entry(name, data, mode = 0o644) {
  const raw = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  const deflated = STORE.test(name) ? null : zlib.deflateRawSync(raw, { level: 9 });
  const stored = !deflated || deflated.length >= raw.length;
  return { name, mode, crc: crc32(raw), size: raw.length, method: stored ? 0 : 8, body: stored ? raw : deflated };
}

function dosDateTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

// entries: the results of entry(), in the order they should appear.
function archive(entries, when = new Date(2026, 11, 15)) {
  const { time, date } = dosDateTime(when);
  const parts = [], central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);            // version needed: 2.0
    local.writeUInt16LE(0x0800, 6);        // names are UTF-8
    local.writeUInt16LE(e.method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(e.crc, 14);
    local.writeUInt32LE(e.body.length, 18);
    local.writeUInt32LE(e.size, 22);
    local.writeUInt16LE(name.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(0x0314, 4);         // made by Unix, spec 2.0: the mode below is honoured
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(e.method, 10);
    head.writeUInt16LE(time, 12);
    head.writeUInt16LE(date, 14);
    head.writeUInt32LE(e.crc, 16);
    head.writeUInt32LE(e.body.length, 20);
    head.writeUInt32LE(e.size, 24);
    head.writeUInt16LE(name.length, 28);
    head.writeUInt32LE(((0o100000 | e.mode) << 16) >>> 0, 38); // regular file + permissions
    head.writeUInt32LE(offset, 42);
    parts.push(local, name, e.body);
    central.push(head, name);
    offset += local.length + name.length + e.body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

// Reads an archive back ({name: Buffer}); used by the tests.
function extract(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(at + 10), crc = zip.readUInt32LE(at + 16), size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28), extra = zip.readUInt16LE(at + 30), comment = zip.readUInt16LE(at + 32);
    const mode = zip.readUInt32LE(at + 38) >>> 16, offset = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const start = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28);
    const body = zip.subarray(start, start + size);
    const data = method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body);
    if (crc32(data) !== crc) throw new Error('CRC mismatch in ' + name);
    files[name] = Object.assign(data, { mode: mode & 0o777 });
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

module.exports = { entry, archive, extract, crc32 };
