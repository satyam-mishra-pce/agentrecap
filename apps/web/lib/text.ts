/** Archetypes are names and keep their capitals. Everything else reads as a sentence. */
export function sentence(text: string): string {
  return text
    .split(" ")
    .map((word, i) => {
      if (/^[A-Z0-9]{2,}$/.test(word.replace(/[^A-Za-z0-9]/g, ""))) return word;
      return i === 0 ? word.charAt(0) + word.slice(1).toLowerCase() : word.toLowerCase();
    })
    .join(" ");
}

export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}
