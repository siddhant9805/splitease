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

// weights = [{ userId, weight }]. Percentage me weight = basis points, shares me weight = shares.
// Largest remainder method: pehle floor, phir bacha paisa sabse bade remainder walon ko.
export function weightedSplit(totalPaise, weights) {
  const totalWeight = sumOf(weights.map((w) => w.weight));
  const rows = weights.map((w) => ({
    userId: w.userId,
    owedPaise: Math.floor((totalPaise * w.weight) / totalWeight),
    remainder: (totalPaise * w.weight) % totalWeight,
  }));
  let leftover = totalPaise - sumOf(rows.map((r) => r.owedPaise));

  const order = [...rows].sort((a, b) => b.remainder - a.remainder || a.userId - b.userId);
  for (let i = 0; leftover > 0; i++, leftover--) order[i].owedPaise += 1;

  return rows.map(({ userId, owedPaise }) => ({ userId, owedPaise }));
}
// items = [{ pricePaise, userIds }], extraPaise = tax/tip shared in proportion to item subtotals.
// Returns [{ userId, owedPaise }] whose total is exactly sum(items) + extraPaise.
export function itemizedSplit(items, extraPaise = 0) {
  const subtotal = new Map();
  for (const item of items) {
    for (const s of equalSplit(item.pricePaise, item.userIds)) {
      subtotal.set(s.userId, (subtotal.get(s.userId) ?? 0) + s.owedPaise);
    }
  }
  const users = [...subtotal.keys()].sort((a, b) => a - b);
  if (extraPaise === 0) return users.map((userId) => ({ userId, owedPaise: subtotal.get(userId) }));

  const shares = weightedSplit(extraPaise, users.map((userId) => ({ userId, weight: subtotal.get(userId) })));
  return shares.map((s) => ({ userId: s.userId, owedPaise: subtotal.get(s.userId) + s.owedPaise }));
}