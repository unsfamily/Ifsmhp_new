import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readFirstSheet, readXlsxEntries, toExcelSheet, WorkbookReadError } from '../utils/excel-sheet';

describe('Excel sheet export', () => {
  it('writes an xlsx workbook that escapes markup and neutralises formula cells', () => {
    const sheet = toExcelSheet('Members', ['Name', 'Note'], [['<Ada & Bo>', '=HYPERLINK("http://evil")']]);
    expect(sheet.subarray(0, 2).toString()).toBe('PK');
    const entries = readXlsxEntries(sheet);
    expect(entries.get('xl/workbook.xml')).toContain('name="Members"');
    const worksheet = entries.get('xl/worksheets/sheet1.xml') ?? '';
    expect(worksheet).toContain('&lt;Ada &amp; Bo&gt;');
    expect(worksheet).toContain("'=HYPERLINK");
    expect(worksheet).not.toContain('<Ada');
  });

  it('reads inline strings and shared strings from the first sheet', () => {
    const inline = toExcelSheet('Students', ['first_name', 'award_1'], [['Test', 'Dr. Raj Reddy Award — Information & Communication Science & Technology']]);
    expect(readFirstSheet(inline)).toEqual([
      { row: 1, cells: ['first_name', 'award_1'] },
      { row: 2, cells: ['Test', 'Dr. Raj Reddy Award — Information & Communication Science & Technology'] },
    ]);
    const shared = storedWorkbook([
      { name: 'xl/workbook.xml', data: Buffer.from('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Students" r:id="rId1"/></sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>') },
      { name: 'xl/sharedStrings.xml', data: Buffer.from('<sst><si><t>award_1</t></si><si><t>Dr. Raj Reddy Award &#8212; Information &amp; Communication</t></si></sst>') },
      { name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="3"><c r="A3" t="s"><v>1</v></c></row></sheetData></worksheet>') },
    ]);
    expect(readFirstSheet(shared)).toEqual([
      { row: 1, cells: ['award_1'] },
      { row: 3, cells: ['Dr. Raj Reddy Award — Information & Communication'] },
    ]);
    expect(() => readFirstSheet(Buffer.from('not-a-workbook'))).toThrow(WorkbookReadError);
  });
});

function storedWorkbook(files: { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const compressed = deflateRawSync(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, compressed);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(8, 10);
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
