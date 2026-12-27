export async function getMemberRoleInfo(userId, env) {
  const url = `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members/${userId}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }
  });

  if (!res.ok) {
    return { roleName: 'Chronicles Citizen', roleColor: '#a1a1aa', canPost: false };
  }

  const member = await res.json();
  const roles = member.roles || [];

  if (env.ROLE_FOUNDER_ID && roles.includes(env.ROLE_FOUNDER_ID)) {
    return { roleName: 'Founder of Chronicles', roleColor: '#facc15', canPost: true };
  }
  if (env.ROLE_ADMIN_ID && roles.includes(env.ROLE_ADMIN_ID)) {
    return { roleName: 'Management / Admin', roleColor: '#ef4444', canPost: true };
  }
  if (env.ROLE_STAFF_ID && roles.includes(env.ROLE_STAFF_ID)) {
    return { roleName: 'Staff Team', roleColor: '#38bdf8', canPost: true };
  }

  return { roleName: 'Chronicles Citizen', roleColor: '#a1a1aa', canPost: false };
}

export async function sendDiscordWebhook(webhookUrl, post, siteUrl) {
  let endpoint;
  try {
    endpoint = new URL(webhookUrl);
  } catch {
    return { sent: false, error: 'invalid_configuration' };
  }

  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    !['discord.com', 'discordapp.com'].includes(endpoint.hostname) ||
    !/^\/api\/webhooks\/\d+\/[^/]+\/?$/.test(endpoint.pathname)
  ) {
    return { sent: false, error: 'invalid_configuration' };
  }

  endpoint.searchParams.set('wait', 'true');

  const truncate = (value, maxLength) => {
    const text = String(value || '').replace(/\r\n?/g, '\n').trim();
    return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1).trimEnd()}…`;
  };

  const title = truncate(post.title, 250) || 'Announcement';
  const category = truncate(post.category, 80) || 'Announcement';
  const content = truncate(post.content, 3500) || 'No additional details provided.';
  const author = truncate(post.author_name, 100) || 'Chronicles Roleplay';
  const role = truncate(post.author_role, 100) || 'Staff';
  const portalUrl = truncate(siteUrl, 500);

  const payload = {
    username: 'Chronicles Roleplay',
    flags: 1 << 15,
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 17,
        accent_color: 16436245,
        components: [
          {
            type: 10,
            content: `## ${title}`
          },
          {
            type: 10,
            content: `**${category}**  •  Posted by ${author} — ${role}`
          },
          {
            type: 14,
            divider: true,
            spacing: 1
          },
          {
            type: 10,
            content
          },
          {
            type: 14,
            divider: true,
            spacing: 1
          },
          {
            type: 10,
            content: portalUrl
              ? `-# Chronicles Roleplay • [Visit the portal](${portalUrl})`
              : '-# Chronicles Roleplay'
          }
        ]
      }
    ]
  };

  let response;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });

    if (response.status !== 429 || attempt > 0) break;

    const retryBody = await response.clone().json().catch(() => null);
    const retryAfter = Number(response.headers.get('Retry-After') || retryBody?.retry_after || 1);
    if (!Number.isFinite(retryAfter) || retryAfter <= 0 || retryAfter > 5) break;
    await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const errorFields = [];
    const collectErrorFields = (errors, path = '') => {
      if (!errors || typeof errors !== 'object') return;
      if (Array.isArray(errors._errors)) {
        errorFields.push({
          path,
          codes: errors._errors.map(error => error.code).filter(Boolean).slice(0, 5)
        });
        return;
      }
      for (const [key, value] of Object.entries(errors)) {
        collectErrorFields(value, path ? `${path}.${key}` : key);
      }
    };
    collectErrorFields(errorBody?.errors);
    console.error('[discord-webhook] Discord rejected the message.', {
      status: response.status,
      code: errorBody?.code || null,
      message: String(errorBody?.message || 'No error message returned.').slice(0, 300),
      errorFields: errorFields.slice(0, 20)
    });
    return { sent: false, error: 'discord_rejected' };
  }

  return { sent: true, error: null };
}
