/**
 * Pay-to-Merkle-Root (P2MR, BIP 360) outputs with SHRINCS and P-521 keys, as specified by
 * doc/p2mr-pqc.md of https://github.com/portlandhodl/bitcoin (branch 26-12-08-p2mr-shrincs-p521).
 *
 * - The output is a witness program of version 2: OP_2 <32-byte Merkle root>. There is no internal
 *   key and no key path.
 * - The witness is <stack items...> <script> <control block> [annex], where the control block is one
 *   byte (leaf version | 1) followed by the Merkle branch.
 * - Leaf version 0xc2 is the PQC leaf version: keys are a type byte and a SHRINCS key (0x01), or a
 *   type byte, a SHRINCS key and a P-521 key (0x03, "hybrid").
 * - Leaf version 0xc4 is the ECC leaf version: keys are 66-byte x-only P-521 keys.
 */
import type { ParsedTaproot } from '@app/shared/transaction.utils';

export const P2MR_LEAF_PQC = 0xc2;
export const P2MR_LEAF_ECC = 0xc4;
export const P2MR_KEY_TYPE_SHRINCS = 0x01;
export const P2MR_KEY_TYPE_HYBRID = 0x03;
export const SHRINCS_PUBLIC_KEY_SIZE = 48;
export const P521_PUBLIC_KEY_SIZE = 66;
export const P521_SIGNATURE_SIZE = 132;
export const SHRINCS_STATELESS_SIGNATURE_SIZE = 5777;

const SHRINCS_N = 16;
const SHRINCS_WOTS_C_SIGNATURE_SIZE = 514;
const SHRINCS_STATELESS_INDICATOR = 255;

export type P2mrLeafType = 'pqc' | 'ecc' | 'unknown';
export type P2mrKeyType = 'shrincs' | 'hybrid' | 'p521' | 'unknown';

export interface P2mrKey {
  type: P2mrKeyType;
  /** the key as pushed in the script */
  hex: string;
  /** the 48-byte SHRINCS key, if any */
  shrincs?: string;
  /** the 66-byte x-only P-521 key, if any */
  p521?: string;
}

export interface ShrincsSignatureInfo {
  kind: 'stateful' | 'stateless' | 'malformed';
  /** size in bytes */
  size: number;
  /** stateful signatures: the height of the one-time key's leaf in the tree, and its index */
  leafHeight?: number;
  leafIndex?: string;
}

export interface P2mrSignature {
  /** the witness item */
  hex: string;
  /** size of the witness item in bytes */
  size: number;
  /** sighash type byte, 0 for SIGHASH_DEFAULT; null if the item cannot be a signature for the key */
  sighash: number | null;
  /** the 132-byte P-521 Schnorr signature, if any */
  p521?: string;
  /** the SHRINCS signature, if any */
  shrincs?: ShrincsSignatureInfo;
  /** whether the encoding is what the consensus rules expect for the key */
  wellFormed: boolean;
}

export interface P2mrLeafKey {
  key: P2mrKey;
  /** null if the key did not sign (empty witness item), undefined if the witness is not available */
  signature?: P2mrSignature | null;
}

export interface P2mrSpend {
  leafVersion: number;
  leafType: P2mrLeafType;
  /** depth of the leaf in the script tree */
  depth: number;
  /** a tree of a single leaf is spendable by anyone */
  singleLeaf: boolean;
  /** 'pk' for <KEY> OP_CHECKSIG, 'multi' for a CHECKSIGADD threshold, null for any other script */
  template: 'pk' | 'multi' | null;
  threshold?: number;
  keys: P2mrLeafKey[];
}

export function isP2mrScriptPubKey(scriptPubKey: string): boolean {
  return /^5220[0-9a-f]{64}$/.test(scriptPubKey || '');
}

export function p2mrLeafType(leafVersion: number): P2mrLeafType {
  switch (leafVersion) {
    case P2MR_LEAF_PQC: return 'pqc';
    case P2MR_LEAF_ECC: return 'ecc';
    default: return 'unknown';
  }
}

export function p2mrLeafLabel(leafVersion: number): string {
  switch (leafVersion) {
    case P2MR_LEAF_PQC: return 'PQC';
    case P2MR_LEAF_ECC: return 'ECC';
    default: return 'unknown';
  }
}

export function p2mrKeyLabel(type: P2mrKeyType): string {
  switch (type) {
    case 'shrincs': return 'SHRINCS';
    case 'hybrid': return 'SHRINCS + P-521';
    case 'p521': return 'P-521';
    default: return 'unknown key type';
  }
}

