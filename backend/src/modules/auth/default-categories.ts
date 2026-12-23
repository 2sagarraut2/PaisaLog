// Workspace starter categories (per blueprint defaults). Icon = emoji key rendered by the app.
export const DEFAULT_CATEGORIES: {
  name: string;
  type: 'EXPENSE' | 'INCOME';
  icon: string;
  color: string;
}[] = [
  { name: 'Groceries', type: 'EXPENSE', icon: 'cart', color: '#F59E0B' },
  { name: 'Rent', type: 'EXPENSE', icon: 'home', color: '#0EA5E9' },
  { name: 'Electricity', type: 'EXPENSE', icon: 'bolt', color: '#EAB308' },
  { name: 'Water', type: 'EXPENSE', icon: 'droplet', color: '#06B6D4' },
  { name: 'Internet', type: 'EXPENSE', icon: 'wifi', color: '#3B82F6' },
  { name: 'Mobile', type: 'EXPENSE', icon: 'phone', color: '#6366F1' },
  { name: 'Transportation', type: 'EXPENSE', icon: 'car', color: '#8B5CF6' },
  { name: 'Fuel', type: 'EXPENSE', icon: 'fuel', color: '#A855F7' },
  { name: 'Shopping', type: 'EXPENSE', icon: 'bag', color: '#EC4899' },
  { name: 'Medical', type: 'EXPENSE', icon: 'cross', color: '#EF4444' },
  { name: 'Education', type: 'EXPENSE', icon: 'book', color: '#14B8A6' },
  { name: 'Entertainment', type: 'EXPENSE', icon: 'play', color: '#F97316' },
  { name: 'EMI', type: 'EXPENSE', icon: 'bank', color: '#64748B' },
  { name: 'Insurance', type: 'EXPENSE', icon: 'shield', color: '#22C55E' },
  { name: 'Dining', type: 'EXPENSE', icon: 'fork', color: '#F43F5E' },
  { name: 'Travel', type: 'EXPENSE', icon: 'plane', color: '#06B6D4' },
  { name: 'Household', type: 'EXPENSE', icon: 'house', color: '#84CC16' },
  { name: 'Miscellaneous', type: 'EXPENSE', icon: 'dots', color: '#94A3B8' },
  { name: 'Salary', type: 'INCOME', icon: 'briefcase', color: '#22C55E' },
  { name: 'Business', type: 'INCOME', icon: 'store', color: '#10B981' },
  { name: 'Freelance', type: 'INCOME', icon: 'laptop', color: '#059669' },
  { name: 'Rental', type: 'INCOME', icon: 'key', color: '#34D399' },
  { name: 'Investment', type: 'INCOME', icon: 'chart', color: '#6EE7B7' },
  { name: 'Interest', type: 'INCOME', icon: 'percent', color: '#A7F3D0' },
  { name: 'Other', type: 'INCOME', icon: 'plus', color: '#D1FAE5' },
];
