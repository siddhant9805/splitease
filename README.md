# splitease

SplitEase: Full Project Breakdown

I'll use React for the frontend, Node.js + Express for the backend, PostgreSQL (SQL) for money data, and MongoDB for activity logs and notifications. Money must live in SQL because you need transactions and consistency, and that is also a strong resume point.

1. Core idea in one line

A group tracks shared expenses, SplitEase calculates who owes whom, and it reduces everything to the fewest possible payments.

2. User roles
Member: adds expenses, views balances, settles up
Group admin: creates the group, invites or removes members, edits group settings
Guest (no account): an invited person who can be added to expenses before signing up and claims their balance later
3. Features
Module A: Authentication and profile
Sign up and login with email and password, plus Google login
Access token plus refresh token, with refresh-token rotation
Profile with name, avatar, default currency, and UPI ID
Forgot password via email
Module B: Groups
Create a group (Goa Trip, Flat 302, Office Lunch)
Invite by link, email, or phone
Group types: trip, home, couple, other
Archive a group once it is fully settled
Group-level default currency
Module C: Expenses (the heart of the app)
Add an expense with title, amount, date, category, notes, and a receipt image
Who paid: one person or multiple payers (A paid ₹600, B paid ₹400)
Split types:
Equal: divide among selected people
Exact amounts: A ₹300, B ₹450, C ₹250
Percentage: 50 / 30 / 20
Shares: 2 shares, 1 share, 1 share (useful for couples or room size)
By items: each person is assigned the items they ate, and tax and tip are shared proportionally
Edit and delete expenses, with every change recorded in history
Recurring expenses (rent, Wi-Fi, subscriptions)
Multi-currency expenses with a stored exchange rate
Module D: Balances and settlement
Per-person net balance ("You are owed ₹1,200", "You owe ₹450")
Simplify debts: the minimum-payments algorithm
Record a payment (cash, UPI, bank), with an optional receipt
Confirmation flow: the payer marks it as paid and the receiver confirms
Partial settlements
Generate a UPI deep link or QR code to pay directly
Module E: Notifications and reminders
In-app notifications for a new expense, an edit, or a settlement
Email reminders for pending dues
Smart reminders that escalate gently: day 3, day 7, day 14, with a mute option
Weekly group summary email
Module F: History, reports, and insights
Full activity timeline ("Rahul added Dinner ₹1,800")
Spending by category (pie chart), by member, and by month
Export to CSV or PDF (a trip summary is handy to share)
Search and filters by date, category, person, and amount
Module G: Extra features that make you stand out
Offline-first: add expenses with no internet and sync later
Receipt scan that auto-fills the amount and merchant
Undo or restore deleted expenses
Comments on each expense ("this was not shared")
Dispute flag when someone challenges a split
Real-time updates so everyone in the group sees changes instantly
4. The algorithm (what you explain in interviews)

Step 1: Compute net balances

net[user] = total paid by user - total share owed by user

Positive means the user is owed money. Negative means the user owes money. All balances sum to zero.

Step 2: Greedy settlement

creditors = users with net > 0 (max-heap)
debtors   = users with net < 0 (max-heap by amount owed)

while both non-empty:
    c = creditor with largest amount
    d = debtor with largest amount
    pay = min(c.amount, d.amount)
    record: d pays c -> pay
    reduce both by pay
    if either hits 0, remove them

Example: A paid 3000, B paid 0, C paid 0, and the total is split equally (1000 each).
Net: A = +2000, B = -1000, C = -1000.
Result: B pays A ₹1000, C pays A ₹1000. That is 2 payments instead of a messy web.

Be honest about complexity: the truly minimum number of transactions is an NP-hard problem (it reduces to partitioning the group into zero-sum subsets). The greedy approach gives at most n−1 payments, which is excellent in practice. Mentioning this shows depth.

Rounding rule: store all money as integers in paise, never floats. When ₹100 splits 3 ways, you get 3334 + 3333 + 3333 paise. Assign the leftover paise deterministically so the sum always matches exactly.

5. Database design (PostgreSQL)
sql
users(id, name, email, password_hash, phone, upi_id, avatar_url,
      default_currency, created_at)

groups(id, name, type, currency, created_by, is_archived, created_at)

group_members(group_id, user_id, role, joined_at, status)
  -- PK (group_id, user_id)

