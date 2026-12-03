const TOKEN_KEY = 'ieh_admin_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function api(path, { method = 'GET', data } = {}) {
  const token = getToken();
  const res = await fetch(path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });

  let body = null;
  try {
    body = await res.json();
  } catch (e) {}

  if (!res.ok) {
    const message = body && body.message;
    throw new Error(
      Array.isArray(message) ? message.join('；') : message || `请求失败（${res.status}）`,
    );
  }
  return body;
}
