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
    return Response.json({ error: 'Access denied.' }, { status: 403 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const { title, category, content, is_pinned, send_webhook } = payload;
  const allowedCategories = ['Announcement', 'Server Update', 'Event', 'Maintenance'];
  if (typeof title !== 'string' || typeof content !== 'string' ||
      !title.trim() || !content.trim()) {
    return Response.json({ error: 'Title and content are required.' }, { status: 400 });
  }
  if (title.trim().length > 200 || content.trim().length > 10000) {
    return Response.json({ error: 'Title or content exceeds the allowed length.' }, { status: 400 });
  }
  const safeCategory = allowedCategories.includes(category) ? category : 'Announcement';

  await env.DB.prepare(
    `INSERT INTO announcements (title, category, content, is_pinned, author_id, author_name, author_avatar, author_role, role_color)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      title.trim(),
      safeCategory,
      content.trim(),
      is_pinned ? 1 : 0,
      user.id,
      user.username,
      user.avatar,
      user.roleName,
      user.roleColor
    )
    .run();

  let webhookSent = false;
  let webhookError = null;
  if (send_webhook && !env.DISCORD_WEBHOOK_URL) {
    webhookError = 'not_configured';
    console.warn('[discord-webhook] Delivery requested, but DISCORD_WEBHOOK_URL is not configured.');
  } else if (send_webhook) {
    const origin = new URL(request.url).origin;
    try {
      const result = await sendDiscordWebhook(env.DISCORD_WEBHOOK_URL, {
        title,
        category: safeCategory,
        content,
        author_name: user.username,
        author_role: user.roleName
      }, origin);
      webhookSent = result.sent;
      webhookError = result.error;
      if (webhookError === 'invalid_configuration') {
        console.error('[discord-webhook] DISCORD_WEBHOOK_URL must be an HTTPS Discord webhook URL.');
      }
    } catch {
      webhookError = 'request_failed';
      console.error('[discord-webhook] Request failed before Discord confirmed delivery.');
    }
  }

  return Response.json({
    success: true,
    webhook_sent: webhookSent,
    webhook_error: webhookError
  });
}

export async function onRequestDelete({ request, env }) {
  const user = await verifySession(request, env.SESSION_SECRET);
  if (!user || !user.canPost) {
    return Response.json({ error: 'Access denied.' }, { status: 403 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (!/^[1-9]\d*$/.test(id || '')) {
    return Response.json({ error: 'Invalid announcement ID.' }, { status: 400 });
  }

  await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM reactions WHERE announcement_id = ?').bind(id).run();

  return Response.json({ success: true });
}