/**
 * Parse out the parts of a P2MR witness, in the shape of a taproot script path spend so that the
 * views of taproot witnesses can show it. There is no internal key and no parity.
 */
export function parseP2mr(witness: string[]): ParsedTaproot {
  const parsed: ParsedTaproot = {
    keyPath: false,
    p2mr: true,
    stack: [],
  };
  if (!witness || witness.length < 2) {
    return parsed;
  }
  // the annex is only there if at least three elements remain
  const hasAnnex = witness.length >= 3 && witness[witness.length - 1].startsWith('50');
  if (hasAnnex) {
    parsed.annexIndex = witness.length - 1;
    parsed.annex = witness[parsed.annexIndex];
  }
  parsed.controlBlockIndex = witness.length - (hasAnnex ? 2 : 1);
  parsed.scriptIndex = witness.length - (hasAnnex ? 3 : 2);
  parsed.controlBlock = witness[parsed.controlBlockIndex];
  const leafVersionByte = parseInt(parsed.controlBlock.slice(0, 2), 16) || 0;
  parsed.scriptPath = {
    script: witness[parsed.scriptIndex],
    leafVersion: leafVersionByte & 0xfe,
    // the lowest bit of the control byte is always set
    parity: leafVersionByte & 0x01,
    internalKey: '',
    isNUMS: false,
    merkleBranches: [],
    p2mr: true,
  };
  for (let i = 2; (i + 64) <= parsed.controlBlock.length; i += 64) {
    parsed.scriptPath.merkleBranches.push(parsed.controlBlock.slice(i, i + 64));
  }
  parsed.stack = witness.slice(0, parsed.scriptIndex);
  return parsed;
}

export function decodeP2mrKey(hex: string, leafVersion: number): P2mrKey {
  const size = hex.length / 2;
  if (leafVersion === P2MR_LEAF_ECC) {
    if (size === P521_PUBLIC_KEY_SIZE) {
      return { type: 'p521', hex, p521: hex };
    }
  } else if (leafVersion === P2MR_LEAF_PQC) {
    const type = parseInt(hex.slice(0, 2), 16);
    if (type === P2MR_KEY_TYPE_SHRINCS && size === 1 + SHRINCS_PUBLIC_KEY_SIZE) {
      return { type: 'shrincs', hex, shrincs: hex.slice(2) };
    }
    if (type === P2MR_KEY_TYPE_HYBRID && size === 1 + SHRINCS_PUBLIC_KEY_SIZE + P521_PUBLIC_KEY_SIZE) {
      return {
        type: 'hybrid',
        hex,
        shrincs: hex.slice(2, 2 + SHRINCS_PUBLIC_KEY_SIZE * 2),
        p521: hex.slice(2 + SHRINCS_PUBLIC_KEY_SIZE * 2),
      };
    }
  }
  return { type: 'unknown', hex };
}

interface ScriptOp {
  opcode: number;
  data?: string;
}

function parseScript(hex: string): ScriptOp[] | null {
  const ops: ScriptOp[] = [];
  let i = 0;
  const readByte = (): number => {
    const byte = parseInt(hex.slice(i, i + 2), 16);
    i += 2;
    return byte;
  };
  while (i < hex.length) {
    const opcode = readByte();
    if (Number.isNaN(opcode)) {
      return null;
    }
    let size = -1;
    if (opcode >= 0x01 && opcode <= 0x4b) {
      size = opcode;
    } else if (opcode === 0x4c) {
      size = readByte();
    } else if (opcode === 0x4d) {
      size = readByte() + (readByte() << 8);
    }
    if (size >= 0) {
      if (Number.isNaN(size) || i + size * 2 > hex.length) {
        return null;
      }
      ops.push({ opcode, data: hex.slice(i, i + size * 2) });
      i += size * 2;
    } else {
      ops.push({ opcode });
    }
  }
  return ops;
}

const OP_CHECKSIG = 0xac;
const OP_CHECKSIGADD = 0xba;
const OP_NUMEQUAL = 0x9c;

/** The number pushed by a small-number opcode or a minimal data push, or null. */
function scriptNumber(op: ScriptOp): number | null {
  if (op.opcode >= 0x51 && op.opcode <= 0x60) {
    return op.opcode - 0x50;
  }
  if (op.data && op.data.length >= 2 && op.data.length <= 4) {
    // little-endian, positive
    let n = 0;
    for (let i = op.data.length - 2; i >= 0; i -= 2) {
      n = (n << 8) | parseInt(op.data.slice(i, i + 2), 16);
    }
    return n;
  }
  return null;
}

