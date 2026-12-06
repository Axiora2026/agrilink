import { draftListing } from './listing.mjs';

const key = 'agrilink-demo-v1';
import { samples, categories, categoryFor } from './samples.mjs';
import { connect } from './market.mjs';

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

function render() {
  const query = $('#search').value.trim().toLowerCase();
  const cards = state.listings.filter((item) =>
    (category === 'All produce' || categoryFor(item) === category) &&
    [item.produce, item.location, categoryFor(item)].join(' ').toLowerCase().includes(query));
  renderFilters();
  $('#results').textContent = cards.length + (cards.length === 1 ? ' listing' : ' listings');
  $('#cards').replaceChildren(...cards.map((item) => {
    const card = element('article', '', 'card');
    const crop = element('div', item.icon ?? '🌱', 'crop');
    crop.setAttribute('aria-hidden', 'true');
    if (item.tint) crop.style.setProperty('--tint', item.tint);
    const body = element('div', '', 'card-body');
    const footer = element('div', '', 'card-footer');
    footer.append(element('div', money.format(item.price) + ' / kg', 'money'),
      button('Enquire', () => enquire(item)));
    body.append(element('h3', item.produce),
      element('p', item.location + ' · ' + item.quantity + ' kg available'), footer);
    card.append(crop, body);
    return card;
  }));
  if (!cards.length) $('#cards').append(element('p', 'No matching produce.', 'empty'));

  $('#count').textContent = state.enquiries.length ? '(' + state.enquiries.length + ')' : '';
  $('#feed').replaceChildren(...state.enquiries.map((entry) => {
    const listing = state.listings.find((item) => item.id === entry.listingId);
    const card = element('article', '', 'entry');
    const stage = entry.delivered ? 'Delivered' : entry.collected ? 'In transit' : entry.accepted ? 'Pickup accepted' : entry.destination ? 'Pickup requested' : 'Buyer enquiry';
    card.append(element('h3', listing.produce + ' · ' + stage),
      element('p', entry.buyer + ' requested ' + entry.quantity + ' kg. ' + entry.message));
    if (entry.destination) {
      card.append(element('p', listing.location + ' → ' + entry.destination + ' · ' + entry.date));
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
  if (!state.enquiries.length) $('#feed').append(element('p', 'Buyer enquiries and pickup updates will appear here.', 'empty'));
}

function open(title, label, action) {
  fields.replaceChildren();
  $('#form-error').textContent = '';
  $('#dialog-title').textContent = title;
  $('#submit').textContent = label;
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
    await save('Produce listing published.', { type: 'listing', data: { ...data,
      id: crypto.randomUUID(), quantity: Number(data.quantity), price: Number(data.price) } });
    location.hash = 'market';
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
  selectCategory();
  field('location', 'Pickup location', { maxLength: 80 });
  field('quantity', 'Quantity (kg)', { type: 'number', min: '0.01', max: '1000000', step: '0.01' });
  field('price', 'Price per kg (USD)', { type: 'number', min: '0.01', max: '1000000', step: '0.01' });
  dialog.showModal();
}

function enquire(item) {
  open('Enquire about ' + item.produce, 'Send enquiry', async (data) => {
    await save('Buyer enquiry sent.', { type: 'enquiry', data: { ...data, id: crypto.randomUUID(),
      listingId: item.id, quantity: Number(data.quantity) } });
    location.hash = 'activity';
  });
  field('buyer', 'Buyer name', { maxLength: 70 });
  field('quantity', 'Requested quantity (kg)', { type: 'number', min: '0.01', max: String(item.quantity), step: '0.01' });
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
  try {
    await submit(data);
    dialog.close();
  } catch (error) {
    $('#form-error').textContent = error.message;
  } finally {
    $('#submit').disabled = false;
  }
});
$('#close').addEventListener('click', () => dialog.close());
$('#search').addEventListener('input', render);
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
