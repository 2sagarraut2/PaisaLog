export type Permission =
  | '*'
  // accounts
  | 'accounts:view'
  | 'accounts:create'
  | 'accounts:edit'
  | 'accounts:archive'
  // transactions
  | 'transactions:view'
  | 'transactions:create'
  | 'transactions:edit-own'
  | 'transactions:edit-any'
  | 'transactions:reverse'
  | 'transactions:transfer'
  // categories & budgets
  | 'categories:manage'
  | 'budgets:view'
  | 'budgets:manage'
  // workspace
  | 'users:invite'
  | 'users:manage'
  | 'roles:manage'
  | 'audit:view'
  | 'reports:view'
  | 'reports:export';

export const MEMBER_DEFAULT_PERMISSIONS: Permission[] = [
  'accounts:view',
  'transactions:view',
  'transactions:create',
  'transactions:edit-own',
  'transactions:transfer',
  'budgets:view',
  'reports:view',
];
