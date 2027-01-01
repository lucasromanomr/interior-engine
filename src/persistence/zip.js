// Package a single uncompressed file for browser download.
export function zip(filename, bytes) {
  const table = new Uint32Array(256).map((_, index) => {
    for (let bit = 0; bit < 8; bit++) index = (index >>> 1) ^ (index & 1 ? 0xedb88320 : 0);
    return index;
  });
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
  crc = ~crc >>> 0;

  const name = new TextEncoder().encode(filename);
  function writeEntry(view) {
    view.setUint16(0, 20, true);
    view.setUint16(8, 33, true);
    view.setUint32(10, crc, true);
    view.setUint32(14, bytes.length, true);
    view.setUint32(18, bytes.length, true);
    view.setUint16(22, name.length, true);
  }

  const localHeader = new DataView(new ArrayBuffer(30));
  localHeader.setUint32(0, 0x04034b50, true);
  writeEntry(new DataView(localHeader.buffer, 4));

  const centralHeader = new DataView(new ArrayBuffer(46));
  centralHeader.setUint32(0, 0x02014b50, true);
  centralHeader.setUint16(4, 20, true);
  writeEntry(new DataView(centralHeader.buffer, 6));

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 1, true);
  end.setUint16(10, 1, true);
  end.setUint32(12, 46 + name.length, true);
  end.setUint32(16, 30 + name.length + bytes.length, true);
  return new Blob([localHeader.buffer, name, bytes, centralHeader.buffer, name, end.buffer]);
}
