export async function connect() {
  const root = new URL('./api/', location.href);
  async function request(path, data) {
    const response = await fetch(new URL(path, root), {
      cache: 'no-store',
      ...(data === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      }),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      if (path === 'session') return null;
      throw new Error('The marketplace is temporarily unavailable.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'The marketplace is temporarily unavailable.');
    return result;
  }
  const session = await request('session');
  if (!session) return null;
  return {
    account: session.account,
    register: (data) => request('register', data),
    login: (data) => request('login', data),
    logout: () => request('logout', {}),
    read: () => request('market'),
    send: (change) => request('market', change),
  };
}
