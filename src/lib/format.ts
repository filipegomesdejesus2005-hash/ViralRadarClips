const compactFormatter = new Intl.NumberFormat('pt-BR', {
  notation: 'compact',
  maximumFractionDigits: 1
});

/** Formata números no estilo Twitch/Kick: 950, 12,3 mil, 1,2 mi */
export function formatCompactNumber(value: number | null | undefined): string {
  const n = Number(value || 0);
  if (n < 1000) return n.toLocaleString('pt-BR');
  return compactFormatter.format(n);
}
