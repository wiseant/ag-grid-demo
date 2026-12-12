# AG Grid 能力验证 Demo

React 19 + TypeScript + Vite 8 + **AG Grid 37 Community（MIT）**。不用 Enterprise、不依赖 ClipboardModule、无 license 无水印。全部能力已在浏览器中实测通过。

## 运行

```bash
npm install
npm run dev
```

打开 `http://localhost:5173`。`npm run build` 做类型检查 + 生产构建。

## 能力清单与验证方式

### 1. Excel 区域复制 → 粘贴 → 自动增行（自行实现）

- 点页面上的「复制 6 行示例数据」按钮，或直接在 Excel 里选中一个区域 Ctrl+C。示例剪贴板只含数据行，不含表头。
- 点表格单元格按 Ctrl+V。**Excel 列与表格可见列一一对应**：商品编码 / 商品名称(只读) / 规格(只读) / 可用库存(只读) / 数量 / 单价 / 金额(可输入) / 启用。隐藏的商品ID不参与映射。
- 行数不够时用 `applyTransaction({ add })` 补足；只读列（名称/规格/库存）在 Excel 中即使有值也忽略。
- 如果本次粘贴包含「商品编码」列，编码/ID/名称命中候选主数据时会自动带出商品ID、名称、规格、可用库存，与手动选择商品走同一套回写逻辑；只对本次确实粘贴了编码的行生效。
- 反向复制：在表格里鼠标拖拽选择一个矩形区域，按 Ctrl+C 复制为 TSV，可直接粘回 Excel。复制内容用单元格显示文本，隐藏的商品ID不复制，含引号的字段按 `""` 转义。

**实现**（`OrderGrid.tsx` 的 `handlePaste` / `handleCopy` + `parseTsv`）：Community 版没有剪贴板模块，全部自己来——

1. 表格容器监听 `onPaste`，焦点在输入框内时放行浏览器默认行为。
2. `parseTsv` 解析 `text/plain`：tab 分列、换行分行、引号包裹与 `""` 转义、去尾随空行。
3. `getFocusedCell()` 定位起点，`getDisplayedColAfter` 按 Excel 列数连续推出目标列；只读列占位但跳过写入。
4. 行数不够时补行；一次粘贴作为**批量事务**：先写完所有单元格（期间挂起逐格联动），再对每行做一次协调——数量+单价都在时金额以乘法为准，否则用金额补齐缺失因子。避免列顺序影响结果。
5. 目标行按**行节点身份**锁定：先把命中的哨兵行转正，再增行，最后按 Excel 行序把已有行节点和新增行节点配对写入。不能按增行后的显示位置找行——`postSortRows` 会把哨兵行挪到末尾，导致两行 Excel 数据顺序颠倒。
6. 复制方向同样自己实现：AG Grid v37 的 `CellSelectionModule` 属于 Enterprise，MIT 版自绘矩形选区；拖拽时记录起止行列，`mousemove + elementFromPoint` 定位终点，Ctrl+C 时按显示列序输出 TSV。注意行号在父级 `.ag-row` 上，不是 `.ag-cell` 自身。

### 2. 末尾自动保持一个空行（排序时也排最后）

- 表格始终保留一个空行；在其中填入任意值，会自动再补一个新空行。
- 点任意列头排序，空行仍固定在最后——借鉴 Handsontable `minSpareRows` 的效果，用 `postSortRows` 回调在排序后把哨兵行挪到末尾，`sortable` 不受影响。
- 空行不参与"当前数据行"和金额合计统计。

### 3. 单元格内嵌 AutoComplete / Checkbox

- **AutoComplete**：双击「商品编码」列 → 弹出 5 列下拉（商品ID / 编码 / 名称 / 规格 / 库存），输入关键字按任意列实时过滤，上下键 + 回车或点击选择。
- 上下键移动高亮行，回车提交的是**当前高亮行**（不是输入框里的文本）。键盘事件用输入框上的原生 capture 监听抢在 AG Grid 编辑器之前处理——AG Grid 会先消费 Enter 直接提交原文本。
- 选中后一次回写 5 列：商品ID（隐藏只读）、商品编码、商品名称（只读）、规格（只读）、可用库存（只读）。回写使用独立 source `productSelect`，不触发金额联动和重复补哨兵行。
- 候选数据定义在 `types.ts` 的 `PRODUCTS`，当前是内存静态对象数组；后续可替换为后端查询结果。
- 下拉列表用 React portal 挂到 `document.body` + `position: fixed` 定位，脱离 AG Grid 单元格/视口的 `overflow` 裁剪；下方空间不足时自动上翻，外部滚动时关闭。
- 编辑器输入框仍用 `eGridCell.getBoundingClientRect()` 锁定单元格宽高；下拉列表单独给到 560px 宽、260px 最大高度。
- **商品搜索弹窗**：「商品名称」列右侧有搜索图标，点击打开条件查询弹窗。条件含编号/名称/规格模糊匹配和库存比较（`= / > / >= / < / <=`）；列表客户端分页（每页 5 条），单选高亮，选中状态按 `productId` 保存，翻页不丢。
- 弹窗确定时走与 AutoComplete 完全相同的 `applyProductSelection`，回写 5 列；双击列表行等同于点击确定；取消或 ESC 关闭且不写表格。
- 弹窗顶部“当前商品”区由 `currentProduct` 参数控制；未传或不匹配时整块不渲染，不占空间。
- **Checkbox**：「启用」列点击或双击切换。

