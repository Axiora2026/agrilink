import { draftListing } from './listing.mjs';
import { samples, categories, categoryFor } from './samples.mjs';
import { connect } from './market.mjs';

const key = 'agrilink-demo-v1';
const preferencesKey = 'agrilink-preferences-v1';
let preferences = { saved: [], listings: [] };
try {
  preferences = JSON.parse(localStorage.getItem(preferencesKey)) ?? preferences;
} catch {}
let state;
let category = 'All produce';
let shared = null;
try {
  state = JSON.parse(localStorage.getItem(key)) ?? { listings: samples, enquiries: [] };
} catch {
  state = { listings: samples, enquiries: [] };
}
const $ = (selector) => document.querySelector(selector);
const dialog = $('#dialog');
const form = $('#form');
const fields = $('#fields');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
let submit;
let statusTimer;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, action) {
  const node = element('button', label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function announce(message) {
  $('#status').textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $('#status').textContent = ''; }, 4500);
}

async function save(message, change) {
  if (shared) {
    state = await shared.send(change);
    render();
    announce(message);
    return;
  }
  applyLocal(change);
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    message += ' Browser storage is unavailable; changes last until you reload.';
  }
  render();
  announce(message);
}

function applyLocal({ type, data, id }) {
  if (type === 'listing') state.listings.unshift(data);
  if (type === 'enquiry') state.enquiries.unshift(data);
  if (type === 'edit-listing') Object.assign(state.listings.find((item) => item.id === id), data);
  if (type === 'update') {
    const order = state.enquiries.find((entry) => entry.id === id);
    if (data.reply) (order.replies ??= []).push(data.reply);
    else Object.assign(order, data);
  }
}

function renderFilters() {
  $('#filters').replaceChildren(...['All produce', ...categories].map((label) => {
    const chip = button(label, () => {
      category = label;
      render();
      [...$('#filters').children].find((node) => node.textContent === label)?.focus();
    });
    chip.setAttribute('aria-pressed', String(label === category));
    return chip;
  }));
}

function storePreferences() {
  try {
    localStorage.setItem(preferencesKey, JSON.stringify(preferences));
  } catch {
    announce('Your changes will last until you reload.');
  }
}

function marketplaceCard(item) {
  const card = element('article', '', 'card');
  const crop = element('div', '', 'crop');
  const fallback = samples.find((sample) => sample.id === item.id);
  const symbol = element('span', fallback?.icon ?? '🌱');
  symbol.setAttribute('aria-hidden', 'true');
  crop.append(symbol);
  if (fallback) {
    crop.style.setProperty('--tint', fallback.tint);
    const photo = element('img');
    photo.alt = '';
    photo.loading = 'lazy';
    photo.src = fallback.id + '.webp';
    photo.addEventListener('error', () => photo.remove(), { once: true });
    crop.append(photo);
  }
  const saved = preferences.saved.includes(item.id);
  const saveButton = button(saved ? '♥ Saved' : '♡ Save', () => {
    preferences.saved = saved ? preferences.saved.filter((id) => id !== item.id) : [...preferences.saved, item.id];
    storePreferences();
    render();
    const replacement = [...document.querySelectorAll('.save-crop')].find((node) => node.dataset.item === item.id && node.getClientRects().length);
    replacement?.focus();
  });
  saveButton.className = 'save-crop';
  saveButton.dataset.item = item.id;
  saveButton.setAttribute('aria-label', (saved ? 'Unsave ' : 'Save ') + item.produce);
  saveButton.setAttribute('aria-pressed', String(saved));
  crop.append(saveButton);
  const body = element('div', '', 'card-body');
  const footer = element('div', '', 'card-footer');
  footer.append(element('div', money.format(item.price) + ' / kg', 'money'),
    button('View listing', () => details(item)));
  body.append(element('span', categoryFor(item), 'badge'), element('h3', item.produce),
    element('p', item.location + ' · ' + item.quantity + ' kg'), footer);
  card.append(crop, body);
  return card;
}

function summary(selector, metrics) {
  $(selector).replaceChildren(...metrics.map(([label, value]) => {
    const card = element('div', '', 'stat');
    card.append(element('span', label), element('strong', String(value)));
    return card;
  }));
}

