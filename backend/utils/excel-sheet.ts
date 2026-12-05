/**
 * Office Open XML workbook (.xlsx). Excel and LibreOffice open it without a
 * spreadsheet dependency, and the same formula guard used by the CSV writer applies.
 */
import { deflateRawSync, inflateRawSync, type ZlibOptions } from 'node:zlib';

const FORMULA = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/;

function xml(value: string): string {
  let cleaned = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31)) continue;
    cleaned += char;
  }
  return cleaned.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = value instanceof Date ? value.toISOString() : String(value);
  return FORMULA.test(raw) ? `'${raw}` : raw;
}

function columnName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function inlineCell(reference: string, value: unknown): string {
  const text = cellText(value);
  const preserve = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : '';
  return `<c r="${reference}" t="inlineStr"><is><t${preserve}>${xml(text)}</t></is></c>`;
}

function worksheetXml(headers: string[], rows: unknown[][]): string {
  const lines = [headers, ...rows].map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => inlineCell(`${columnName(columnIndex)}${rowIndex + 1}`, value)).join('');
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${lines.join('')}</sheetData></worksheet>`;
}

function workbookXml(sheetName: string): string {
  const name = xml(sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
}

const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;

const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(files: { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const compressed = deflateRawSync(file.data);
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, compressed);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(8, 10);
    record.writeUInt16LE(dosTime, 12);
    record.writeUInt16LE(dosDate, 14);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(compressed.length, 20);
    record.writeUInt32LE(file.data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE(offset, 42);
    central.push(record, name);
    offset += local.length + name.length + compressed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

/** Reads the XML parts back out of a workbook this module wrote. */
export function readXlsxEntries(workbook: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= workbook.length) {
    const signature = workbook.readUInt32LE(offset);
    if (signature !== 0x04034b50) break;
    const method = workbook.readUInt16LE(offset + 8);
    const compressedSize = workbook.readUInt32LE(offset + 18);
    const nameLength = workbook.readUInt16LE(offset + 26);
    const extraLength = workbook.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = workbook.subarray(nameStart, nameStart + nameLength).toString('utf8');
    const dataStart = nameStart + nameLength + extraLength;
    const compressed = workbook.subarray(dataStart, dataStart + compressedSize);
    const data = method === 0 ? compressed : inflateRawSync(compressed);
    entries.set(name, data.toString('utf8'));
    offset = dataStart + compressedSize;
  }
  return entries;
}

export function toExcelSheet(sheetName: string, headers: string[], rows: unknown[][]): Buffer {
  return zip([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes) },
    { name: '_rels/.rels', data: Buffer.from(rootRels) },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml(sheetName)) },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRels) },
    { name: 'xl/styles.xml', data: Buffer.from(styles) },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(worksheetXml(headers, rows)) },
  ]);
}

const MAX_ZIP_ENTRIES = 32;
const MAX_ENTRY_BYTES = 2 * 1024 * 1024;
const MAX_WORKBOOK_TEXT_BYTES = 4 * 1024 * 1024;
// The award-nomination export uses 45 columns. Keep the reader able to open that workbook.
const MAX_SHEET_COLUMNS = 48;
const inflateLimit: ZlibOptions = { maxOutputLength: MAX_ENTRY_BYTES };

/** A workbook this importer will not read. The message is safe to show. */
export class WorkbookReadError extends Error {
  constructor(message = 'This workbook could not be read.') {
    super(message);
    this.name = 'WorkbookReadError';
  }
}

function findEndOfCentralDirectory(workbook: Buffer): number {
  if (workbook.length < 22 || workbook.subarray(0, 2).toString() !== 'PK') throw new WorkbookReadError();
  const start = Math.max(0, workbook.length - 22 - 0xffff);
  for (let offset = workbook.length - 22; offset >= start; offset -= 1) {
    if (workbook.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new WorkbookReadError();
}

function unzipWorkbook(workbook: Buffer): Map<string, string> {
  const end = findEndOfCentralDirectory(workbook);
  const count = workbook.readUInt16LE(end + 8);
  const directorySize = workbook.readUInt32LE(end + 12);
  const directoryOffset = workbook.readUInt32LE(end + 16);
  if (count === 0xffff || directoryOffset === 0xffffffff || count > MAX_ZIP_ENTRIES) throw new WorkbookReadError();
  if (directoryOffset + directorySize > workbook.length) throw new WorkbookReadError();
  const entries = new Map<string, string>();
  let offset = directoryOffset;
  let total = 0;
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > workbook.length || workbook.readUInt32LE(offset) !== 0x02014b50) throw new WorkbookReadError();
    const method = workbook.readUInt16LE(offset + 10);
    const compressedSize = workbook.readUInt32LE(offset + 20);
    const uncompressedSize = workbook.readUInt32LE(offset + 24);
    const nameLength = workbook.readUInt16LE(offset + 28);
    const extraLength = workbook.readUInt16LE(offset + 30);
    const commentLength = workbook.readUInt16LE(offset + 32);
    const localOffset = workbook.readUInt32LE(offset + 42);
    const name = workbook.subarray(offset + 46, offset + 46 + nameLength).toString('utf8').replace(/\\/g, '/');
    offset += 46 + nameLength + extraLength + commentLength;
    if (name.includes('vbaProject') || name.includes('..') || uncompressedSize > MAX_ENTRY_BYTES || compressedSize > workbook.length) throw new WorkbookReadError();
    if (method !== 0 && method !== 8) throw new WorkbookReadError();
    if (localOffset + 30 > workbook.length || workbook.readUInt32LE(localOffset) !== 0x04034b50) throw new WorkbookReadError();
    const localNameLength = workbook.readUInt16LE(localOffset + 26);
    const localExtraLength = workbook.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > workbook.length) throw new WorkbookReadError();
    const compressed = workbook.subarray(dataStart, dataStart + compressedSize);
    let data: Buffer;
    try {
      data = method === 0 ? compressed : inflateRawSync(compressed, inflateLimit);
    } catch {
      throw new WorkbookReadError();
    }
    if (data.length > MAX_ENTRY_BYTES) throw new WorkbookReadError();
    total += data.length;
    if (total > MAX_WORKBOOK_TEXT_BYTES) throw new WorkbookReadError();
    entries.set(name, data.toString('utf8'));
  }
  return entries;
}

function tagAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const match of tag.matchAll(/([A-Za-z0-9:_.-]+)="([^"]*)"/g)) attributes[match[1]!] = match[2]!;
  return attributes;
}

function decodeXml(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, digits: string) => String.fromCodePoint(Number(digits)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/i.exec(reference)?.[0]?.toUpperCase() ?? '';
  if (!letters) return -1;
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

function sharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const values: string[] = [];
  for (const item of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const text = [...item[1]!.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((part) => decodeXml(part[1] ?? '')).join('');
    values.push(text);
  }
  return values;
}

function cellTextValue(cell: string, strings: string[]): string {
  const type = tagAttributes(cell).t;
  if (type === 'inlineStr') {
    return [...cell.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((part) => decodeXml(part[1] ?? '')).join('');
  }
  const raw = decodeXml(/<v>([\s\S]*?)<\/v>/.exec(cell)?.[1] ?? '');
  if (type === 's') return strings[Number(raw)] ?? '';
  return raw;
}

export interface SheetRow {
  row: number;
  cells: string[];
}

function worksheetRows(xml: string, strings: string[]): SheetRow[] {
  const rows: SheetRow[] = [];
  for (const match of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowNumber = Number(tagAttributes(match[1] ?? '').r);
    if (!Number.isInteger(rowNumber) || rowNumber < 1 || rowNumber > 10000) throw new WorkbookReadError();
    const values: string[] = [];
    for (const cell of match[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const reference = tagAttributes(cell[1] ?? '').r ?? '';
      const index = columnIndex(reference);
      if (index < 0 || index >= MAX_SHEET_COLUMNS) throw new WorkbookReadError('This spreadsheet has too many columns.');
      values[index] = cellTextValue(`${cell[1] ?? ''}${cell[2] ?? ''}`, strings);
    }
    rows.push({ row: rowNumber, cells: values.map((value) => value ?? '') });
  }
  return rows;
}

function firstSheetPath(entries: Map<string, string>): string {
  const workbook = entries.get('xl/workbook.xml');
  const relationships = entries.get('xl/_rels/workbook.xml.rels');
  if (!workbook || !relationships) throw new WorkbookReadError();
  const sheetTag = /<sheet\b[^>]*\/?>/.exec(workbook)?.[0];
  if (!sheetTag) throw new WorkbookReadError();
  const relationshipId = tagAttributes(sheetTag)['r:id'];
  if (!relationshipId) throw new WorkbookReadError();
  let target = '';
  for (const relationship of relationships.matchAll(/<Relationship\b[^>]*\/?>/g)) {
    const attributes = tagAttributes(relationship[0]);
    if (attributes.Id === relationshipId) target = attributes.Target ?? '';
  }
  if (!target || target.includes('..')) throw new WorkbookReadError();
  const path = target.replace(/^\//, '');
  return path.startsWith('xl/') ? path : `xl/${path}`;
}

/** Reads the first worksheet. Accepts inline strings and shared strings. */
export function readFirstSheet(workbook: Buffer): SheetRow[] {
  const entries = unzipWorkbook(workbook);
  const sheet = entries.get(firstSheetPath(entries));
  if (!sheet) throw new WorkbookReadError();
  const rows = worksheetRows(sheet, sharedStrings(entries.get('xl/sharedStrings.xml')));
  if (rows.length > 10001) throw new WorkbookReadError();
  return rows;
}
