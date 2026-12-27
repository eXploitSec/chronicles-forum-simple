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
  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      embeds: [
        {
          title: `📢 ${post.title}`,
          description: post.content,
          color: 16436245,
          fields: [
            { name: 'Kategori', value: post.category, inline: true },
            { name: 'Oleh', value: `${post.author_name} (${post.author_role})`, inline: true }
          ],
          footer: { text: `Chronicles Roleplay • ${siteUrl}` },
          timestamp: new Date().toISOString()
        }
      ]
    })
  });
}