expenses(id, group_id, title, amount_paise, currency, exchange_rate,
         category, expense_date, notes, receipt_url, split_type,
         created_by, is_deleted, created_at, updated_at)

expense_payers(expense_id, user_id, paid_amount_paise)

expense_splits(expense_id, user_id, owed_amount_paise,
               percentage, shares)

expense_items(id, expense_id, name, price_paise)
expense_item_assignments(item_id, user_id)

settlements(id, group_id, from_user, to_user, amount_paise,
            method, status, note, created_at, confirmed_at)

recurring_expenses(id, group_id, template_json, frequency, next_run)

invites(id, group_id, token, email, expires_at, accepted)

Important constraints (show these in your README):

SUM(paid_amount_paise) = expenses.amount_paise
SUM(owed_amount_paise) = expenses.amount_paise
Create an expense and its payers and splits inside one database transaction
Index (group_id, expense_date) and (group_id, user_id) for fast balance queries
Use soft delete (is_deleted) so history and undo work

MongoDB collections:

activity_logs: {groupId, actorId, action, before, after, timestamp}
notifications: {userId, type, payload, read, createdAt}
comments: {expenseId, userId, text, createdAt}
6. API design (REST)
POST   /auth/register | /auth/login | /auth/refresh | /auth/logout

GET    /groups
POST   /groups
GET    /groups/:id
POST   /groups/:id/invite
POST   /groups/:id/join/:token

GET    /groups/:id/expenses?category=&from=&to=&page=
POST   /groups/:id/expenses
PUT    /expenses/:id
DELETE /expenses/:id
POST   /expenses/:id/restore

GET    /groups/:id/balances
GET    /groups/:id/simplified-debts
POST   /groups/:id/settlements
PATCH  /settlements/:id/confirm

GET    /groups/:id/activity
GET    /groups/:id/reports/summary
GET    /groups/:id/export?format=csv|pdf

Use an Idempotency-Key header on expense and settlement creation so a double tap or retry never creates a duplicate payment.

7. System architecture
Frontend (React): pages for Dashboard, Group, Add Expense, Balances, Settle Up, Reports, Profile
Backend (Express): layered as routes → controllers → services → repositories
Real-time layer: Socket.io rooms per group, so an added expense appears for everyone instantly
Background jobs: a queue with a scheduler for reminders, recurring expenses, and weekly summaries
File storage: cloud bucket for receipts and avatars
Cache: Redis for computed balances, invalidated whenever an expense or settlement changes

Folder structure (backend):

src/
  modules/
    auth/ groups/ expenses/ settlements/ reports/ notifications/
  algorithms/   (splitCalculator, debtSimplifier)
  jobs/         (reminders, recurring)
  middleware/   (auth, validate, rateLimit, errorHandler)
  db/           (migrations, seeds)
  tests/
8. Edge cases that make it production-grade
Someone is removed from a group while they still owe money (block removal until settled)
Two people edit the same expense at once (use a version number and reject stale writes)
An expense is edited after part of it was settled (recompute balances, flag affected settlements)
Rounding so splits always add up to the exact total
Currency conversion changing day to day (store the rate at the time of the expense)
A user deletes their account (anonymize, keep the group ledger intact)
Invite link abuse (expiry plus one-time tokens)
9. Security
Hash passwords (bcrypt or argon2) and validate all input
Authorization check on every route: only group members can read or write group data
Rate limit login and invite endpoints
Parameterized queries to prevent SQL injection
Sanitize notes and comments to prevent XSS
10. Testing plan
Unit tests: every split type (equal, exact, percent, shares, items) and the simplify algorithm, including rounding and zero-balance cases
Property test: for any random set of expenses, all net balances sum to exactly zero
Integration tests: API flows for creating a group, adding an expense, and settling
E2E: a full user journey (sign up → create group → add expense → settle)
11. Build plan (about 8 weeks)
Week	Goal
1	Auth, database schema, project setup
2	Groups, invites, members
3	Expenses with equal and exact splits
4	Percentage, shares, and item-based splits, plus payers
5	Balance engine and debt simplification, with tests
6	Settlements, notifications, reminders, real-time updates
7	Reports, export, and the offline-first PWA
8	Deployment, CI/CD, README, demo video, polish
12. Deployment
Frontend on Vercel or Netlify, backend on Render or Railway, Postgres on Neon or Supabase
GitHub Actions to run tests and deploy on every push
Seed a demo group with sample data so recruiters can try it with one click