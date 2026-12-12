import type { CustomCellEditorProps, CustomCellRendererProps } from 'ag-grid-react';
import type { OrderRow } from '../types';

/** 单元格渲染器：直接显示可点击的 checkbox。 */
export function CheckboxRenderer(props: CustomCellRendererProps<OrderRow, boolean>) {
  const { value, node, api } = props;

  return (
    <label className="checkbox-cell">
      <input
        type="checkbox"
        checked={Boolean(value)}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          if (!node.data) return;
          api.applyTransaction({ update: [{ ...node.data, enabled: event.target.checked }] });
        }}
      />
      <span>{value ? '启用' : '停用'}</span>
    </label>
  );
}

/** 单元格编辑器：键盘进入编辑态时也能切换 checkbox。 */
export function CheckboxEditor(props: CustomCellEditorProps<OrderRow, boolean>) {
  const { value, onValueChange, stopEditing } = props;

  return (
    <input
      className="checkbox-editor"
      type="checkbox"
      autoFocus
      checked={Boolean(value)}
      onChange={(event) => {
        onValueChange(event.target.checked);
        stopEditing();
      }}
    />
  );
}
