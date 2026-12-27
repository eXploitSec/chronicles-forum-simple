import { verifySession } from '../../_utils/session.js';

export async function onRequestGet({ request, env }) {
  const user = await verifySession(request, env.SESSION_SECRET);
  return Response.json({ user: user || null });
}
