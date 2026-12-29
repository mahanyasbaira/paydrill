/** Builds the W address a payment used from the two things inside it, so the page can show them apart. */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** The version byte that makes the text start with W. */
const VERSION = 22 << 3;

export interface WAddress {
  /** The part shared with the contract's own address, after its first letter. */
  contract: string;
  /** The customer's id and the checksum. */
  rest: string;
}

export function splitWAddress(contractId: string, customerId: bigint): WAddress | null {
  const contract = decodeBase32(contractId);
  if (!contractId.startsWith("C") || contract?.length !== 35) return null;
  const bytes = new Uint8Array(43);
  bytes[0] = VERSION;
  bytes.set(contract.slice(1, 33), 1);
  new DataView(bytes.buffer).setBigUint64(33, customerId);
  new DataView(bytes.buffer).setUint16(41, checksum(bytes.slice(0, 41)), true);
  const address = encodeBase32(bytes);
  let same = 1;
  while (address[same] === contractId[same]) same++;
  return { contract: address.slice(1, same), rest: address.slice(same) };
}

function decodeBase32(text: string): Uint8Array | null {
  const bytes: number[] = [];
  let bits = 0;
  let held = 0;
  for (const letter of text) {
    const value = ALPHABET.indexOf(letter);
    if (value < 0) return null;
    held = ((held << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) bytes.push((held >> (bits -= 8)) & 0xff);
  }
  return Uint8Array.from(bytes);
}

function encodeBase32(bytes: Uint8Array): string {
  let text = "";
  let bits = 0;
  let held = 0;
  for (const byte of bytes) {
    held = ((held << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) text += ALPHABET[(held >> (bits -= 5)) & 31];
  }
  return bits > 0 ? text + ALPHABET[(held << (5 - bits)) & 31] : text;
}

/** CRC16-XModem, as in SEP-23. */
function checksum(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc;
}
