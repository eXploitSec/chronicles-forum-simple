async function signData(data, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

export async function createSessionCookie(userPayload, secret) {
  const payloadStr = btoa(encodeURIComponent(JSON.stringify(userPayload)));
  const sig = await signData(payloadStr, secret);
  const token = `${payloadStr}.${sig}`;
  return `chron_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`;
}

export async function verifySession(request, secret) {
  const cookieHeader = request.headers.get('Cookie') || '';
  const match = cookieHeader.match(/chron_session=([^;]+)/);
  if (!match) return null;

  const [payloadStr, sig] = match[1].split('.');
  if (!payloadStr || !sig) return null;

  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const signature = Uint8Array.from(atob(sig), char => char.charCodeAt(0));
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      signature,
      enc.encode(payloadStr)
    );
    if (!valid) return null;

    return JSON.parse(decodeURIComponent(atob(payloadStr)));
  } catch {
    return null;
  }
}
