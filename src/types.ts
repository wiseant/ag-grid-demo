export interface OrderRow {
  /** 行 ID（AG Grid getRowId 用），与商品 ID 是两个概念 */
  id: string;
  /** 商品 ID：隐藏只读，只允许代码回写 */
  productId: string;
  /** 商品编码：AutoComplete 编辑列 */
  productCode: string;
  /** 商品名称：只读 */
  product: string;
  /** 规格：只读 */
  spec: string;
  qty: number | null;
  /** 可用库存：只读 */
  stock: number | null;
  price: number | null;
  amount: number | null;
  enabled: boolean;
  /** 末尾哨兵空行标记：排序时由 postSortRows 强制排到最后 */
  spare?: boolean;
}

export interface ProductOption {
  id: string;
  code: string;
  name: string;
  spec: string;
  stock: number;
}

/** AutoComplete 候选数据：当前为内存静态数据，后续可替换为后端查询结果。 */
export const PRODUCTS: ProductOption[] = [
  { id: 'P001', code: 'IP16P-256', name: '苹果 iPhone 16 Pro', spec: '256GB / 钛金属', stock: 128 },
  { id: 'P002', code: 'HW-M70-512', name: '华为 Mate 70', spec: '512GB / 曜石黑', stock: 88 },
  { id: 'P003', code: 'MI15U-16', name: '小米 15 Ultra', spec: '16GB+512GB / 黑色', stock: 64 },
  { id: 'P004', code: 'TX1-G7-32', name: '联想 ThinkPad X1', spec: '14" / i7 / 32GB', stock: 45 },
  { id: 'P005', code: 'XPS14-U7', name: '戴尔 XPS 14', spec: '14" / Ultra 7 / 32GB', stock: 37 },
  { id: 'P006', code: 'MBA-M4-16', name: 'MacBook Air M4', spec: '13" / M4 / 16GB', stock: 52 },
  { id: 'P007', code: 'WH1000XM6', name: '索尼 WH-1000XM6', spec: '头戴降噪 / 黑色', stock: 76 },
  { id: 'P008', code: 'MXM4-石墨', name: '罗技 MX Master 4', spec: '无线鼠标 / 石墨黑', stock: 140 },
  { id: 'P009', code: 'MON-27-4K', name: '显示器 27寸 4K', spec: '27" / 3840×2160 / IPS', stock: 31 },
  { id: 'P010', code: 'KB87-R', name: '机械键盘 87键', spec: '87键 / 红轴 / RGB', stock: 260 },
];
