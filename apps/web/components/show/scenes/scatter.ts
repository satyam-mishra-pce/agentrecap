/** A steady stand-in for chance, -1 to 1. The same input always lands in the same place, on the server too. */
export function scatter(i: number, salt = 0): number {
  const s = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}
