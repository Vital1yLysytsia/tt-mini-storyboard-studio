import { crc32 } from "node:zlib";

type File = { name: string; data: Buffer };

const VERSION = 20;
/** Назви файлів у UTF-8, інакше кирилиця розпакується кракозябрами. */
const UTF8_NAMES = 0x0800;
/** 1 січня 1980: найраніша дата, яку знає формат. */
const DATE = 0x0021;

/** Архів без стиснення: JPEG уже стиснутий, тож пакувати його ще раз немає сенсу. */
export function zip(files: File[]): Buffer {
  const body: Buffer[] = [];
  const list: Buffer[] = [];
  let offset = 0;

  for (const { name, data } of files) {
    const fileName = Buffer.from(name);
    // Однакова частина в записі перед файлом і в переліку наприкінці архіву.
    const info = Buffer.alloc(26);
    info.writeUInt16LE(VERSION, 0);
    info.writeUInt16LE(UTF8_NAMES, 2);
    info.writeUInt16LE(DATE, 8);
    info.writeUInt32LE(crc32(data), 10);
    info.writeUInt32LE(data.length, 14);
    info.writeUInt32LE(data.length, 18);
    info.writeUInt16LE(fileName.length, 22);

    const start = Buffer.alloc(4);
    start.writeUInt32LE(0x04034b50);
    body.push(start, info, fileName, data);

    const entry = Buffer.alloc(6);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(VERSION, 4);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    list.push(entry, info, place, fileName);

    offset += start.length + info.length + fileName.length + data.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(Buffer.concat(list).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, ...list, end]);
}
