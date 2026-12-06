export const samples = [
  { id: 'onions', produce: 'Red onions', quantity: 80, price: 0.85, location: 'Chiredzi', category: 'Vegetables', icon: '🧅', tint: '#f4e6ef' },
  { id: 'tomatoes', produce: 'Fresh tomatoes', quantity: 60, price: 0.75, location: 'Mutare', category: 'Vegetables', icon: '🍅', tint: '#f9e7dc' },
  { id: 'maize', produce: 'White maize', quantity: 250, price: 0.45, location: 'Checheche', category: 'Grains', icon: '🌽', tint: '#f5efd1' },
  { id: 'avocados', produce: 'Hass avocados', quantity: 45, price: 1.6, location: 'Chipinge', category: 'Fruit', icon: '🥑', tint: '#e4edce' },
  { id: 'beans', produce: 'Sugar beans', quantity: 120, price: 1.25, location: 'Masvingo', category: 'Grains', icon: '🫘', tint: '#f0e2d7' },
  { id: 'oranges', produce: 'Sweet oranges', quantity: 90, price: 0.9, location: 'Mazowe', category: 'Fruit', icon: '🍊', tint: '#faebcb' },
];

export const categories = ['Vegetables', 'Fruit', 'Grains', 'Other'];

export function categoryFor(item) {
  return item.category ?? samples.find((sample) => sample.id === item.id)?.category ?? 'Other';
}
