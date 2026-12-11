// db = pool ya transaction wala client, dono me .query hota hai
export async function logActivity(db, { groupId, actorId, action, details = {} }) {
  await db.query(
    'INSERT INTO activity_log (group_id, actor_id, action, details) VALUES ($1, $2, $3, $4)',
    [groupId, actorId, action, JSON.stringify(details)]
  );
}