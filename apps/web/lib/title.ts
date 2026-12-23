/** "The Robot Middle Manager" becomes two lines of roughly even length, without the article. */
export function titleLines(title: string): string[] {
  const words = title.replace(/^The /, "").split(" ");
  if (words.length < 2) return words;
  let best = [words.slice(0, 1).join(" "), words.slice(1).join(" ")];
  let gap = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const diff = Math.abs(pair[0]!.length - pair[1]!.length);
    if (diff < gap) {
      gap = diff;
      best = pair;
    }
  }
  return best;
}
