import { useCallback } from 'react';
import type { CellValueChangedEvent, IRowNode } from 'ag-grid-community';
import type { GridRowBase, LogFn } from '../types';
import { isFiniteNumber, isPositiveDivisor, round2, round3 } from '../utils';

const SOURCE_AMOUNT = 'amountRecalc';
const SOURCE_QTY_FROM_AMOUNT = 'qtyFromAmount';
const SOURCE_PRICE_FROM_AMOUNT = 'priceFromAmount';
const MANUAL_SOURCES = new Set(['edit', 'paste']);

export const isManualSource = (source?: string | null): boolean =>
  Boolean(source && MANUAL_SOURCES.has(source));

interface LinkageFields {
  qty: string;
  price: string;
  amount: string;
}

interface UseCellLinkageOptions {
  /** 业务行字段名不同时可覆盖；默认 qty / price / amount。 */
  fields?: LinkageFields;
  /** 粘贴事务挂起判断：整批写入期间不要逐格联动。 */
  isPaused?: () => boolean;
  onLog?: LogFn;
}

/**
 * 数量 / 单价 / 金额三向联动：
 * - 只有 edit / paste 算用户输入；派生更新用独立 source，避免死循环。
 * - 金额 2 位，数量/单价 3 位；输入金额时单价优先反推数量。
 * - 除数为 0 / 空跳过；清空 qty/price 时金额清空，不反推。
 */
export function useCellLinkage<T extends GridRowBase>({
  fields = { qty: 'qty', price: 'price', amount: 'amount' },
  isPaused,
  onLog,
}: UseCellLinkageOptions = {}) {
  const getNumber = useCallback((data: T, field: string): number | null => {
    const value = (data as unknown as Record<string, unknown>)[field];
    return typeof value === 'number' ? value : null;
  }, []);

  const setDerived = useCallback((node: IRowNode<T>, field: string, value: number | null, source: string) => {
    const row = node.data;
    if (!row || (row as unknown as Record<string, unknown>)[field] === value) return;
    node.setDataValue(field, value, source);
    onLog?.(`  └ 联动更新 ${field} = ${value ?? '空'} [${source}]`);
  }, [onLog]);

  const applyLinkage = useCallback((node: IRowNode<T>, changedField: string) => {
    const row = node.data;
    if (!row) return;
    const qty = getNumber(row, fields.qty);
    const price = getNumber(row, fields.price);
    const amount = getNumber(row, fields.amount);

    if (changedField === fields.qty) {
      if (isFiniteNumber(qty) && isFiniteNumber(price)) {
        setDerived(node, fields.amount, round2(qty * price), SOURCE_AMOUNT);
        return;
      }
      if (isFiniteNumber(qty) && !isFiniteNumber(price) && isFiniteNumber(amount) && isPositiveDivisor(qty)) {
        setDerived(node, fields.price, round3(amount / qty), SOURCE_PRICE_FROM_AMOUNT);
        return;
      }
      if (!isFiniteNumber(qty)) setDerived(node, fields.amount, null, SOURCE_AMOUNT);
      return;
    }

    if (changedField === fields.price) {
      if (isFiniteNumber(price) && isFiniteNumber(qty)) {
        setDerived(node, fields.amount, round2(qty * price), SOURCE_AMOUNT);
        return;
      }
      if (isFiniteNumber(price) && !isFiniteNumber(qty) && isFiniteNumber(amount) && isPositiveDivisor(price)) {
        setDerived(node, fields.qty, round3(amount / price), SOURCE_QTY_FROM_AMOUNT);
        return;
      }
      if (!isFiniteNumber(price)) setDerived(node, fields.amount, null, SOURCE_AMOUNT);
      return;
    }

    if (!isFiniteNumber(amount)) return;
    if (isPositiveDivisor(price)) {
      setDerived(node, fields.qty, round3(amount / price), SOURCE_QTY_FROM_AMOUNT);
      return;
    }
    if (isPositiveDivisor(qty)) {
      setDerived(node, fields.price, round3(amount / qty), SOURCE_PRICE_FROM_AMOUNT);
    }
  }, [fields.qty, fields.price, fields.amount, getNumber, setDerived]);

  /** 粘贴后的整行协调：qty+price 优先算金额，否则用金额补齐缺失因子。 */
  const reconcileRow = useCallback((node: IRowNode<T>) => {
    const row = node.data;
    if (!row) return;
    const qty = getNumber(row, fields.qty);
    const price = getNumber(row, fields.price);
    const amount = getNumber(row, fields.amount);

    if (isFiniteNumber(qty) && isFiniteNumber(price)) {
      setDerived(node, fields.amount, round2(qty * price), SOURCE_AMOUNT);
      return;
    }
    if (isFiniteNumber(qty) && isFiniteNumber(amount) && isPositiveDivisor(qty)) {
      setDerived(node, fields.price, round3(amount / qty), SOURCE_PRICE_FROM_AMOUNT);
      return;
    }
    if (isFiniteNumber(price) && isFiniteNumber(amount) && isPositiveDivisor(price)) {
      setDerived(node, fields.qty, round3(amount / price), SOURCE_QTY_FROM_AMOUNT);
    }
  }, [fields.qty, fields.price, fields.amount, getNumber, setDerived]);

  const onCellValueChanged = useCallback((event: CellValueChangedEvent<T>) => {
    if (isPaused?.()) return;
    if (!isManualSource(event.source)) return;
    const field = event.colDef.field;
    if (!field || ![fields.qty, fields.price, fields.amount].includes(field)) return;
    applyLinkage(event.node, field);
  }, [isPaused, fields.qty, fields.price, fields.amount, applyLinkage]);

  const isLinkageField = useCallback((field?: string) =>
    Boolean(field && [fields.qty, fields.price, fields.amount].includes(field)),
  [fields.qty, fields.price, fields.amount]);

  return { applyLinkage, reconcileRow, onCellValueChanged, isLinkageField };
}
