const crypto = require('crypto');

// ─── XRPL base58 ──────────────────────────────────────────────────────────────
const ALPHABET = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';

function base58Encode(buf) {
  const digits = [0];
  for (const byte of buf) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let out = '';
  for (let i = 0; i < buf.length && buf[i] === 0; i++) out += ALPHABET[0];
  for (let i = digits.length - 1; i >= 0; i--) out += ALPHABET[digits[i]];
  return out;
}

function accountIdToAddress(bytes) {
  const payload = Buffer.concat([Buffer.from([0x00]), bytes]);
  const hash = crypto.createHash('sha256')
    .update(crypto.createHash('sha256').update(payload).digest())
    .digest();
  return base58Encode(Buffer.concat([payload, hash.slice(0, 4)]));
}

// ─── XFL (Xahau float) decode ─────────────────────────────────────────────────
function xflToNumber(buf, offset) {
  if (buf.length < offset + 8) return null;
  const raw = buf.readBigInt64LE(offset);
  if (raw === 0n) return 0;
  const isNegative = !((raw >> 62n) & 1n);
  const exponent = Number((raw >> 54n) & 0xFFn) - 97;
  const mantissa = Number(raw & 0x3FFFFFFFFFFFFFn);
  if (mantissa === 0) return 0;
  const value = mantissa * Math.pow(10, exponent);
  return isNegative ? -value : value;
}

// Strip null bytes and trim
function readString(buf, offset, length) {
  if (buf.length < offset + length) return '';
  return buf.slice(offset, offset + length).toString('utf8').replace(/\0+$/, '').trim();
}

function readU32(buf, offset) {
  return buf.length >= offset + 4 ? buf.readUInt32LE(offset) : 0;
}

function readU16(buf, offset) {
  return buf.length >= offset + 2 ? buf.readUInt16LE(offset) : 0;
}

function readU64(buf, offset) {
  return buf.length >= offset + 8 ? Number(buf.readBigUInt64LE(offset)) : 0;
}

// ─── State key type detection ─────────────────────────────────────────────────
// Keys start with EVR (455652) + type byte
// type 02 = TOKEN_ID  type 03 = HOST_ADDR

const KEY_PREFIX_HOST = '45565203';
const KEY_PREFIX_TOKEN = '45565202';

function keyType(hexKey) {
  const prefix = hexKey.slice(0, 8).toUpperCase();
  if (prefix === KEY_PREFIX_HOST.toUpperCase()) return 'HOST_ADDR';
  if (prefix === KEY_PREFIX_TOKEN.toUpperCase()) return 'TOKEN_ID';
  return null;
}

// Extract address from HOST_ADDR key (bytes 12-31)
function addressFromHostKey(hexKey) {
  const bytes = Buffer.from(hexKey, 'hex');
  return accountIdToAddress(bytes.slice(12, 32));
}

// ─── HOST_ADDR state decode ───────────────────────────────────────────────────
// Offsets from evernode-js-client/src/state-helpers.js
function decodeHostAddr(hexData) {
  const d = Buffer.from(hexData, 'hex');
  return {
    uriTokenId:           d.length >= 32 ? d.slice(0, 32).toString('hex').toUpperCase() : null,
    countryCode:          readString(d, 32, 2),
    // 34-41: reserved (8 bytes)
    description:          readString(d, 42, 26),
    registrationLedger:   readU64(d, 68),
    maxInstances:         readU32(d, 84),
    activeInstances:      readU32(d, 88),
    lastHeartbeatIndex:   readU64(d, 92),
    version:              d.length >= 103
                            ? `${d[100]}.${d[101]}.${d[102]}`
                            : null,
    registrationTimestamp: readU64(d, 103),
    transferFlag:         d.length > 111 ? d[111] : 0,
    lastVoteCandidateIdx: readU32(d, 112),
    reputation:           d.length > 125 ? d[125] : 0,
    leaseAmount:          xflToNumber(d, 135),
  };
}

// ─── TOKEN_ID state decode ────────────────────────────────────────────────────
function decodeTokenId(hexData) {
  const d = Buffer.from(hexData, 'hex');
  return {
    address:             accountIdToAddress(d.slice(0, 20)),
    cpuModelName:        readString(d, 20, 40),
    cpuCount:            readU16(d, 60),
    cpuMHz:              readU16(d, 62),
    cpuMicrosec:         readU32(d, 64),
    ramMb:               readU32(d, 68),
    diskMb:              readU32(d, 72),
    email:               readString(d, 76, 40),
    accumulatedReward:   xflToNumber(d, 116),
  };
}

// ─── Domain from account_info ─────────────────────────────────────────────────
function decodeDomain(hex) {
  if (!hex) return null;
  try {
    return Buffer.from(hex, 'hex').toString('ascii');
  } catch {
    return null;
  }
}

module.exports = {
  keyType,
  addressFromHostKey,
  decodeHostAddr,
  decodeTokenId,
  decodeDomain,
};
