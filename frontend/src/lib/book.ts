/** Every Cambridge book has a cover colour of its own, the same in the light and the dark theme.
    The golden angle keeps books that stand side by side far apart, however many there are. */
export function cover(book: number): { l: number; c: number; h: number } {
  return { l: book % 2 ? 0.43 : 0.5, c: 0.115, h: Math.round((book * 137.508 + 20) % 360) };
}
export const coverStyle = (book: number) => {
  const { l, c, h } = cover(book);
  return { "--book": `oklch(${l} ${c} ${h})` } as React.CSSProperties;
};
