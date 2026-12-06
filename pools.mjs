export const roles = ['farmer', 'buyer', 'transporter'];
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare' }).format(new Date());

function requireValue(allowed, message) {
  if (!allowed) throw Object.assign(new Error(message), { status: 400 });
}

export function updatePool(state, { type, id, data }, account) {
  state.pools ??= [];
  const isFarmer = account.role === 'farmer';
  const weight = () => {
    const value = Number(data.weight);
    requireValue(Number.isFinite(value) && value >= 0.01 && value <= 100000 && Number(value.toFixed(2)) === value, 'Enter a load between 0.01 and 100,000 kg.');
    return value;
  };
  const text = (value, max) => {
    requireValue(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max, 'Complete all pickup details.');
    return value.trim();
  };
  const load = () => ({ owner: account.id, farmer: account.name, goods: text(data.goods, 100), weight: weight() });
  if (type === 'pool-create') {
    requireValue(isFarmer, 'Only farmers can create a shared pickup.');
    requireValue(typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id), 'Invalid pickup reference.');
    if (state.pools.some((trip) => trip.id === id)) return;
    const origin = text(data.origin, 80);
    const destination = text(data.destination, 80);
    const date = text(data.date, 10);
    requireValue(origin.toLowerCase() !== destination.toLowerCase(), 'Choose different pickup and delivery locations.');
    requireValue(/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today(), 'Choose a pickup date from today onwards.');
    state.pools.unshift({ id, owner: account.id, origin, destination, date, loads: [load()] });
    return;
  }
  const trip = state.pools.find((item) => item.id === id);
  requireValue(trip, 'This pickup is no longer available.');
  if (type === 'pool-join') {
    requireValue(isFarmer && !trip.transporter && trip.date >= today(), 'Only farmers can join an open pickup.');
    requireValue(!trip.loads.some((item) => item.owner === account.id), 'You already have a load on this pickup.');
    trip.loads.push(load());
  } else if (type === 'pool-accept') {
    requireValue(account.role === 'transporter' && !trip.transporter && trip.date >= today(), 'Only one transporter can accept an open pickup.');
    const quote = Number(data.quote);
    requireValue(Number.isFinite(quote) && quote >= 0.01 && quote <= 100000 && Number(quote.toFixed(2)) === quote, 'Enter the total trip price in USD.');
    trip.transporter = { id: account.id, name: account.name };
    trip.quoteCents = Math.round(quote * 100);
  } else {
    requireValue(account.role === 'transporter' && trip.transporter?.id === account.id, 'Only the assigned transporter can update this pickup.');
    if (type === 'pool-collect') trip.collected = true;
    else if (type === 'pool-deliver' && trip.collected) trip.delivered = true;
    else requireValue(false, 'Mark the pickup collected before delivery.');
  }
}

export function splitFare(loads, totalCents) {
  const weight = loads.reduce((sum, load) => sum + Math.round(load.weight * 100), 0);
  const shares = loads.map((load, index) => {
    const weighted = totalCents * Math.round(load.weight * 100);
    return { index, cents: Math.floor(weighted / weight), remainder: weighted % weight };
  });
  const left = totalCents - shares.reduce((sum, share) => sum + share.cents, 0);
  for (const share of [...shares].sort((a, b) => b.remainder - a.remainder).slice(0, left)) share.cents++;
  return shares.map((share) => share.cents);
}