/**
 * Decode a leaf script that follows one of the two templates
 *   <KEY> OP_CHECKSIG
 *   <KEY_1> OP_CHECKSIG <KEY_2> OP_CHECKSIGADD ... <KEY_n> OP_CHECKSIGADD <k> OP_NUMEQUAL
 * Returns null for any other script.
 */
export function decodeP2mrLeafScript(scriptHex: string, leafVersion: number): { template: 'pk' | 'multi', threshold: number, keys: P2mrKey[] } | null {
  const ops = parseScript(scriptHex || '');
  if (!ops || ops.length < 2) {
    return null;
  }
  const keys: P2mrKey[] = [];
  let i = 0;
  while (i + 1 < ops.length && ops[i].data !== undefined && ops[i + 1].opcode === (keys.length ? OP_CHECKSIGADD : OP_CHECKSIG) && ops[i + 1].data === undefined) {
    keys.push(decodeP2mrKey(ops[i].data, leafVersion));
    i += 2;
  }
  if (!keys.length) {
    return null;
  }
  if (i === ops.length) {
    return keys.length === 1 ? { template: 'pk', threshold: 1, keys } : null;
  }
  if (i + 2 === ops.length && ops[i + 1].opcode === OP_NUMEQUAL) {
    const threshold = scriptNumber(ops[i]);
    if (threshold !== null && threshold >= 1 && threshold <= keys.length) {
      return { template: 'multi', threshold, keys };
    }
  }
  return null;
}

/** The size in bytes of a SHRINCS signature whose first byte is `indicator`. */
function shrincsSignatureSize(indicator: number): number {
  if (indicator === SHRINCS_STATELESS_INDICATOR) {
    return SHRINCS_STATELESS_SIGNATURE_SIZE;
  }
  const depth = SHRINCS_STATELESS_INDICATOR - indicator;
  const indexSize = Math.ceil(Math.min(depth, 64) / 8);
  return 1 + SHRINCS_N + indexSize + SHRINCS_WOTS_C_SIGNATURE_SIZE + depth * SHRINCS_N;
}

/** Read the header of a SHRINCS signature: which signing path made it, and with which one-time key. */
export function decodeShrincsSignature(hex: string): ShrincsSignatureInfo {
  const size = hex.length / 2;
  const indicator = parseInt(hex.slice(0, 2), 16);
  if (Number.isNaN(indicator) || size !== shrincsSignatureSize(indicator)) {
    return { kind: 'malformed', size };
  }
  if (indicator === SHRINCS_STATELESS_INDICATOR) {
    return { kind: 'stateless', size };
  }
  const depth = SHRINCS_STATELESS_INDICATOR - indicator;
  const indexSize = Math.ceil(Math.min(depth, 64) / 8);
  const indexHex = hex.slice((1 + SHRINCS_N) * 2, (1 + SHRINCS_N + indexSize) * 2);
  return {
    kind: 'stateful',
    size,
    leafHeight: indicator,
    leafIndex: BigInt('0x' + (indexHex || '0')).toString(),
  };
}

const VALID_SIGHASH_BYTES = [0x01, 0x02, 0x03, 0x81, 0x82, 0x83];

/** Decode a witness item as a signature for `key`. An empty item is "no signature". */
export function decodeP2mrSignature(hex: string, key: P2mrKey): P2mrSignature | null {
  if (!hex) {
    return null;
  }
  const size = hex.length / 2;
  const lastByte = parseInt(hex.slice(-2), 16);
  switch (key.type) {
    case 'p521': {
      if (size === P521_SIGNATURE_SIZE) {
        return { hex, size, sighash: 0, p521: hex, wellFormed: true };
      }
      if (size === P521_SIGNATURE_SIZE + 1) {
        return { hex, size, sighash: lastByte, p521: hex.slice(0, -2), wellFormed: VALID_SIGHASH_BYTES.includes(lastByte) };
      }
      return { hex, size, sighash: null, wellFormed: false };
    }
    case 'shrincs': {
      const shrincs = decodeShrincsSignature(hex.slice(0, -2));
      return { hex, size, sighash: lastByte, shrincs, wellFormed: shrincs.kind !== 'malformed' && VALID_SIGHASH_BYTES.includes(lastByte) };
    }
    case 'hybrid': {
      if (size <= P521_SIGNATURE_SIZE + 1) {
        return { hex, size, sighash: null, wellFormed: false };
      }
      const shrincs = decodeShrincsSignature(hex.slice(P521_SIGNATURE_SIZE * 2, -2));
      return {
        hex,
        size,
        sighash: lastByte,
        p521: hex.slice(0, P521_SIGNATURE_SIZE * 2),
        shrincs,
        wellFormed: shrincs.kind !== 'malformed' && VALID_SIGHASH_BYTES.includes(lastByte),
      };
    }
    default:
      return { hex, size, sighash: null, wellFormed: false };
  }
}

