export interface ApngFrameSource {
  width: number;
  height: number;
  defaultFrame: ImageData;
  frameCount: number;
  frameAt: (index: number) => Promise<ImageData> | ImageData;
  delayMs: number;
  onProgress?: (done: number, total: number) => void;
}

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const textEncoder = new TextEncoder();

let crcTable: Uint32Array | null = null;

function getCrcTable() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    crcTable[index] = value >>> 0;
  }
  return crcTable;
}

function crc32Parts(first: Uint8Array, second: Uint8Array) {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (const bytes of [first, second]) {
    for (let index = 0; index < bytes.length; index += 1) {
      crc = (crc >>> 8) ^ table[(crc ^ bytes[index]) & 0xff];
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array) {
  const typeBytes = textEncoder.encode(type);
  const output = new Uint8Array(12 + data.length);
  const view = new DataView(output.buffer);
  view.setUint32(0, data.length);
  output.set(typeBytes, 4);
  output.set(data, 8);
  view.setUint32(8 + data.length, crc32Parts(typeBytes, data));
  return output;
}

function toArrayBuffer(data: Uint8Array) {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

const BYTES_PER_PIXEL = 3;

function paeth(left: number, up: number, upLeft: number) {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  if (toUp <= toUpLeft) return up;
  return upLeft;
}

function filterRow(
  source: Uint8Array,
  previous: Uint8Array | null,
  rowStart: number,
  width: number,
  output: Uint8Array,
  filterType: number,
) {
  const rowLength = width * BYTES_PER_PIXEL;
  output[0] = filterType;
  for (let x = 0; x < rowLength; x += 1) {
    const value = source[rowStart + x];
    const left = x >= BYTES_PER_PIXEL ? source[rowStart + x - BYTES_PER_PIXEL] : 0;
    const up = previous ? previous[x] : 0;
    const upLeft = previous && x >= BYTES_PER_PIXEL ? previous[x - BYTES_PER_PIXEL] : 0;
    let filtered = value;
    if (filterType === 1) filtered = value - left;
    else if (filterType === 2) filtered = value - up;
    else if (filterType === 4) filtered = value - paeth(left, up, upLeft);
    output[x + 1] = filtered & 0xff;
  }
}

function filterScore(row: Uint8Array) {
  let score = 0;
  for (let index = 1; index < row.length; index += 1) {
    const value = row[index];
    score += value < 128 ? value : 256 - value;
  }
  return score;
}

async function compressFrame(frame: ImageData) {
  const rowLength = frame.width * BYTES_PER_PIXEL;
  const stride = rowLength + 1;
  const raw = new Uint8Array(stride * frame.height);
  const rgbRow = new Uint8Array(rowLength);
  let previous: Uint8Array | null = null;
  const candidates = Array.from({ length: 4 }, () => new Uint8Array(stride));
  const filterTypes = [0, 1, 2, 4];

  for (let y = 0; y < frame.height; y += 1) {
    const pixelStart = y * frame.width * 4;
    for (let x = 0; x < frame.width; x += 1) {
      const source = pixelStart + x * 4;
      const target = x * BYTES_PER_PIXEL;
      rgbRow[target] = frame.data[source];
      rgbRow[target + 1] = frame.data[source + 1];
      rgbRow[target + 2] = frame.data[source + 2];
    }
    let bestIndex = 0;
    let bestScore = Infinity;
    for (let index = 0; index < filterTypes.length; index += 1) {
      filterRow(rgbRow, previous, 0, frame.width, candidates[index], filterTypes[index]);
      const score = filterScore(candidates[index]);
      if (score < bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }
    raw.set(candidates[bestIndex], y * stride);
    previous = rgbRow.slice();
  }

  const compressor = new CompressionStream("deflate");
  // 必须先开始读，否则 6MB 输入会触发 writable 背压，write 永远不结束。
  const compressed = new Response(compressor.readable).arrayBuffer();
  const writer = compressor.writable.getWriter();
  await writer.write(raw);
  await writer.close();
  return new Uint8Array(await compressed);
}

export async function encodeApng(source: ApngFrameSource): Promise<Blob> {
  if (typeof CompressionStream === "undefined") {
    throw new Error("E_RENDER_FAIL: APNG compression is not supported");
  }

  const view = new DataView(new ArrayBuffer(13));
  view.setUint32(0, source.width);
  view.setUint32(4, source.height);
  view.setUint8(8, 8);
  view.setUint8(9, 2);
  view.setUint8(10, 0);
  view.setUint8(11, 0);
  view.setUint8(12, 0);
  const ihdr = new Uint8Array(view.buffer);

  const actl = new Uint8Array(8);
  const actlView = new DataView(actl.buffer);
  actlView.setUint32(0, source.frameCount);
  actlView.setUint32(4, 1);

  const defaultCompressed = await compressFrame(source.defaultFrame);
  const parts: Uint8Array[] = [
    PNG_SIGNATURE,
    chunk("IHDR", ihdr),
    chunk("acTL", actl),
    // IDAT 是默认静图；把首个 fcTL 放在它后面，不支持 APNG 的查看器仍会显示完整最终卡面。
    chunk("IDAT", defaultCompressed),
  ];

  const delay = Math.max(1, Math.min(65535, Math.round(source.delayMs)));
  let sequence = 0;

  for (let index = 0; index < source.frameCount; index += 1) {
    const frame = await source.frameAt(index);
    const compressed = await compressFrame(frame);

    const fctl = new Uint8Array(26);
    const fctlView = new DataView(fctl.buffer);
    fctlView.setUint32(0, sequence);
    fctlView.setUint32(4, source.width);
    fctlView.setUint32(8, source.height);
    fctlView.setUint32(12, 0);
    fctlView.setUint32(16, 0);
    fctlView.setUint16(20, delay);
    fctlView.setUint16(22, 1000);
    fctl[24] = 0;
    fctl[25] = 0;
    sequence += 1;

    const fdat = new Uint8Array(4 + compressed.length);
    new DataView(fdat.buffer).setUint32(0, sequence);
    fdat.set(compressed, 4);
    sequence += 1;

    parts.push(chunk("fcTL", fctl), chunk("fdAT", fdat));
    source.onProgress?.(index + 1, source.frameCount);
  }

  parts.push(chunk("IEND", new Uint8Array(0)));
  return new Blob(parts.map(toArrayBuffer), { type: "image/png" });
}