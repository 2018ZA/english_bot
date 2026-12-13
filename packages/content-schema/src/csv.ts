/**
 * Минимальный парсер CSV по RFC 4180: кавычки, экранирование "" и переводы строк внутри кавычек.
 * Разделитель (`,` или `;`) определяется по первой строке.
 */
export interface CsvRow {
  /** Номер строки файла (1 — заголовок, данные начинаются со 2). */
  line: number;
  values: Record<string, string>;
}

export function detectDelimiter(text: string): ',' | ';' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  return semicolons > commas ? ';' : ',';
}

export function parseCsv(input: string): CsvRow[] {
  const text = input.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      cells.push(cell);
      records.push({ line: recordLine, cells });
      cells = [];
      cell = '';
      line++;
      recordLine = line;
    } else {
      cell += ch;
    }
  }
  if (inQuotes) throw new Error(`Незакрытая кавычка в строке ${recordLine}`);
  if (cell !== '' || cells.length > 0) {
    cells.push(cell);
    records.push({ line: recordLine, cells });
  }

  const nonEmpty = records.filter((r) => r.cells.some((c) => c.trim() !== ''));
  const [header, ...rows] = nonEmpty;
  if (!header) return [];
  const columns = header.cells.map((c) => c.trim());
  return rows.map((r) => ({
    line: r.line,
    values: Object.fromEntries(columns.map((col, idx) => [col, (r.cells[idx] ?? '').trim()])),
  }));
}

/** Сериализует таблицу в CSV (используется экспортом отчётов и тестами). */
export function toCsv(
  columns: string[],
  rows: Record<string, unknown>[],
  delimiter: ',' | ';' = ';',
): string {
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    const s = String(value);
    return /["\n\r;,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.join(delimiter)];
  for (const row of rows) lines.push(columns.map((c) => escape(row[c])).join(delimiter));
  return lines.join('\r\n') + '\r\n';
}
