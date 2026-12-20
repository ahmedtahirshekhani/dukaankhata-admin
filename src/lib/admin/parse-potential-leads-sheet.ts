import * as XLSX from 'xlsx';

export const POTENTIAL_LEAD_TEMPLATE_HEADERS = ['Name', 'Shop Name', 'Number', 'Place'] as const;

export type ParsedPotentialLeadRow = {
  rowNumber: number;
  name: string;
  shopName: string;
  number: string;
  place: string;
};

const HEADER_ALIASES: Record<string, 'name' | 'shopName' | 'number' | 'place'> = {
  name: 'name',
  'owner name': 'name',
  'contact name': 'name',
  'shop name': 'shopName',
  shop: 'shopName',
  shopname: 'shopName',
  number: 'number',
  phone: 'number',
  'phone number': 'number',
  mobile: 'number',
  'mobile number': 'number',
  place: 'place',
  location: 'place',
  city: 'place',
  area: 'place',
};

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function cellText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number') {
    // Avoid scientific notation for phone numbers stored as numbers in Excel
    if (Number.isFinite(value) && Math.abs(value) >= 1e10) {
      return value.toFixed(0);
    }
    return String(value);
  }
  return String(value).trim();
}

export function parsePotentialLeadsSheet(buffer: ArrayBuffer, filename: string): ParsedPotentialLeadRow[] {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (!['csv', 'xlsx', 'xls'].includes(ext)) {
    throw new Error('Please upload a CSV or XLSX file.');
  }

  const workbook = XLSX.read(buffer, {
    type: 'array',
    raw: false,
    cellDates: false,
  });

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The file has no sheets.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: false,
  });

  if (!rows.length) {
    throw new Error('The file is empty.');
  }

  const headerRow = rows[0] || [];
  const columnIndex: Partial<Record<'name' | 'shopName' | 'number' | 'place', number>> = {};

  headerRow.forEach((header, index) => {
    const mapped = HEADER_ALIASES[normalizeHeader(header)];
    if (mapped && columnIndex[mapped] == null) {
      columnIndex[mapped] = index;
    }
  });

  if (columnIndex.name == null || columnIndex.number == null || columnIndex.place == null) {
    throw new Error(
      'Template columns required: Name, Shop Name, Number, Place. Name, Number, and Place must be present.'
    );
  }

  const parsed: ParsedPotentialLeadRow[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const name = cellText(row[columnIndex.name!]);
    const shopName = columnIndex.shopName != null ? cellText(row[columnIndex.shopName]) : '';
    const number = cellText(row[columnIndex.number!]);
    const place = cellText(row[columnIndex.place!]);

    if (!name && !shopName && !number && !place) continue;

    parsed.push({
      rowNumber: i + 1,
      name,
      shopName,
      number,
      place,
    });
  }

  return parsed;
}

export function buildPotentialLeadsTemplateCsv(): string {
  const header = POTENTIAL_LEAD_TEMPLATE_HEADERS.join(',');
  const sample = ['Ahmed Khan', 'Al-Noor Traders', '03001234567', 'Saddar'].join(',');
  return `${header}\n${sample}\n`;
}

export function buildPotentialLeadsTemplateXlsx(): Buffer {
  const worksheet = XLSX.utils.aoa_to_sheet([
    [...POTENTIAL_LEAD_TEMPLATE_HEADERS],
    ['Ahmed Khan', 'Al-Noor Traders', '03001234567', 'Saddar'],
  ]);
  worksheet['!cols'] = [{ wch: 22 }, { wch: 24 }, { wch: 16 }, { wch: 18 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Potential Leads');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
