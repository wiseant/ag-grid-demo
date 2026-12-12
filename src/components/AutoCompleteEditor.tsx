import { useEffect, useMemo, useRef, useState } from 'react';
import type { CustomCellEditorProps } from 'ag-grid-react';
import { PRODUCTS, type OrderRow } from '../types';

interface AutoCompleteEditorProps extends CustomCellEditorProps<OrderRow, string> {
  options?: string[];
}

/** 自定义单元格编辑器：输入时过滤候选，上下键选择，回车/点击提交。 */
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
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    if (cellStartedEdit) inputRef.current?.select();
  }, [cellStartedEdit]);

  const filtered = useMemo(() => {
    const keyword = text.trim().toLowerCase();
    const list = keyword ? options.filter((item) => item.toLowerCase().includes(keyword)) : options;
    return list.slice(0, 8);
  }, [text, options]);

  const choose = (item: string) => {
    setText(item);
    onValueChange(item);
    setOpen(false);
    stopEditing();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setOpen(true);
        setActive((index) => Math.min(index + 1, filtered.length - 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActive((index) => Math.max(index - 1, 0));
        break;
      case 'Enter':
        event.preventDefault();
        if (open && filtered[active]) choose(filtered[active]);
        else stopEditing();
        break;
      case 'Escape':
        event.preventDefault();
        onValueChange(initialValue ?? null);
        stopEditing();
        break;
      case 'Tab':
        stopEditing(false, event.nativeEvent);
        break;
      default:
        onKeyDown(event.nativeEvent);
    }
  };

  // popup 编辑器的百分比宽高会塌陷，用单元格实测尺寸锁定；高度保底 36px
  const cellRect = eGridCell?.getBoundingClientRect();
  const editorStyle = cellRect
    ? { width: `${cellRect.width}px`, height: `${Math.max(cellRect.height, 36)}px` }
    : undefined;

  return (
    <div className="autocomplete-editor" style={editorStyle}>
      <input
        ref={inputRef}
        value={text}
        placeholder="输入或选择商品…"
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          onValueChange(next || null);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => setOpen(false)}
      />
      {open && filtered.length > 0 && (
        <ul className="autocomplete-list">
          {filtered.map((item, index) => (
            <li
              key={item}
              className={index === active ? 'is-active' : ''}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(item);
              }}
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
