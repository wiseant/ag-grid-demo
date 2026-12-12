/** 四舍五入（负数按远离 0 舍入），避免 Math.round 对负数的半入行为不对称。 */
export function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  const scaled = Math.abs(value) * factor;
  const rounded = Math.sign(value) * Math.round(scaled + Number.EPSILON * Math.max(1, scaled));
  const result = rounded / factor;
  return Object.is(result, -0) ? 0 : result;
}

export const round2 = (value: number) => roundTo(value, 2);
export const round3 = (value: number) => roundTo(value, 3);

const decimal2 = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const decimal3 = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

/** 金额/单价：固定 2 位小数。币种由单据表头声明，单元格不写死货币符号。 */
export const formatDecimal2 = (value: number | null | undefined) =>
  value == null ? '' : decimal2.format(value);

/** 数量/单价派生值：最多 3 位小数，不补零。 */
export const formatDecimal3 = (value: number | null | undefined) =>
  value == null ? '' : decimal3.format(value);

export const isFiniteNumber = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value);

export const isPositiveDivisor = (value: number | null | undefined): value is number =>
  isFiniteNumber(value) && value > 0;

/** 空值保持 null：空串/非数字都返回 null，不用 0 冒充未输入。 */
export function numberParser(params: { newValue: string | null | undefined }): number | null {
  const raw = String(params.newValue ?? '').trim().replace(/,/g, '');
  if (raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function enabledParser(params: { newValue: string | boolean | null | undefined }): boolean {
  const value = String(params.newValue ?? '').trim().toLowerCase();
  return value === 'true' || value === '1' || value === '启用' || value === '是';
}

/** 解析 Excel / TSV 文本：处理引号包裹、双引号转义、CRLF，并去掉尾随空行。 */
export function parseTsv(text: string): string[][] {
  const source = text.replace(/\r\n?/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === '') {
      inQuotes = true;
    } else if (char === '\t') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field);
  rows.push(row);

  while (rows.length > 1) {
    const last = rows[rows.length - 1];
    if (last.length === 1 && last[0].trim() === '') rows.pop();
    else break;
  }
  return rows;
}

/** TSV 字段转义：含 tab / 换行 / 引号时用双引号包裹，双引号自身翻倍。 */
export const escapeTsvCell = (value: string) =>
  /[\t\r\n"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
