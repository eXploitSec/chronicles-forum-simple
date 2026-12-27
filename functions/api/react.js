import { verifySession } from '../_utils/session.js';

export async function onRequestPost({ request, env }) {
  const user = await verifySession(request, env.SESSION_SECRET);
  if (!user) {
    return Response.json({ error: 'Connect Discord before reacting.' }, { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const { announcement_id, emoji } = payload;
  const allowed = ['🔥', '👍', '🎉'];
  if (!/^[1-9]\d*$/.test(String(announcement_id || '')) || !allowed.includes(emoji)) {
    return Response.json({ error: 'Invalid reaction.' }, { status: 400 });
  }

  const existing = await env.DB.prepare(
    'SELECT id FROM reactions WHERE announcement_id = ? AND user_id = ? AND emoji = ?'
  ).bind(announcement_id, user.id, emoji).first();

  if (existing) {
    await env.DB.prepare('DELETE FROM reactions WHERE id = ?').bind(existing.id).run();
  } else {
    await env.DB.prepare(
      'INSERT INTO reactions (announcement_id, user_id, emoji) VALUES (?, ?, ?)'
    ).bind(announcement_id, user.id, emoji).run();
  }

  return Response.json({ success: true });
}
