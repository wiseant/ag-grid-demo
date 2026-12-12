import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { CustomCellEditorProps } from 'ag-grid-react';
import { PRODUCTS, type OrderRow, type ProductOption } from '../types';

interface AutoCompleteEditorProps extends CustomCellEditorProps<OrderRow, string> {
  options?: ProductOption[];
}

/** 自定义单元格编辑器：5 列候选，输入过滤，上下键选择，回车/点击提交。 */
export default function AutoCompleteEditor(props: AutoCompleteEditorProps) {
  const {
    value,
    initialValue,
    onValueChange,
    stopEditing,
    onKeyDown,
    cellStartedEdit,
    eGridCell,
    options = PRODUCTS,
  } = props;

  const [text, setText] = useState(value ?? '');
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [dropdownStyle, setDropdownStyle] = useState<CSSProperties | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    if (cellStartedEdit) inputRef.current?.select();
  }, [cellStartedEdit]);

  const filtered = useMemo(() => {
    const keyword = text.trim().toLowerCase();
    if (!keyword) return options.slice(0, 8);
    return options
      .filter((product) =>
        [product.id, product.code, product.name, product.spec, String(product.stock)]
          .some((field) => field.toLowerCase().includes(keyword)),
      )
      .slice(0, 8);
  }, [text, options]);

  const choose = (product: ProductOption, event?: KeyboardEvent) => {
    setText(product.code);
    onValueChange(product.code);
    setOpen(false);
    stopEditing(false, event);
  };

  // 下拉列表用 portal 挂到 body，避免被 AG Grid 单元格/视口的 overflow 裁剪。
  useLayoutEffect(() => {
    if (!open || !eGridCell) {
      setDropdownStyle(null);
      return;
    }
    const rect = eGridCell.getBoundingClientRect();
    const width = Math.max(rect.width, 560);
    const estimatedHeight = Math.min(260, filtered.length * 34 + 36);
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= estimatedHeight + 8
      ? rect.bottom + 4
      : Math.max(8, rect.top - estimatedHeight - 4);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setDropdownStyle({ position: 'fixed', top, left, width, maxHeight: 260, zIndex: 10000 });
  }, [open, eGridCell, filtered.length]);

  // AG Grid 会在自己的 keydown 监听里直接消费 Enter。
  // 这里用原生 capture 在输入框上先截获键盘事件，保证回车选择的是高亮行。
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    const handleNativeKeyDown = (event: KeyboardEvent) => {
      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
          setActive((index) => (filtered.length ? Math.min(index + 1, filtered.length - 1) : 0));
          break;
        case 'ArrowUp':
          event.preventDefault();
          event.stopPropagation();
          setActive((index) => Math.max(index - 1, 0));
          break;
        case 'Enter': {
          event.preventDefault();
          event.stopPropagation();
          const product = open ? filtered[active] : undefined;
          if (product) choose(product, event);
          else stopEditing(false, event);
          break;
        }
        case 'Escape':
          event.preventDefault();
          event.stopPropagation();
          onValueChange(initialValue ?? null);
          setOpen(false);
          stopEditing(false, event);
          break;
        case 'Tab':
          event.stopPropagation();
          setOpen(false);
          stopEditing(false, event);
          break;
        default:
          onKeyDown(event);
      }
    };

    input.addEventListener('keydown', handleNativeKeyDown, true);
    return () => input.removeEventListener('keydown', handleNativeKeyDown, true);
  }, [filtered, active, open, initialValue, onValueChange, stopEditing, onKeyDown, choose]);

  // 外部滚动/视口变化时关掉下拉；列表自身滚动除外。
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (listRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  // popup 编辑器的百分比宽高会塌陷，用单元格实测尺寸锁定；高度保底 36px。
  const cellRect = eGridCell?.getBoundingClientRect();
  const editorStyle = cellRect
    ? { width: `${cellRect.width}px`, height: `${Math.max(cellRect.height, 36)}px` }
    : undefined;

  return (
    <div className="autocomplete-editor" style={editorStyle}>
      <input
        ref={inputRef}
        value={text}
        placeholder="输入编码 / 名称 / 规格…"
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          onValueChange(next || null);
          setOpen(true);
          setActive(0);
        }}
        onBlur={() => setOpen(false)}
      />
      {open && filtered.length > 0 && dropdownStyle &&
        createPortal(
          <ul
            ref={listRef}
            className="autocomplete-list"
            style={dropdownStyle}
            onMouseDown={(event) => event.preventDefault()}
          >
            <li className="autocomplete-head">
              <span>商品ID</span>
              <span>商品编码</span>
              <span>商品名称</span>
              <span>规格</span>
              <span>库存</span>
            </li>
            {filtered.map((product, index) => (
              <li
                key={product.id}
                className={index === active ? 'is-active' : ''}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(product);
                }}
              >
                <span>{product.id}</span>
                <span>{product.code}</span>
                <span>{product.name}</span>
                <span>{product.spec}</span>
                <span>{product.stock}</span>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}
