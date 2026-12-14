// One place that knows how each category looks. Used by the ledger and the filter chips.
export const CATEGORIES = [
  { name: 'Food', label: 'Food & Dining', emoji: '🍕', bg: '#ffedd5' },
  { name: 'Travel', label: 'Travel', emoji: '🚗', bg: '#dbeafe' },
  { name: 'Rent', label: 'Stay & Rent', emoji: '🏠', bg: '#e0e7ff' },
  { name: 'Groceries', label: 'Groceries', emoji: '🛒', bg: '#dcfce7' },
  { name: 'Entertainment', label: 'Activities', emoji: '🎬', bg: '#fce7f3' },
  { name: 'Utilities', label: 'Utilities', emoji: '💡', bg: '#fef9c3' },
  { name: 'Other', label: 'Other', emoji: '🧾', bg: '#f3f4f6' },
];

export function categoryMeta(name) {
  return CATEGORIES.find((c) => c.name === name) || CATEGORIES[CATEGORIES.length - 1];
}