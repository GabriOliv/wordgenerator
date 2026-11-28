// # Generator: password rules, no DOM access

// ## WebCrypto available (needs a secure context)
export function available(): boolean {
  return !!(globalThis.crypto && globalThis.crypto.subtle);
}

// ## Keyword in NFC: "ç" typed as one code point or as "c" + combining cedilla gives the same password
export function nfc(keyword: string): string {
  return keyword.normalize("NFC");
}

// ## Hash input: version 0 is the bare keyword, 1-15 prefix the number
export function hashInput(keyword: string, version: number): string {
  return version === 0 ? nfc(keyword) : String(version) + nfc(keyword);
}

// ## Hash of the UTF-8 bytes of a text
export async function digest(algo: string, text: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(text);
  return new Uint8Array(await crypto.subtle.digest(algo, data));
}

// ## Bytes -> lowercase hex
export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// ## Bytes -> one character per byte; classes cycle lower, upper, digit, symbol
//    so any 4 consecutive characters hold all four classes
export const CLASSES = ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789", "!@#$%&*-_=+?"];

export function toSymbols(bytes: Uint8Array): string {
  return Array.from(bytes, (b, i) => {
    const chars = CLASSES[i % 4];
    return chars[b % chars.length];
  }).join("");
}

// ## First or last `size` characters of an output
export function slice(output: string, size: number, position: "first" | "last"): string {
  return position === "first" ? output.slice(0, size) : output.slice(output.length - size);
}

// ## Confirmation field state: empty confirmation is allowed
export function confirmState(keyword: string, confirm: string): "empty" | "match" | "mismatch" {
  if (confirm === "") return "empty";
  return nfc(confirm) === nfc(keyword) ? "match" : "mismatch";
}

// ## Both outputs for a keyword and version
export async function derive(
  keyword: string,
  version: number,
  symbols: boolean,
): Promise<{ sha256: string; sha512: string }> {
  const input = hashInput(keyword, version);
  const encode = symbols ? toSymbols : toHex;
  return {
    sha256: encode(await digest("SHA-256", input)),
    sha512: encode(await digest("SHA-512", input)),
  };
}
