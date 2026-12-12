import type { CustomCellEditorProps, CustomCellRendererProps } from 'ag-grid-react';
import type { GridRowBase } from './types';

interface CheckboxRendererProps<T extends GridRowBase> extends CustomCellRendererProps<T, boolean> {
  field?: string;
}

/** Checkbox 渲染器：点击即改数据；field 默认 enabled。 */
export function CheckboxRenderer<T extends GridRowBase>(props: CheckboxRendererProps<T>) {
  const { value, node, api, field = 'enabled' } = props;
  return (
    <label className="checkbox-cell">
      <input
        type="checkbox"
        checked={Boolean(value)}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          if (!node.data) return;
          api.applyTransaction({ update: [{ ...node.data, [field]: event.target.checked }] });
        }}
      />
      <span>{value ? '启用' : '停用'}</span>
    </label>
  );
}

export function CheckboxEditor<T extends GridRowBase>(props: CustomCellEditorProps<T, boolean>) {
  const { value, onValueChange, stopEditing } = props;
  return (
    <input
      className="checkbox-editor"
      type="checkbox"
      autoFocus
      checked={Boolean(value)}
      onChange={(event) => { onValueChange(event.target.checked); stopEditing(); }}
    />
  );
}
