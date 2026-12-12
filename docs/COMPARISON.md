# 基线版 vs 组件封装 + hooks 版对照

## 目的

同一份业务能力，用两种方式实现，保留可对照的证据：

| 版本 | 位置 | Git 引用 | 形态 |
| --- | --- | --- | --- |
| 基线版 | `D:/xzc/source/repos/frontend-projects/ag-grid-demo` | `master` / tag `baseline/direct-ordergrid` | 单体 `OrderGrid`，直接基于 AG Grid 写业务 |
| 演进版 | `D:/xzc/source/repos/frontend-projects/ag-grid-demo-grid-kit` | 分支 `refactor/grid-kit` | `DataGridSheet` + hooks + 可选 `ProductPickerKit` |

两个版本都从 `833f7e6` 出发。

## 演进版结构

```
src/
  grid-kit/
    DataGridSheet.tsx          # 泛型表格壳，只承载横切能力
    SortableHeader.tsx         # 自绘排序箭头，按 gridId 隔离
    CheckboxCell.tsx
    RowActionsRenderer.tsx
    types.ts / utils.ts
    hooks/
      useGridClipboard.ts      # 选区复制 + TSV 解析 + 粘贴增行
      useSpareRow.ts           # 哨兵空行
      useSnapshotSort.ts       # 严格快照排序
      useRowActions.ts         # 插入 / 删除
      useCellLinkage.ts        # 三向联动 + 派生源隔离
    product/
      ProductPickerKit.tsx     # 可选：AutoComplete + 弹窗 + 统一回写
      AutoCompleteEditor.tsx
      ProductNameRenderer.tsx
      ProductSearchDialog.tsx
  modules/
    product-archive/           # 无哨兵行 / 无商品能力 / 过滤 + 分页
    purchase-contract/         # 与基线 OrderGrid 等价
    sales-order/               # 联动 + qty>stock 标红
```

## 对照维度

| 维度 | 基线版 | 演进版 | 结论 |
| --- | --- | --- | --- |
| 核心文件规模 | `OrderGrid.tsx` 约 900 行单体 | `DataGridSheet` 约 160 行 + 5 个 hooks + 1 个 kit | 演进版单文件显著变小，但多了跨文件跳转成本 |
| 新增业务模块的改动点 | 复制 `OrderGrid` 再删改 | 写行类型 + 列定义 + 组装 hooks | 演进版不需要复制粘贴式派生 |
| 字段列差异 | 直接改 `columnDefs` | 业务模块写自己的 `ColDef<T>` | 两者都声明式；演进版多了泛型约束 |
| 计算公式差异 | 改 `applyLinkage` 内部 | `useCellLinkage` 注入 fields，公式仍内置 | 演进版目前只做到字段可配，公式仍写死在 hook 里——各模块公式不同时需二版再抽 |
| 商品能力按需开关 | 无开关，单体里删代码 | `useProductPicker` 不引入即可 | 演进版优势明确：档案模块完全不加载商品逻辑 |
| 多表格实例隔离 | 单表格，全局 store 无害 | store 按 `gridId` 隔离 | 演进版修复了基线已知风险 |
| 过滤 + 分页 | 未实现 | 档案模块启用；Community 基础过滤器 + pagination | 暴露了自定义列头遮挡过滤入口的问题，已补过滤按钮 |
| 类型约束 | `OrderRow` 写死 | `<T extends GridRowBase>`，`ProductRowBase` / `TradeRowBase` 分层 | 演进版编译期保护更强，代价是几处 `as never` 断言 |
| 调试链路 | 一个组件里顺序执行 | hook 之间通过回调串联 | 演进版排错要在多个文件间跳；日志回调统一收口部分缓解 |
| 上手成本 | 一个文件读懂 | 需先理解 kit 分层 | 基线更低 |

## 功能回归清单

基线列来自此前实测记录；演进版列来自 2026-12-12 浏览器实测。

