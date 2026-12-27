import { verifySession } from '../_utils/session.js';
import { sendDiscordWebhook } from '../_utils/discord.js';

export async function onRequestGet({ request, env }) {
  const user = await verifySession(request, env.SESSION_SECRET);

  const { results: posts } = await env.DB.prepare(
    'SELECT * FROM announcements ORDER BY is_pinned DESC, created_at DESC LIMIT 50'
  ).all();

  const { results: reactionRows } = await env.DB.prepare(
    'SELECT announcement_id, emoji, COUNT(*) as count FROM reactions GROUP BY announcement_id, emoji'
  ).all();

  let userReactions = [];
  if (user) {
    const { results } = await env.DB.prepare(
      'SELECT announcement_id, emoji FROM reactions WHERE user_id = ?'
    ).bind(user.id).all();
    userReactions = results;
  }

  const enriched = posts.map(post => {
    const counts = { '🔥': 0, '👍': 0, '🎉': 0 };
    reactionRows
      .filter(r => r.announcement_id === post.id)
      .forEach(r => { counts[r.emoji] = r.count; });

    const reacted = userReactions
      .filter(r => r.announcement_id === post.id)
      .map(r => r.emoji);

    return { ...post, reactions: counts, userReacted: reacted };
  });

  return Response.json({ announcements: enriched });
}

export async function onRequestPost({ request, env }) {
  const user = await verifySession(request, env.SESSION_SECRET);
  if (!user || !user.canPost) {
    return Response.json({ error: 'Akses ditolak.' }, { status: 403 });
  }

  const { title, category, content, is_pinned, send_webhook } = await request.json();
  if (!title || !content) {
    return Response.json({ error: 'Judul dan isi wajib diisi!.' }, { status: 400 });
  }

  await env.DB.prepare(
    `INSERT INTO announcements (title, category, content, is_pinned, author_id, author_name, author_avatar, author_role, role_color)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      title.trim(),
      category || 'Announcement',
      content.trim(),
      is_pinned ? 1 : 0,
      user.id,
      user.username,
      user.avatar,
      user.roleName,
      user.roleColor
    )
    .run();

  if (send_webhook && env.DISCORD_WEBHOOK_URL) {
    const origin = new URL(request.url).origin;
    await sendDiscordWebhook(env.DISCORD_WEBHOOK_URL, {
      title,
      category: category || 'Announcement',
      content,
      author_name: user.username,
      author_role: user.roleName
    }, origin);
  }

  return Response.json({ success: true });
}

export async function onRequestDelete({ request, env }) {
  const user = await verifySession(request, env.SESSION_SECRET);
  if (!user || !user.canPost) {
    return Response.json({ error: 'Akses ditolak.' }, { status: 403 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (!id) return Response.json({ error: 'ID tidak valid.' }, { status: 400 });

  await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM reactions WHERE announcement_id = ?').bind(id).run();

  return Response.json({ success: true });
}
