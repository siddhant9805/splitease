// nets = [{ userId, net }]. net > 0 matlab usse paisa milna hai, net < 0 matlab use dena hai.
// Output: [{ from, to, amountPaise }] yaani "from ko to ko amountPaise dena hai"
export function simplifyDebts(nets) {
  const creditors = nets.filter((n) => n.net > 0).map((n) => ({ userId: n.userId, amount: n.net }));
  const debtors = nets.filter((n) => n.net < 0).map((n) => ({ userId: n.userId, amount: -n.net }));

  const byBigAmount = (a, b) => b.amount - a.amount || a.userId - b.userId;
  const payments = [];

  while (creditors.length && debtors.length) {
    creditors.sort(byBigAmount);
    debtors.sort(byBigAmount);
    const c = creditors[0];
    const d = debtors[0];
    const pay = Math.min(c.amount, d.amount);

    payments.push({ from: d.userId, to: c.userId, amountPaise: pay });
    c.amount -= pay;
    d.amount -= pay;
    if (c.amount === 0) creditors.shift();
    if (d.amount === 0) debtors.shift();
  }
  return payments;
}