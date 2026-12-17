import { z } from 'zod';
import pool from '../db/pool.js';
import { logActivity } from '../utils/activity.js';
import { computeNets } from './balanceController.js';
import { emitGroup, emitUser, kickFromGroup, dropGroupRoom } from '../utils/realtime.js';
import { clearNets } from '../utils/netsCache.js';

const createSchema = z.object({
  name: z.string().min(1).max(60),
  type: z.enum(['trip', 'home', 'couple', 'other']).default('other'),
});
const addMemberSchema = z.object({ email: z.string().email() });
const roleSchema = z.object({ role: z.enum(['admin', 'member']) });
const deleteSchema = z.object({ confirmName: z.string() });

export async function createGroup(req, res) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });
  const { name, type } = parsed.data;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO groups (name, type, created_by) VALUES ($1, $2, $3) RETURNING *`,
      [name, type, req.userId]
    );
    await client.query(
      `INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'admin')`,
      [rows[0].id, req.userId]
    );
    await logActivity(client, { groupId: rows[0].id, actorId: req.userId, action: 'group_created', details: { name } });
    await client.query('COMMIT');
    emitUser(req.userId, 'groups');
    res.status(201).json({ group: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
}

export async function myGroups(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT g.id, g.name, g.type, g.currency, gm.role
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1 AND gm.status = 'active' AND g.is_archived = false
       ORDER BY g.created_at DESC`,
      [req.userId]
    );
    res.json({ groups: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function getGroup(req, res) {
  try {
    const group = await pool.query('SELECT * FROM groups WHERE id = $1', [req.groupId]);
    const members = await pool.query(
      `SELECT u.id, u.name, u.email, gm.role
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = $1 AND gm.status = 'active'
       ORDER BY gm.joined_at`,
      [req.groupId]
    );
    res.json({ group: group.rows[0], members: members.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function addMember(req, res) {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Only admin can add members' });
  const parsed = addMemberSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid email' });

  try {
    const u = await pool.query('SELECT id, name, email FROM users WHERE email = $1', [
      parsed.data.email.toLowerCase(),
    ]);
    if (!u.rows[0]) return res.status(404).json({ error: 'No user with this email. Ask them to sign up first.' });

    await pool.query(
      `INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)
       ON CONFLICT (group_id, user_id) DO UPDATE SET status = 'active'`,
      [req.groupId, u.rows[0].id]
    );
    await logActivity(pool, { groupId: req.groupId, actorId: req.userId, action: 'member_added', details: { userId: u.rows[0].id, name: u.rows[0].name } });
    emitGroup(req.groupId, 'members');
    emitUser(u.rows[0].id, 'groups');
    res.status(201).json({ member: u.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

// Admin promotes a member to admin, or demotes an admin to member.
// A group must always keep at least one admin. The check runs inside a transaction with the
// member rows locked, so two admins demoting each other at the same time cannot leave the group admin-less.
export async function changeRole(req, res) {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Only admin can change roles' });
  const targetId = Number(req.params.userId);
  if (!Number.isInteger(targetId)) return res.status(400).json({ error: 'Invalid user id' });
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Role must be "admin" or "member"' });
  const { role } = parsed.data;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT gm.user_id, gm.role, u.name
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = $1 AND gm.status = 'active'
       FOR UPDATE OF gm`,
      [req.groupId]
    );
    const target = rows.find((m) => m.user_id === targetId);
    if (!target) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Member not found' });
    }
    if (target.role === role) {
      await client.query('ROLLBACK');
      return res.json({ ok: true, role });
    }
    if (role === 'member' && rows.filter((m) => m.role === 'admin').length <= 1) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'A group needs at least one admin. Make someone else admin first.' });
    }

    await client.query(
      `UPDATE group_members SET role = $3
       WHERE group_id = $1 AND user_id = $2 AND status = 'active'`,
      [req.groupId, targetId, role]
    );
    await logActivity(client, {
      groupId: req.groupId,
      actorId: req.userId,
      action: 'role_changed',
      details: { userId: targetId, name: target.name, role },
    });
    await client.query('COMMIT');
    emitGroup(req.groupId, 'members');
    res.json({ ok: true, role });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
}

export async function removeMember(req, res) {
  const targetId = Number(req.params.userId);
  if (!Number.isInteger(targetId)) return res.status(400).json({ error: 'Invalid user id' });
  const isSelf = targetId === req.userId;
  if (!isSelf && req.role !== 'admin') {
    return res.status(403).json({ error: 'Only admin can remove others' });
  }
  try {
    // 1. Balance must be zero.
    const nets = await computeNets(req.groupId);
    const target = nets.find((n) => n.userId === targetId);
    if (target && target.net !== 0) {
      return res.status(409).json({
        error: isSelf
          ? 'Settle up before leaving: you still have a balance in the group.'
          : 'Settle up first: this member still has a balance in the group.',
      });
    }

    // 2. No pending settlements involving this member.
    const pending = await pool.query(
      `SELECT 1 FROM settlements
       WHERE group_id = $1 AND status = 'pending' AND (from_user = $2 OR to_user = $2) LIMIT 1`,
      [req.groupId, targetId]
    );
    if (pending.rows[0]) {
      return res.status(409).json({ error: 'There is a pending payment involving this member. Confirm or reject it first.' });
    }

    // 3. Do not leave the group without an admin (unless this is the last member).
    const members = await pool.query(
      `SELECT user_id, role FROM group_members WHERE group_id = $1 AND status = 'active'`,
      [req.groupId]
    );
    const targetRow = members.rows.find((m) => m.user_id === targetId);
    const otherAdmins = members.rows.filter((m) => m.role === 'admin' && m.user_id !== targetId);
    if (targetRow?.role === 'admin' && otherAdmins.length === 0 && members.rows.length > 1) {
      return res.status(409).json({ error: 'You are the only admin. Make someone else admin first, or remove the other members.' });
    }

    const nameRow = await pool.query('SELECT name FROM users WHERE id = $1', [targetId]);

    const { rowCount } = await pool.query(
      `UPDATE group_members SET status = 'left'
       WHERE group_id = $1 AND user_id = $2 AND status = 'active'`,
      [req.groupId, targetId]
    );
    if (!rowCount) return res.status(404).json({ error: 'Member not found' });
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: isSelf ? 'member_left' : 'member_removed',
      details: { userId: targetId, name: nameRow.rows[0]?.name },
    });
    kickFromGroup(req.groupId, targetId);
    emitGroup(req.groupId, 'members');
    emitUser(targetId, 'groups');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}
// Permanently deletes a group with everything in it (members, expenses, settlements, comments, activity).
// Only an admin may do it, they must type the exact group name, and nothing may be owed or pending.
export async function deleteGroup(req, res) {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Only an admin can delete the group' });
  const parsed = deleteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Type the group name to confirm' });

  try {
    const group = await pool.query('SELECT name FROM groups WHERE id = $1', [req.groupId]);
    if (!group.rows[0]) return res.status(404).json({ error: 'Group not found' });
    if (parsed.data.confirmName.trim() !== group.rows[0].name) {
      return res.status(400).json({ error: 'The name does not match. Type the group name exactly.' });
    }

    clearNets(req.groupId); // make sure the balance check below is not served from a few-seconds-old cache
    const nets = await computeNets(req.groupId);
    if (nets.some((n) => n.net !== 0)) {
      return res.status(409).json({ error: 'Some members still owe or are owed money. Settle up before deleting the group.' });
    }
    const pending = await pool.query(
      `SELECT 1 FROM settlements WHERE group_id = $1 AND status = 'pending' LIMIT 1`,
      [req.groupId]
    );
    if (pending.rows[0]) {
      return res.status(409).json({ error: 'A payment is still waiting for confirmation. Resolve it before deleting the group.' });
    }

    const members = await pool.query(
      `SELECT user_id FROM group_members WHERE group_id = $1 AND status = 'active'`,
      [req.groupId]
    );
    // Everything that belongs to the group goes with it (ON DELETE CASCADE in the database).
    await pool.query('DELETE FROM groups WHERE id = $1', [req.groupId]);

    emitGroup(req.groupId, 'deleted'); // open group pages move back to the list
    dropGroupRoom(req.groupId);
    for (const m of members.rows) emitUser(m.user_id, 'groups');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}