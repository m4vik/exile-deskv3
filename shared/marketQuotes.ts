export function marketQuoteForQuantity(text: string, quantity: number, side: 'buy' | 'sell') {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return null;
  const rows = text.trim().split(/\r?\n/).filter(line => line.trim()).map(line => {
    const parts = /^\s*(\d+(?:[.,]\d+)?)\s*[:：]\s*(\d+(?:[.,]\d+)?)\s+(\d+)\s*$/.exec(line);
    if (!parts) return null;
    const [, currency, items, stock] = parts.map(value => value.replace(',', '.'));
    const price = Number(currency) / Number(items);
    const volume = Number(stock);
    return Number.isFinite(price) && price > 0 && Number.isSafeInteger(volume) && volume > 0 ? {price, volume} : null;
  });
  if (!rows.length || rows.some(row => row === null)) return null;
  const levels = rows.filter(row => row !== null).sort((a,b) => side === 'buy' ? a.price - b.price : b.price - a.price);
  let filled = 0;
  let total = 0;
  for (const {price, volume} of levels) {
    const units = Math.min(quantity - filled, volume);
    filled += units;
    total += units * price;
    if (filled === quantity) break;
  }
  return Number.isFinite(total) ? {price: total / filled, filled, total} : null;
}