function page() {
  const name = ['market', 'saved', 'activity', 'sell'].find((id) => location.hash === '#' + id) ?? 'market';
  $('#market-view').hidden = name !== 'market';
  document.querySelectorAll('.page').forEach((section) => { section.hidden = section.id !== name; });
  document.querySelectorAll('[data-page]').forEach((link) => {
    if (link.dataset.page === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function render() {
  const query = $('#search').value.trim().toLowerCase();
  const locationSelect = $('#location-filter');
  const locationValue = locationSelect.value;
  const locations = [...new Set(state.listings.map((item) => item.location))].sort((a, b) => a.localeCompare(b));
  locationSelect.replaceChildren(new Option('All locations', ''), ...locations.map((name) => new Option(name, name)));
  locationSelect.value = locations.includes(locationValue) ? locationValue : '';
  const cards = state.listings.filter((item) =>
    (category === 'All produce' || categoryFor(item) === category) &&
    (!locationSelect.value || item.location === locationSelect.value) &&
    [item.produce, item.location, categoryFor(item)].join(' ').toLowerCase().includes(query));
  const sort = $('#sort').value;
  if (sort === 'low') cards.sort((a, b) => a.price - b.price);
  if (sort === 'high') cards.sort((a, b) => b.price - a.price);
  if (sort === 'stock') cards.sort((a, b) => b.quantity - a.quantity);
  renderFilters();
  $('#results').textContent = cards.length + (cards.length === 1 ? ' listing' : ' listings');
  $('#cards').replaceChildren(...cards.map(marketplaceCard));
  if (!cards.length) {
    const empty = element('div', '', 'empty');
    empty.append(element('p', 'No produce matches these filters.'), button('Clear filters', () => {
      category = 'All produce';
      $('#search').value = '';
      locationSelect.value = '';
      render();
      $('#search').focus();
    }));
    $('#cards').append(empty);
  }
  const saved = state.listings.filter((item) => preferences.saved.includes(item.id));
  $('#saved-cards').replaceChildren(...saved.map(marketplaceCard));
  if (!saved.length) $('#saved-cards').append(element('p', 'Save produce from the marketplace to see it here.', 'empty'));

  const owned = state.listings.filter((item) => preferences.listings.includes(item.id) || (!shared && !samples.some((sample) => sample.id === item.id)));
  const ownedIds = new Set(owned.map((listing) => listing.id));
  summary('#seller-summary', [['Listings', owned.length], ['Stock listed (kg)', Number(owned.reduce((total, listing) => total + listing.quantity, 0).toFixed(2))], ['Buyer enquiries', state.enquiries.filter((entry) => ownedIds.has(entry.listingId)).length]]);
  $('#seller-list').replaceChildren(...owned.map((item) => {
    const entry = element('article', '', 'entry');
    const enquiries = state.enquiries.filter((order) => order.listingId === item.id);
    entry.append(element('h3', item.produce), element('p', item.location + ' · ' + item.quantity + ' kg · ' + money.format(item.price) + ' / kg · ' + enquiries.length + ' enquiries'));
    const actions = element('div', '', 'actions');
    actions.append(button('Update stock and price', () => editListing(item)));
    if (enquiries.length) {
      const link = element('a', 'View orders', 'button secondary');
      link.href = '#activity';
      actions.append(link);
    }
    entry.append(actions);
    return entry;
  }));
  if (!owned.length) $('#seller-list').append(element('p', 'List your first harvest to manage it here.', 'empty'));

  $('#count').textContent = state.enquiries.length ? '(' + state.enquiries.length + ')' : '';
  const completed = state.enquiries.filter((entry) => entry.delivered).length;
  summary('#order-summary', [['All orders', state.enquiries.length], ['Open orders', state.enquiries.length - completed], ['Delivered', completed]]);
  const orderFilter = $('#order-filter').value;
  const orders = state.enquiries.filter((entry) => orderFilter === 'all' || (orderFilter === 'delivered' ? entry.delivered : !entry.delivered));
  $('#feed').replaceChildren(...orders.map((entry) => {
    const listing = state.listings.find((item) => item.id === entry.listingId);
    const card = element('article', '', 'entry');
    const stage = entry.delivered ? 'Delivered' : entry.collected ? 'In transit' : entry.accepted ? 'Pickup accepted' : entry.destination ? 'Pickup requested' : 'Buyer enquiry';
    const heading = element('div', '', 'entry-head');
    heading.append(element('h3', listing.produce), element('span', stage, 'badge'));
    card.append(heading, element('p', entry.buyer + ' requested ' + entry.quantity + ' kg. ' + (entry.message ?? '')));
    if (entry.destination) {
      const route = element('div', '', 'route');
      for (const [label, value] of [['Pickup · ' + entry.date, listing.location], ['Delivery destination', entry.destination]]) {
        const point = element('div');
        point.append(element('span', label), element('strong', value));
        route.append(point);
      }
      card.append(route);
    }
    if (entry.accepted) card.append(element('p', 'Transporter: ' + entry.accepted, 'details'));
    const actions = element('div', '', 'actions');
    if (!entry.delivered) {
      if (entry.collected) actions.append(button('Mark delivered', () => progress(entry, 'delivered')));
      else if (entry.accepted) actions.append(button('Mark collected', () => progress(entry, 'collected')));
      else if (entry.destination) actions.append(button('Accept as transporter', () => accept(entry)));
      else actions.append(button('Request pickup', () => pickup(entry)));
    }
    if (entry.replies?.length) {
      const thread = element('ul', '', 'thread');
      for (const reply of entry.replies) {
        const message = element('li');
        message.append(element('strong', reply.author), element('p', reply.text));
        thread.append(message);
      }
      card.append(thread);
    }
    actions.append(button('Add reply', () => reply(entry)));
    card.append(actions);
    return card;
  }));
  if (!orders.length) $('#feed').append(element('p', 'No orders match this view.', 'empty'));
}

function open(title, label, action) {
  fields.replaceChildren();
  $('#form-error').textContent = '';
  $('#dialog-title').textContent = title;
  $('#submit').textContent = label;
  $('#submit').disabled = false;
  submit = action;
}

function field(name, label, options = {}) {
  const wrapper = element('label', label);
  const input = document.createElement(options.multiline ? 'textarea' : 'input');
  const { multiline, ...attributes } = options;
  Object.assign(input, { name, required: true }, attributes);
  wrapper.append(input);
  fields.append(wrapper);
  return input;
}

function selectCategory() {
  const wrapper = element('label', 'Category');
  const select = document.createElement('select');
  select.name = 'category';
  for (const name of categories) select.append(new Option(name, name));
  wrapper.append(select);
  fields.append(wrapper);
}

function listProduce() {
  open('List your harvest', 'Publish listing', async (data) => {
    $('#search').value = '';
    category = 'All produce';
    const id = crypto.randomUUID();
    const { note, ...listing } = data;
    await save('Produce listing published.', { type: 'listing', data: { ...listing,
      id, quantity: Number(data.quantity), price: Number(data.price) } });
    preferences.listings.push(id);
    storePreferences();
    render();
    location.hash = 'sell';
  });
  const note = field('note', 'Draft from a short note (optional)', {
    multiline: true, required: false, maxLength: 240, placeholder: '80 kg hanyanisi ku Chiredzi for $0.85/kg',
  });
  fields.append(button('Fill listing from note', () => {
    const draft = draftListing(note.value);
    for (const [name, value] of Object.entries(draft)) {
      if (value) form.elements.namedItem(name).value = value;
    }
    if (draft.produce) form.elements.namedItem('category').value = draft.produce === 'Maize' ? 'Grains' : 'Vegetables';
    $('#form-error').textContent = Object.values(draft).some(Boolean)
      ? 'Review the suggested fields before publishing.' : 'Add a crop, weight in kg, location or USD price to your note.';
  }));
  field('produce', 'Produce', { maxLength: 70 });
  field('seller', 'Grower or farm name', { maxLength: 70, required: false });
  field('description', 'Listing details', { multiline: true, maxLength: 400, required: false });
  selectCategory();
  field('location', 'Pickup location', { maxLength: 80 });
  field('quantity', 'Quantity (kg)', { type: 'number', min: '0.01', max: '1000000', step: '0.01' });
  field('price', 'Price per kg (USD)', { type: 'number', min: '0.01', max: '1000000', step: '0.01' });
  dialog.showModal();
}

function editListing(item) {
  open('Update ' + item.produce, 'Save changes', async (data) => {
    await save('Listing updated.', { type: 'edit-listing', id: item.id, data: {
      price: Number(data.price), quantity: Number(data.quantity),
    } });
  });
  field('quantity', 'Quantity (kg)', { value: item.quantity, type: 'number', min: '0', max: '1000000', step: '0.01' });
  field('price', 'Price per kg (USD)', { value: item.price, type: 'number', min: '0.01', max: '1000000', step: '0.01' });
  dialog.showModal();
}

function details(item) {
  open(item.produce, 'Enquire about this listing', () => () => enquire(item));
  fields.append(element('span', categoryFor(item), 'badge'),
    element('p', item.location + ' · ' + item.quantity + ' kg available'),
    element('p', money.format(item.price) + ' / kg', 'money'));
  if (item.seller) fields.append(element('p', 'Grower · ' + item.seller));
  if (item.description) fields.append(element('p', item.description));
  $('#submit').disabled = item.quantity <= 0;
  if (item.quantity <= 0) $('#submit').textContent = 'Out of stock';
  dialog.showModal();
}

function enquire(item) {
  open('Enquire about ' + item.produce, 'Send enquiry', async (data) => {
    await save('Buyer enquiry sent.', { type: 'enquiry', data: { ...data, id: crypto.randomUUID(),
      listingId: item.id, quantity: Number(data.quantity) } });
    location.hash = 'activity';
  });
  field('buyer', 'Buyer name', { maxLength: 70 });
  const quantity = field('quantity', 'Requested quantity (kg)', { type: 'number', min: '0.01', max: String(item.quantity), step: '0.01' });
  const estimate = element('p', 'Enter a quantity to estimate the produce subtotal.', 'details');
  estimate.setAttribute('aria-live', 'polite');
  quantity.addEventListener('input', () => {
    estimate.textContent = quantity.valueAsNumber > 0
      ? 'Estimated produce subtotal · ' + money.format(quantity.valueAsNumber * item.price)
      : 'Enter a quantity to estimate the produce subtotal.';
  });
  fields.append(estimate);
  field('message', 'Message', { multiline: true, required: false, maxLength: 300 });
  dialog.showModal();
}

function pickup(entry) {
  open('Request a pickup', 'Request pickup', async (data) => {
    await save('Pickup requested.', { type: 'update', id: entry.id, data });
  });
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare' }).format(new Date());
  field('destination', 'Delivery destination', { maxLength: 100 });
  field('date', 'Pickup date', { type: 'date', min: today });
  dialog.showModal();
}

function accept(entry) {
  open('Accept this pickup', 'Confirm acceptance', async (data) => {
    await save('Pickup accepted by ' + data.transporter + '.', {
      type: 'update', id: entry.id, data: { accepted: data.transporter },
    });
  });
  field('transporter', 'Transporter name', { maxLength: 70 });
  dialog.showModal();
}

function reply(entry) {
  open('Reply about this order', 'Send reply', async (data) => {
    await save('Reply added.', {
      type: 'update', id: entry.id, data: { reply: { ...data, id: crypto.randomUUID() } },
    });
  });
  field('author', 'Your name', { maxLength: 70 });
  field('text', 'Reply', { multiline: true, maxLength: 500 });
  dialog.showModal();
}

async function progress(entry, stage) {
  try {
    await save(stage === 'delivered' ? 'Delivery completed.' : 'Produce is in transit.', {
      type: 'update', id: entry.id, data: { [stage]: true },
    });
  } catch (error) {
    announce(error.message);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
  if ([...form.elements].some((input) => input.required && !data[input.name])) {
    $('#form-error').textContent = 'Fill in all required fields.';
    return;
  }
  $('#submit').disabled = true;
  let next;
  try {
    next = await submit(data);
    dialog.close();
  } catch (error) {
    $('#form-error').textContent = error.message;
  } finally {
    $('#submit').disabled = false;
  }
  next?.();
});
$('#close').addEventListener('click', () => dialog.close());
$('#search').addEventListener('input', render);
for (const selector of ['#sort', '#location-filter', '#order-filter']) $(selector).addEventListener('change', render);
$('#hero-search').addEventListener('submit', (event) => {
  event.preventDefault();
  category = 'All produce';
  $('#location-filter').value = '';
  $('#search').value = $('#hero-query').value;
  render();
  $('#market').scrollIntoView();
  $('#search').focus({ preventScroll: true });
});
window.addEventListener('hashchange', page);
page();
document.querySelectorAll('[data-list]').forEach((node) => node.addEventListener('click', listProduce));
state.enquiries.forEach((entry) => { entry.id ??= crypto.randomUUID(); });
for (const item of samples) {
  if (!state.listings.some((listing) => listing.id === item.id)) state.listings.push(item);
}
try {
  shared = await connect();
  if (shared) {
    state = shared.initial;
    $('.notice').textContent = 'Shared marketplace · Orders and listings sync across devices.';
    setInterval(async () => {
      if (dialog.open || document.hidden) return;
      const updated = await shared.read().catch(() => null);
      if (updated && JSON.stringify(updated) !== JSON.stringify(state)) {
        state = updated;
        render();
      }
    }, 8000);
  }
} catch (error) {
  announce(error.message);
}
render();
