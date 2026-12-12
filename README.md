# AG Grid 能力验证 Demo

React 19 + TypeScript + Vite 8 + **AG Grid 37 Community（MIT）**。不用 Enterprise、不依赖 ClipboardModule、无 license 无水印。三项能力全部已在浏览器中实测通过。

## 运行

```bash
npm install
npm run dev
```

打开 `http://localhost:5173`。`npm run build` 做类型检查 + 生产构建。

## 三项能力怎么验

### 1. Excel 区域复制 → 粘贴 → 自动增行（自行实现）

- 点页面上的「复制 6 行示例数据」按钮，或直接在 Excel 里选中一个区域 Ctrl+C。
- 点表格**最后一行**的商品名称单元格，按 Ctrl+V。
- 结果：3 行 → 8 行（第 3 行被覆盖 + 自动新增 5 行），金额列同步算好。

**实现方式**（`src/components/OrderGrid.tsx` 的 `handlePaste` + `parseTsv`）：

Community 版没有剪贴板模块，全部自己来——

1. 在表格容器上监听 `onPaste`，焦点在输入框内时放行浏览器默认行为。
2. `parseTsv` 解析 `text/plain`：`\t` 分列、`\n/\r\n` 分行、支持引号包裹与 `""` 转义、去掉 Excel 尾随空行。
3. 用 `api.getFocusedCell()` 定位起点，`getDisplayedColAfter` 推出本次粘贴涉及的列。
4. 行数不够时（聚焦行 + 粘贴行数 > 当前末行），用 `applyTransaction({ add })` 补足新行。
5)逐列逐行 `node.setDataValue(field, value, 'paste')` 写入；金额列只读跳过，由联动逻辑计算。

### 2. 单元格内嵌 AutoComplete / Checkbox

- **AutoComplete**：双击「商品名称」列 → 弹出输入框，输入关键字（如“华为”）实时过滤候选，上下键 + 回车选择。实现：`src/components/AutoCompleteEditor.tsx`，通过 `cellEditor` 挂载，v37 的自定义编辑器是受控组件，用 `value` + `onValueChange` 通信。
- **Checkbox**：「启用」列点击或双击即可切换。实现：`src/components/CheckboxCell.tsx`，`cellRenderer` 负责展示（点击即改），`cellEditor` 负责键盘编辑态。

### 3. 单元值变更监听 → 金额联动

- 修改任意行的「数量」或「单价」，金额立刻重算，下方事件日志实时打印 `cellValueChanged`。
- 粘贴场景同样生效：日志里能看到每个字段的 `paste` 事件以及随后触发的 `amountRecalc`。

**关键点**：金额列 `editable: false`，只由代码写入，避免用户手改和用户粘贴互相打架。重算走 `node.setDataValue('amount', ..., 'amountRecalc')`，监听器对 `amount` 字段本身不再重算，杜绝递归。

## 版本说明

- 只用 `ag-grid-community` + `ag-grid-react`，模块通过 `<AgGridProvider modules={[AllCommunityModule]}>` 注入（v33+ 写法，不再用 `ModuleRegistry.registerModules()`）。
- 主题用 Theming API `themeQuartz.withParams({...})`，不引 CSS 主题文件。
- v37 自定义 cell editor 是受控组件（`value` / `onValueChange`），照抄老版 `getValue()` ref 写法会失效。
- 去掉 Enterprise 后生产 bundle 从 ~3.18MB 降到 ~1.57MB（gzip 900KB → 451KB）。

验证截图：`demo-verified.png`。