| # | 验收项 | 基线版 | 演进版 |
| --- | --- | --- | --- |
| 1 | Excel 区域粘贴，行数不足自动增行 | 通过 | 通过（6 行粘入，自动增 5 行，总 11 行） |
| 2 | 粘贴时只读列占列位但不写入 | 通过 | 通过（库存列未被覆盖） |
| 3 | 末尾哨兵空行始终存在，编辑后转正并补新行 | 通过 | 通过（采购 / 销售） |
| 4 | 哨兵行排序时固定在最后 | 通过 | 通过（升序后 row-index 末位仍是 spare） |
| 5 | 严格快照排序：排序后增删改不再重排 | 通过 | 通过（升序 1/3/5/空，插入行落在数据索引 2，不回第一行） |
| 6 | 列头自绘排序箭头三态循环 | 通过 | 通过（↑ 出现；切换 tab 后箭头不串） |
| 7 | 数量 / 单价 / 金额三向联动，派生更新不死循环 | 通过 | 通过（qty 2→5，amount 17998→44995，日志无递归） |
| 8 | 空值保持空，不显示 0 | 通过 | 通过（spare 行 qty/price/amount 为空串） |
| 9 | 金额 / 单价不带固定货币符号 | 通过 | 通过 |
| 10 | 商品编码多列 AutoComplete，上下键 + 回车回写整行 | 通过 | 沿用同一实现，未重测 |
| 11 | 最后一行 AutoComplete 下拉不被遮挡 | 通过 | 沿用 portal + fixed，未重测 |
| 12 | 粘贴商品编码自动带出商品主数据 | 通过 | 通过（6 行编码全部带出名称 / 规格 / 库存） |
| 13 | 商品名称搜索弹窗：过滤 / 分页 / 单选 / 取消 / 双击确定 | 通过 | 沿用同一实现，未重测 |
| 14 | 自绘矩形选区 Ctrl+C 复制为 TSV | 通过 | 沿用同一 hook，未重测 |
| 15 | 行操作列：上方插入 / 删除，哨兵行隐藏按钮 | 通过 | 通过（spare 行无按钮） |
| 16 | 横向滚动时操作列固定在最右 | 通过 | 沿用 `pinned:'right'`，未重测 |
| 17 | 无 Enterprise license 警告 / 水印 / console error | 通过 | 通过（0 error，0 warning） |
| 18 | 商品档案过滤 + 分页 | 不适用 | 通过（10 条分 2 页；编码 Contains 过滤后 1 条） |
| 19 | 销售订单 qty > stock 标红 | 不适用 | 通过（qty 3→100，stock=31，单元格红色，统计 1 行） |

## 实测记录

| 日期 | 版本 | 场景 | 结果 | 证据 |
| --- | --- | --- | --- | --- |
| 2026-12-12 | 演进版 | 采购合同：qty 2→5 | amount 17998→44995，合计同步 | 浏览器日志 3 条，无递归 |
| 2026-12-12 | 演进版 | 采购合同：数量升序后插入行 | 行序 1/3/5/空 → 1/3/空/5/空，未回第一行 | 箭头 ↑，spare 末位 |
| 2026-12-12 | 演进版 | 采购合同：哨兵行粘 6 行 | 11 行，Excel 行序正确，商品名称全部带出 | 自动增行 5 行 |
| 2026-12-12 | 演进版 | 商品档案：过滤 + 翻页 | 10 条分 2 页，过滤后 1 条，清除后仍 10 条 | 数据未丢失 |
| 2026-12-12 | 演进版 | 销售订单：超库存 | 标红 1 行，金额同步 1899×100 | 统计栏「超库存行 1」 |
| 2026-12-12 | 演进版 | 多表格：销售排序后切采购 | 销售 ↑，采购无箭头 | gridId 隔离有效 |

## 已知风险与待办

- [ ] **过滤 + 快照排序的组合顺序**：档案模块在过滤状态下点排序，清除过滤后全量顺序不完全符合字母序。原因疑似 AG Grid 在 `setGridOption('rowData')` 时仍持有 sortModel 又重排一次；尝试「先清 sortModel 再写回」会引入重复行，已回退。两个单据模块无过滤，不受影响。
- [ ] **公式仍然写死**：`useCellLinkage` 目前只把字段名做成参数，公式本体（乘法 / 反推优先级 / 精度）仍在 hook 内。若后续模块公式不同，需要再抽一层 `compute` 回调。当前三个模块共用联动规则，暂不抽检。
- [x] `SortableHeader` store 按 `gridId` 隔离 —— 已实现并实测。
- [x] 粘贴事务与派生联动协调 —— 由 `isPasting` 透传给业务回调，实测通过。
- [x] 自定义列头遮挡过滤入口 —— 已补过滤按钮，实测可用。
- [x] 分页每页 5 条触发 AG Grid 警告 —— 已设 `paginationPageSizeSelector={false}`。

## 结论

演进版的收益在第三个模块上最明显：商品档案完全不引入商品能力、不用哨兵行、启用分页过滤，只写行类型和列定义；采购合同和销售订单共用同一套 hooks，差异各自只剩几条列配置和一段标红规则。

代价是 hook 之间靠回调串联，排错要跨文件；以及泛型带来的几处类型断言。当前三个模块共用联动公式，抽象收益大于成本；若后续出现真正不同的公式，需要先补 `compute` 注入点，否则会把差异硬塞进 hook 里。
