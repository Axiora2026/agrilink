import { draftListing } from './listing.mjs';

const key = 'agrilink-demo-v1';
const samples = [
  { id: 'onions', produce: 'Red onions', quantity: 80, price: 0.85, location: 'Chiredzi', icon: '🧅', tint: '#f4e6ef' },
  { id: 'tomatoes', produce: 'Fresh tomatoes', quantity: 60, price: 0.75, location: 'Mutare', icon: '🍅', tint: '#f9e7dc' },
  { id: 'maize', produce: 'White maize', quantity: 250, price: 0.45, location: 'Checheche', icon: '🌽', tint: '#f5efd1' },
];
let state;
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

function save(message) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    message += ' Browser storage is unavailable; changes last until you reload.';
  }
  render();
  announce(message);
}

function render() {
  const query = $('#search').value.trim().toLowerCase();
  const cards = state.listings.filter((item) => (item.produce + ' ' + item.location).toLowerCase().includes(query));
  $('#cards').replaceChildren(...cards.map((item) => {
    const card = element('article', '', 'card');
    const crop = element('div', item.icon ?? '🌱', 'crop');
    crop.setAttribute('aria-hidden', 'true');
    if (item.tint) crop.style.setProperty('--tint', item.tint);
    card.append(crop, element('h3', item.produce),
      element('p', item.location + ' · ' + item.quantity + ' kg available'),
      element('div', money.format(item.price) + ' / kg', 'money'),
      button('Enquire', () => enquire(item)));
    return card;
  }));
  if (!cards.length) $('#cards').append(element('p', 'No matching produce.', 'empty'));

  $('#count').textContent = state.enquiries.length ? '(' + state.enquiries.length + ')' : '';
  $('#feed').replaceChildren(...state.enquiries.map((entry) => {
    const listing = state.listings.find((item) => item.id === entry.listingId);
    const card = element('article', '', 'entry');
    const stage = entry.accepted ? 'Pickup accepted' : entry.destination ? 'Pickup requested' : 'Buyer enquiry';
    card.append(element('h3', listing.produce + ' · ' + stage),
      element('p', entry.buyer + ' requested ' + entry.quantity + ' kg. ' + entry.message));
    if (entry.destination) {
      card.append(element('p', listing.location + ' → ' + entry.destination + ' · ' + entry.date));
    }
    if (entry.accepted) card.append(element('p', 'Transporter: ' + entry.accepted));
    else if (entry.destination) card.append(button('Accept as transporter', () => accept(entry)));
    else card.append(button('Request pickup', () => pickup(entry)));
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

function listProduce() {
  open('List your harvest', 'Publish listing', (data) => {
    state.listings.unshift({ id: crypto.randomUUID(), produce: data.produce, location: data.location,
      quantity: Number(data.quantity), price: Number(data.price) });
    $('#search').value = '';
    save('Your produce listing is live in this demo.');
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
    $('#form-error').textContent = Object.values(draft).some(Boolean)
      ? 'Review the suggested fields before publishing.' : 'Add a crop, weight in kg, location or USD price to your note.';
  }));
  field('produce', 'Produce', { maxLength: 70 });
  field('location', 'Pickup location', { maxLength: 80 });
  field('quantity', 'Quantity (kg)', { type: 'number', min: '0.01', max: '1000000', step: '0.01' });
  field('price', 'Price per kg (USD)', { type: 'number', min: '0.01', max: '1000000', step: '0.01' });
  dialog.showModal();
}

function enquire(item) {
  open('Enquire about ' + item.produce, 'Send enquiry', (data) => {
    state.enquiries.unshift({ listingId: item.id, buyer: data.buyer, quantity: Number(data.quantity), message: data.message });
    save('Buyer enquiry added.');
    location.hash = 'activity';
  });
  field('buyer', 'Buyer name', { maxLength: 70 });
  field('quantity', 'Requested quantity (kg)', { type: 'number', min: '0.01', max: String(item.quantity), step: '0.01' });
  field('message', 'Message', { multiline: true, required: false, maxLength: 300 });
  dialog.showModal();
}

function pickup(entry) {
  open('Request a pickup', 'Request pickup', (data) => {
    Object.assign(entry, { destination: data.destination, date: data.date });
    save('Pickup request added.');
  });
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare' }).format(new Date());
  field('destination', 'Delivery destination', { maxLength: 100 });
  field('date', 'Pickup date', { type: 'date', min: today });
  dialog.showModal();
}

function accept(entry) {
  open('Accept this pickup', 'Confirm acceptance', (data) => {
    entry.accepted = data.transporter;
    save('Pickup accepted by ' + data.transporter + '.');
  });
  field('transporter', 'Transporter name', { maxLength: 70 });
  dialog.showModal();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
  if ([...form.elements].some((input) => input.required && !data[input.name])) {
    $('#form-error').textContent = 'Fill in all required fields.';
    return;
  }
  submit(data);
  dialog.close();
});
$('#close').addEventListener('click', () => dialog.close());
$('#search').addEventListener('input', render);
document.querySelector('[data-list]').addEventListener('click', listProduce);
render();
