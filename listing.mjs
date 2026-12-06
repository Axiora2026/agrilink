export function draftListing(note) {
  const quantity = note.match(/(\d+(?:\.\d+)?)\s*kg\b/i)?.[1] ?? '';
  const price = note.match(/(?:USD\s*|\$)(\d+(?:\.\d+)?)/i)?.[1] ?? '';
  const produce = [
    ['Tomatoes', /tomato(?:es)?|madomasi/i],
    ['Onions', /onions?|hanyanisi/i],
    ['Maize', /maize|chibage/i],
    ['Potatoes', /potato(?:es)?|mbatatisi/i],
  ].find(([, pattern]) => pattern.test(note))?.[0] ?? '';
  const location = note.match(/(?:\bin|\bat|\bku)\s+([\p{L}][\p{L} -]*?)(?=\s+(?:for|at|pa|ne|USD)\b|[,.!$]|$)/iu)?.[1]?.trim() ?? '';
  return { produce, quantity, price, location };
}
