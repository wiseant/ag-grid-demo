export interface OrderRow {
  id: string;
  product: string;
  qty: number;
  price: number;
  amount: number;
  enabled: boolean;
}

export const PRODUCTS: string[] = [
  '苹果 iPhone 16 Pro',
  '华为 Mate 70',
  '小米 15 Ultra',
  '联想 ThinkPad X1',
  '戴尔 XPS 14',
  'MacBook Air M4',
  '索尼 WH-1000XM6',
  '罗技 MX Master 4',
  '显示器 27寸 4K',
  '机械键盘 87键',
];