### 4. 值变更监听 → 数量 / 单价 / 金额三向联动

只有 `edit` 和 `paste` 算用户输入；派生更新使用独立 source（`amountRecalc` / `qtyFromAmount` / `priceFromAmount` / `productSelect`），监听器直接跳过，杜绝死循环。

| 手动输入 | 条件 | 结果 |
|---|---|---|
| 数量 | 单价非空 | 金额 = 数量 × 单价（2 位小数） |
| 数量 | 单价为空、金额非空 | 单价 = 金额 ÷ 数量（3 位小数） |
| 单价 | 数量非空 | 金额 = 数量 × 单价（2 位小数） |
| 单价 | 数量为空、金额非空 | 数量 = 金额 ÷ 单价（3 位小数） |
| 金额 | 单价非空 | 数量 = 金额 ÷ 单价（3 位小数），单价优先 |
| 金额 | 单价为 0/空、数量非空 | 单价 = 金额 ÷ 数量（3 位小数） |
| 金额 | 数量、单价都为空 | 不处理 |

补充规则：
- 用户主动清空数量或单价 → 金额置空，不反推。
- 除法因子为 0/空时跳过对应反推，避免 Infinity。
- 金额列可手动输入，也可以粘贴覆盖。
- 联动结果保留 3 位小数，金额保留 2 位；单元格只显示数字（千分位 + 2 位小数），不写死货币符号，币种由单据表头声明；内部存 number，空值仍是 `null`。
- 事件日志实时打印 `cellValueChanged`，含事件来源和派生更新提示。

### 5. 行操作列（固定在最右）

- 最右侧两个无文字图标按钮：**⊕ 在当前行上方插入一行**、**🗑 删除当前行**。
- 操作列 `pinned: 'right'`（横向滚动时固定）、`editable: false`、`sortable: false`。
- **哨兵空行不显示操作按钮**；新插入的行是普通行，末尾哨兵行始终保留。
- `addIndex` 用**数据模型索引**（`forEachNode` 序号），不是视觉 `rowIndex`——排序时两者不同。

## 排序：严格快照排序（已实现）

借鉴 Handsontable 早期版本的做法：**用户点列头排序只对当前快照生效，之后的增删改都不再自动重排**。

**AG Grid 原生行为的实测结论**（隔离实验，读 `row-index` 真实顺序）：

| 操作 | 原生是否重排 |
|---|---|
| 点击列头首次排序 | 是 |
| 修改已有行的排序字段 | 否（保持快照） |
| 删除行 | 否 |
| 新增行 | **是**——会全局重排，并顺带纠正之前修改造成的乱序 |

这正是"行为不一致"的根源：转正哨兵行、插入行都会触发重排跳位，而改数量不重排。

**实现方式**：`onSortChanged` 里排序完成后立即把视觉顺序（`forEachNodeAfterFilterAndSort`）固化到 `rowData`，再 `applyColumnState` 清除 sortModel。此后无 sortModel，增删改都不重排。`freezingRef` 防止清除动作递归触发。

**自定义排序箭头**：清 sortModel 会让原生箭头消失，因此可排序列统一使用 `SortableHeader` 自绘视觉标记。点击时先同步更新箭头状态，再走三态循环：无 → 升序 `↑` → 降序 `↓` → 无。箭头状态放在模块级 store，用 `useSyncExternalStore` 订阅——AG Grid 列头渲染在独立 React 树里，Context 穿不进去。固化排序后的清空 sortModel 事件不会反向抹掉箭头；用户主动取消排序时才清标记。

## 版本说明

- 只用 `ag-grid-community` + `ag-grid-react`，模块通过 `<AgGridProvider modules={[AllCommunityModule]}>` 注入（v33+ 写法）。
- 主题用 Theming API `themeQuartz.withParams({...})`，不引 CSS 主题文件。
- v37 自定义 cell editor 是受控组件（`value` / `onValueChange`），照抄老版 `getValue()` ref 写法会失效。
- 生产 bundle ~1.57MB（gzip ~452KB）。

验证截图：`demo-verified.png`。
