import { getMemberRoleInfo } from '../../_utils/discord.js';
import { createSessionCookie } from '../../_utils/session.js';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  if (!code) return Response.redirect(`${url.origin}/?error=no_code`, 302);

  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${url.origin}/api/auth/callback`
    })
  });

  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) return Response.redirect(`${url.origin}/?error=token_failed`, 302);

  const userRes = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` }
  });
  const discordUser = await userRes.json();
  if (!discordUser.id) return Response.redirect(`${url.origin}/?error=user_failed`, 302);

  const roleInfo = await getMemberRoleInfo(discordUser.id, env);
  const fallbackAvatarIndex = discordUser.discriminator
    ? Number(discordUser.discriminator) % 5
    : 0;
  const avatarUrl = discordUser.avatar
    ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png`
    : `https://cdn.discordapp.com/embed/avatars/${Number.isFinite(fallbackAvatarIndex) ? fallbackAvatarIndex : 0}.png`;

  const sessionPayload = {
    id: discordUser.id,
    username: discordUser.global_name || discordUser.username,
    avatar: avatarUrl,
    ...roleInfo
  };

  const cookie = await createSessionCookie(sessionPayload, env.SESSION_SECRET);
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${url.origin}/`,
      'Set-Cookie': cookie
    }
  });
}