/** Decode a P2MR spend from its parsed witness: the leaf, its keys and the signature of each key. */
export function decodeP2mrSpend(parsed: ParsedTaproot): P2mrSpend | null {
  if (!parsed?.p2mr || !parsed.scriptPath) {
    return null;
  }
  const leafVersion = parsed.scriptPath.leafVersion;
  const spend: P2mrSpend = {
    leafVersion,
    leafType: p2mrLeafType(leafVersion),
    depth: parsed.scriptPath.merkleBranches.length,
    singleLeaf: parsed.scriptPath.merkleBranches.length === 0,
    template: null,
    keys: [],
  };
  const leaf = decodeP2mrLeafScript(parsed.scriptPath.script, leafVersion);
  if (leaf) {
    spend.template = leaf.template;
    spend.threshold = leaf.threshold;
    const stack = parsed.stack || [];
    // the signature for the first key is consumed first, so it is the last stack item
    spend.keys = leaf.keys.map((key, i) => ({
      key,
      signature: stack.length === leaf.keys.length ? decodeP2mrSignature(stack[stack.length - 1 - i], key) : undefined,
    }));
  }
  return spend;
}

/** A short name for a leaf script, for script tree views: e.g. "SHRINCS", "P-521", "2 of 3 SHRINCS". */
export function p2mrLeafScriptLabel(scriptHex: string, leafVersion: number): string | null {
  const leaf = decodeP2mrLeafScript(scriptHex, leafVersion);
  if (!leaf) {
    return null;
  }
  const types = Array.from(new Set(leaf.keys.map(k => k.type)));
  const name = types.length === 1 ? p2mrKeyLabel(types[0]) : `${p2mrLeafLabel(leafVersion)} keys`;
  return leaf.template === 'pk' ? name : `${leaf.threshold} of ${leaf.keys.length} ${name}`;
}

/** The signature scheme(s) of a signature, in a few words: e.g. "P-521 + SHRINCS stateful". */
export function p2mrSignatureScheme(signature: P2mrSignature | null | undefined): string {
  if (!signature) {
    return 'none';
  }
  const parts: string[] = [];
  if (signature.p521) {
    parts.push('P-521');
  }
  if (signature.shrincs) {
    parts.push(signature.shrincs.kind === 'malformed' ? 'malformed SHRINCS' : `SHRINCS ${signature.shrincs.kind}`);
  }
  return parts.length ? parts.join(' + ') : 'not a signature for this key';
}

const SIGHASH_NAMES: { [byte: number]: string } = {
  0x00: 'DEFAULT',
  0x01: 'ALL',
  0x02: 'NONE',
  0x03: 'SINGLE',
  0x81: 'ALL | ANYONECANPAY',
  0x82: 'NONE | ANYONECANPAY',
  0x83: 'SINGLE | ANYONECANPAY',
};

/** The name of a sighash type byte. */
export function p2mrSighashName(sighash: number | null): string {
  if (sighash === null || sighash === undefined) {
    return '';
  }
  return SIGHASH_NAMES[sighash] || `invalid (0x${sighash.toString(16).padStart(2, '0')})`;
}

/** A one-line description of a signature, for tooltips and detail rows. */
export function describeP2mrSignature(signature: P2mrSignature | null | undefined): string {
  if (signature === undefined) {
    return '';
  }
  if (signature === null) {
    return 'no signature';
  }
  const parts: string[] = [];
  if (signature.p521) {
    parts.push(`P-521 Schnorr (${P521_SIGNATURE_SIZE} bytes)`);
  }
  if (signature.shrincs) {
    const s = signature.shrincs;
    if (s.kind === 'stateful') {
      parts.push(`SHRINCS stateful, one-time key at height ${s.leafHeight}, index ${s.leafIndex} (${s.size} bytes)`);
    } else if (s.kind === 'stateless') {
      parts.push(`SHRINCS stateless (${s.size} bytes)`);
    } else {
      parts.push(`malformed SHRINCS signature (${s.size} bytes)`);
    }
  }
  if (!parts.length) {
    return `not a signature for this key (${signature.size} bytes)`;
  }
  return parts.join(' + ');
}
