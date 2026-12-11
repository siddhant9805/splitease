export const sumOf = (arr) => arr.reduce((a, b) => a + b, 0);

// total paise ko logon me baanto. Bacha hua paisa pehle logon ko ek-ek milta hai.
export function equalSplit(totalPaise, userIds) {
  const ids = [...userIds].sort((a, b) => a - b);
  const base = Math.floor(totalPaise / ids.length);
  const extra = totalPaise % ids.length;
  return ids.map((userId, i) => ({
    userId,
    owedPaise: base + (i < extra ? 1 : 0),
  }));
}