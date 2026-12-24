const IBAN_CANDIDATE_RE = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/gi;
const MAX_SCAN_CHARS = 8_000;

function compactIban(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

function ibanChecksumValid(compact: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return false;
  if (compact.length < 15 || compact.length > 34) return false;
  const rearranged = `${compact.slice(4)}${compact.slice(0, 4)}`;
  let remainder = 0;
  for (const char of rearranged) {
    const expanded =
      char >= "A" && char <= "Z" ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of expanded) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

function candidateContainsValidIban(candidate: string): boolean {
  const compact = compactIban(candidate);
  const max = Math.min(34, compact.length);
  for (let length = max; length >= 15; length -= 1) {
    if (ibanChecksumValid(compact.slice(0, length))) return true;
  }
  return false;
}

/** ISO 13616 IBAN-shaped values with a valid MOD-97 checksum. */
export function valueContainsIban(value: string): boolean {
  const sample = value.length > MAX_SCAN_CHARS ? value.slice(0, MAX_SCAN_CHARS) : value;
  IBAN_CANDIDATE_RE.lastIndex = 0;
  for (const match of sample.matchAll(IBAN_CANDIDATE_RE)) {
    if (candidateContainsValidIban(match[0] ?? "")) return true;
  }
  return false;
}

const WINDOWS_HOME_RE = /(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`]+/i;
const UNIX_HOME_RE = /(?:^|[^A-Za-z0-9._-])\/(?:Users|home)\/[^/\s"'`]+/;

/** Windows or Unix private home-directory paths. Public relative paths stay unmatched. */
export function valueContainsPrivateHomePath(value: string): boolean {
  const sample = value.length > MAX_SCAN_CHARS ? value.slice(0, MAX_SCAN_CHARS) : value;
  const trimmed = sample.trim();
  if (/^[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`]+/i.test(trimmed)) return true;
  if (/^\/(?:Users|home)\/[^/\s"'`]+/.test(trimmed)) return true;
  return WINDOWS_HOME_RE.test(sample) || UNIX_HOME_RE.test(sample);
}
