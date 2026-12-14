// Look of each group type. Values match what the backend accepts.
export const GROUP_TYPES = [
  { value: 'trip', label: 'Trip', emoji: '🌴', from: '#38bdf8', to: '#0e8fb8' },
  { value: 'home', label: 'Home', emoji: '🏠', from: '#a78bfa', to: '#5b4bdb' },
  { value: 'couple', label: 'Couple', emoji: '💞', from: '#f472b6', to: '#db2777' },
  { value: 'other', label: 'Other', emoji: '💸', from: '#34d399', to: '#0f9d6b' },
];

export function groupMeta(type) {
  return GROUP_TYPES.find((t) => t.value === type) || GROUP_TYPES[GROUP_TYPES.length - 1];
}