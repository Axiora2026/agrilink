export async function connect() {
  const endpoint = new URL('./api/market', location.href);
  async function request(options) {
    const response = await fetch(endpoint, { cache: 'no-store', ...options });
    const isJson = response.headers.get('content-type')?.includes('application/json');
    if (!isJson && !options) return null;
    if (!isJson) throw new Error('The marketplace is temporarily unavailable.');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'The marketplace is temporarily unavailable.');
    return data;
  }
  const initial = await request();
  if (!initial) return null;
  return {
    initial,
    read: () => request(),
    send: (change) => request({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(change),
    }),
  };
}
