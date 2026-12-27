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
  if (!webhookUrl) return;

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

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    return false;
  }

  return true;
}
