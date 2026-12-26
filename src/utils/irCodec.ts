export interface IrSignalSample {
  id: string;
  name: string;
  brand: string;
  category: 'TV' | 'AC_UNIT' | 'SETTOP' | 'FAN' | 'AUDIO';
  protocol: 'NEC' | 'Samsung32' | 'RC5' | 'Daikin' | 'RAW';
  addressHex: string;
  commandHex: string;
  frequencyHz: number;
  dutyCycle: number;
  rawPulsesUs: number[];
  notes: string;
}

export interface SignalQaReport {
  status: 'pass' | 'warning' | 'fail';
  score: number;
  frequencyHz: number;
  frequencyValid: boolean;
  pulseCount: number;
  totalDurationMs: number;
  minPulseUs: number;
  maxPulseUs: number;
  jitterPercent: number;
  clipped: boolean;
  issues: string[];
  recommendation: string;
}

const PRONTO_CLOCK_FACTOR = 4145146; // 1 / 0.241246us standard Philips Pronto clock

/**
 * Parse comma- or whitespace-separated microsecond pulse timings.
 * Positive integers represent marks/spaces alternating (mark first).
 */
export function parseRawPulses(input: string): number[] {
  return input
    .split(/[\s,;]+/)
    .map((token) => Number(token.trim().replace(/^\+/, '').replace(/^-/, '')))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => Math.round(n));
}

/**
 * Parse microsecond timings while preserving zeros/negatives so conservative
 * recovery logic (matching proxmox-ir-server/app/core/capture.py) can inspect them.
 */
export function parseRawPulsesPreserveZeros(input: string): number[] {
  return input
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => Number(token.replace(/^\+/, '').replace(/^-/, '')))
    .filter((n) => Number.isFinite(n))
    .map((n) => Math.round(n));
}

export interface ConservativeRecoveryResult {
  state: 'usable' | 'recovered_nec' | 'invalid';
  usablePulses: number[];
  reason: string;
}

/**
 * Exact TypeScript mirror of proxmox-ir-server/app/core/capture.py:usable().
 * Never edits the archived capture; recovers only an intact leading 32-bit NEC frame.
 */
export function evaluateConservativeRecovery(pulsesUs: number[]): ConservativeRecoveryResult {
  if (pulsesUs.length >= 6 && pulsesUs.every((t) => Number.isInteger(t) && t > 0)) {
    return {
      state: 'usable',
      usablePulses: pulsesUs,
      reason: 'All pulse timings are positive integers and safe for replay/export.',
    };
  }
  const f = pulsesUs.slice(0, 67);
  if (f.length === 67) {
    const bits: number[] = [];
    for (let i = 3; i < 66; i += 2) bits.push(f[i]);
    const headerOk = f[0] > 8000 && f[0] < 10000 && f[1] > 3800 && f[1] < 5000;
    const marksOk = f.filter((_, idx) => idx >= 2 && idx % 2 === 0).every((t) => t > 350 && t < 800);
    const bitsOk = bits.every((t) => (t > 350 && t < 800) || (t > 1300 && t < 2000));
    if (headerOk && marksOk && bitsOk) {
      const data = [0, 8, 16, 24].map((offset) => {
        let byte = 0;
        for (let i = 0; i < 8; i++) {
          if (bits[offset + i] > 1000) byte |= 1 << i;
        }
        return byte;
      });
      if ((data[0] ^ data[1]) === 255 && (data[2] ^ data[3]) === 255) {
        return {
          state: 'recovered_nec',
          usablePulses: f,
          reason: `Recovered intact leading NEC frame (0x${data[0].toString(16).padStart(2, '0').toUpperCase()} / 0x${data[2].toString(16).padStart(2, '0').toUpperCase()}) while preserving the raw archive.`,
        };
      }
    }
  }
  return {
    state: 'invalid',
    usablePulses: [],
    reason: 'Zero-length or corrupt pulse timings without a valid leading NEC frame. Re-learn this button from the physical remote.',
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function toLircConfigFormat(opts: {
  remoteName: string;
  frequencyHz: number;
  buttons: Array<{ label: string; pulsesUs: number[]; frequencyHz?: number }>;
}): string {
  const slug = opts.remoteName.replace(/[^A-Za-z0-9_-]/g, '_') || 'remote';
  const lines = ['begin remote', `  name ${slug}`, '  flags RAW_CODES', `  frequency ${opts.frequencyHz}`, '  gap 40000', '  begin raw_codes'];
  for (const btn of opts.buttons) {
    const clean = btn.pulsesUs.length % 2 === 0 ? btn.pulsesUs.slice(0, -1) : btn.pulsesUs;
    lines.push(`    name ${btn.label.replace(/[\s#]+/g, '_')}`);
    for (let i = 0; i < clean.length; i += 8) {
      lines.push(`      ${clean.slice(i, i + 8).join(' ')}`);
    }
  }
  lines.push('  end raw_codes', 'end remote', '');
  return lines.join('\n');
}

export function toIrplusXmlFormat(opts: {
  manufacturer: string;
  model: string;
  buttons: Array<{ label: string; pulsesUs: number[] }>;
}): string {
  const rows = opts.buttons
    .map((b) => `  <button label="${escapeXml(b.label)}">${b.pulsesUs.join(' ')}</button>`)
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>\n<irplus>\n  <device manufacturer="${escapeXml(opts.manufacturer || 'Learned')}" model="${escapeXml(opts.model)}" format="WINLIRC_RAW">\n${rows}\n  </device>\n</irplus>\n`;
}

/**
 * Convert raw microsecond timings (mark, space, mark, space...) to standard
 * learned Pronto Hex (format 0000).
 */
export function rawToProntoHex(pulsesUs: number[], frequencyHz = 38000): string {
  if (pulsesUs.length === 0) return '';
  const safeFreq = Math.max(20000, Math.min(60000, frequencyHz));
  const freqWord = Math.round(PRONTO_CLOCK_FACTOR / safeFreq);
  const periodUs = 1_000_000 / safeFreq;

  // Pronto learned signals must have an even number of burst durations
  const evenPulses = pulsesUs.length % 2 === 0 ? [...pulsesUs] : [...pulsesUs, 40000];
  const burstPairs = evenPulses.length / 2;

  const words = [
    0x0000,
    freqWord,
    0x0000, // once sequence length
    burstPairs,
    ...evenPulses.map((us) => Math.max(1, Math.min(0xffff, Math.round(us / periodUs)))),
  ];

  return words.map((w) => w.toString(16).toUpperCase().padStart(4, '0')).join(' ');
}

/**
 * Parse a standard Pronto Hex (0000) string back into frequencyHz and raw microsecond timings.
 */
export function prontoHexToRaw(prontoHex: string): { frequencyHz: number; pulsesUs: number[] } {
  const tokens = prontoHex.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 4) {
    throw new Error('Pronto Hex must contain at least 4 header words.');
  }

  const words = tokens.map((t) => {
    const parsed = parseInt(t, 16);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 0xffff) {
      throw new Error(`Invalid Pronto hex word: "${t}"`);
    }
    return parsed;
  });

  if (words[0] !== 0x0000) {
    throw new Error('Only learned raw Pronto format (0000) is supported.');
  }
  if (words[1] === 0) {
    throw new Error('Invalid Pronto carrier frequency divisor (0000).');
  }

  const frequencyHz = Math.round(PRONTO_CLOCK_FACTOR / words[1]);
  const periodUs = 1_000_000 / frequencyHz;
  const oncePairs = words[2];
  const repeatPairs = words[3];
  const expectedWords = (oncePairs + repeatPairs) * 2;
  const dataWords = words.slice(4, 4 + expectedWords);

  if (dataWords.length < 2) {
    throw new Error('Pronto Hex payload contains no pulse pairs.');
  }

  return {
    frequencyHz,
    pulsesUs: dataWords.map((cycles) => Math.round(cycles * periodUs)),
  };
}

/**
 * Format an IR signal into Flipper Zero .ir file format.
 */
export function toFlipperIrFormat(opts: {
  name: string;
  protocol: string;
  addressHex?: string;
  commandHex?: string;
  frequencyHz: number;
  dutyCycle?: number;
  pulsesUs: number[];
  mode?: 'raw' | 'parsed';
}): string {
  const safeName = opts.name.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().replace(/\s+/g, '_') || 'BUTTON';
  const lines = [
    'Filetype: IR signals file',
    'Version: 1',
    '# Generated by Ocrustar Studio Codec Lab',
    `name: ${safeName}`,
  ];

  if (opts.mode === 'parsed' && opts.protocol !== 'RAW' && opts.addressHex && opts.commandHex) {
    lines.push('type: parsed');
    lines.push(`protocol: ${opts.protocol}`);
    lines.push(`address: ${opts.addressHex}`);
    lines.push(`command: ${opts.commandHex}`);
  } else {
    lines.push('type: raw');
    lines.push(`frequency: ${opts.frequencyHz}`);
    lines.push(`duty_cycle: ${(opts.dutyCycle ?? 0.33).toFixed(6)}`);
    lines.push(`data: ${opts.pulsesUs.join(' ')}`);
  }

  return lines.join('\n');
}

/**
 * Produce an ElkSmart / Ocrustar bulk USB transfer framing estimate
 * (LEB128 varint pulse packing + 64-byte bulk packet segmentation).
 */
export function toElkSmartFrameSummary(pulsesUs: number[], frequencyHz = 38000): {
  carrierBytes: number;
  encodedPayloadBytes: number;
  usb64BytePackets: number;
  estimatedTxMs: number;
  previewHex: string;
} {
  // ElkSmart compresses pulse timings in units of ~16us using variable-length encoding
  let payloadBytes = 0;
  const preview: number[] = [0x88, 0x55]; // Protocol sync header representation

  // Carrier word (2 bytes)
  const carrierDiv = Math.round(frequencyHz / 100);
  preview.push((carrierDiv >> 8) & 0xff, carrierDiv & 0xff);

  for (const pulse of pulsesUs) {
    let scaled = Math.max(1, Math.round(pulse / 16));
    let bytesForPulse = 0;
    do {
      const byte = (scaled & 0x7f) | (scaled > 0x7f ? 0x80 : 0);
      if (preview.length < 20) preview.push(byte);
      scaled >>= 7;
      bytesForPulse++;
    } while (scaled > 0);
    payloadBytes += bytesForPulse;
  }

  const totalBytes = payloadBytes + 8; // sync + carrier + length + checksum
  const usb64BytePackets = Math.max(1, Math.ceil(totalBytes / 64));
  const totalPulseUs = pulsesUs.reduce((acc, v) => acc + v, 0);

  return {
    carrierBytes: 2,
    encodedPayloadBytes: totalBytes,
    usb64BytePackets,
    estimatedTxMs: Number((totalPulseUs / 1000 + usb64BytePackets * 1.5).toFixed(1)),
    previewHex: preview.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' '),
  };
}

/**
 * Analyze captured IR pulses for Signal QA (mirroring AI-Guided Learning QA in spec §4.2).
 */
export function analyzeSignalQuality(pulsesUs: number[], frequencyHz: number): SignalQaReport {
  if (pulsesUs.length < 6) {
    return {
      status: 'fail',
      score: 0,
      frequencyHz,
      frequencyValid: false,
      pulseCount: pulsesUs.length,
      totalDurationMs: 0,
      minPulseUs: 0,
      maxPulseUs: 0,
      jitterPercent: 0,
      clipped: false,
      issues: ['Capture contains fewer than 6 pulse edges. Hold the remote closer (15–30 cm) and retry.'],
      recommendation: 'Retry capture with a firm 0.5-second button press aimed directly at the IR receiver window.',
    };
  }

  const issues: string[] = [];
  let score = 100;

  const frequencyValid = frequencyHz >= 33000 && frequencyHz <= 42000;
  if (!frequencyValid) {
    score -= 22;
    issues.push(`Unusual carrier frequency (${(frequencyHz / 1000).toFixed(1)} kHz); typical consumer IR uses 36–40 kHz.`);
  }

  const minPulseUs = Math.min(...pulsesUs);
  const maxPulseUs = Math.max(...pulsesUs);
  const totalDurationMs = Number((pulsesUs.reduce((acc, p) => acc + p, 0) / 1000).toFixed(1));

  if (minPulseUs < 180) {
    score -= 25;
    issues.push(`Short noise spikes detected (minimum pulse ${minPulseUs} µs). Shield RX from fluorescent/sunlight glare.`);
  }

  const clipped = pulsesUs.length % 2 === 1 || maxPulseUs > 65000;
  if (pulsesUs.length % 2 === 1) {
    score -= 18;
    issues.push('Odd number of edges detected — trailing frame may be clipped.');
  }
  if (maxPulseUs > 65000) {
    score -= 15;
    issues.push(`Gap exceeds 65 ms (${maxPulseUs} µs), indicating possible dropped repeat frame.`);
  }

  // Estimate timing jitter among short marks (even indices, excluding leader pulse 0)
  const marks = pulsesUs.filter((_, idx) => idx > 0 && idx % 2 === 0 && pulsesUs[idx] < 1500);
  let jitterPercent = 0;
  if (marks.length >= 4) {
    const avg = marks.reduce((sum, v) => sum + v, 0) / marks.length;
    const variance = marks.reduce((sum, v) => sum + Math.pow(v - avg, 2), 0) / marks.length;
    jitterPercent = Number(((Math.sqrt(variance) / avg) * 100).toFixed(1));
    if (jitterPercent > 18) {
      score -= 20;
      issues.push(`High pulse timing jitter (${jitterPercent}% CV). Check remote battery level or reduce distance.`);
    } else if (jitterPercent > 10) {
      score -= 8;
      issues.push(`Moderate timing jitter (${jitterPercent}% CV). Consider averaging 3 captures.`);
    }
  }

  if (pulsesUs.length < 24) {
    score -= 12;
    issues.push('Frame is shorter than typical NEC/Samsung commands (usually 64–70 edges).');
  }

  score = Math.max(0, Math.min(100, score));
  const status: 'pass' | 'warning' | 'fail' = score >= 82 ? 'pass' : score >= 55 ? 'warning' : 'fail';

  const recommendation =
    status === 'pass'
      ? 'Signal is clean and within IRDB tolerance. Ready to persist and encode for ElkSmart TX.'
      : status === 'warning'
        ? 'Capture is usable for testing, but averaging 2–3 fresh presses will improve wall-bounce reliability.'
        : 'Reject capture and re-record. Move remote to 20 cm and avoid direct ambient LED or sunlight.';

  return {
    status,
    score,
    frequencyHz,
    frequencyValid,
    pulseCount: pulsesUs.length,
    totalDurationMs,
    minPulseUs,
    maxPulseUs,
    jitterPercent,
    clipped,
    issues,
    recommendation,
  };
}

export const SAMPLE_IR_SIGNALS: IrSignalSample[] = [
  {
    id: 'samsung-power',
    name: 'Samsung QLED Discrete Power On',
    brand: 'Samsung',
    category: 'TV',
    protocol: 'Samsung32',
    addressHex: '07 07 00 00',
    commandHex: '99 00 00 00',
    frequencyHz: 37900,
    dutyCycle: 0.33,
    rawPulsesUs: [
      4500, 4500, 560, 1690, 560, 1690, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560,
      560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560,
      560, 560, 560, 1690, 560, 560, 560, 560, 560, 1690, 560, 1690, 560, 560, 560, 560,
      560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 560, 560, 560, 560, 1690, 560, 1690,
      560, 560, 560, 46800,
    ],
    notes: 'Discrete power-on frame prevents out-of-sync toggle states when driven by Google Home routines.',
  },
  {
    id: 'nec-vol-up',
    name: 'LG OLED Volume Up',
    brand: 'LG',
    category: 'TV',
    protocol: 'NEC',
    addressHex: '04 00 00 00',
    commandHex: '02 00 00 00',
    frequencyHz: 38000,
    dutyCycle: 0.33,
    rawPulsesUs: [
      9000, 4500, 560, 560, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560,
      560, 560, 560, 1690, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
      560, 1690, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560, 560, 560,
      560, 560, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
      560, 1690, 560, 39500,
    ],
    notes: 'Standard 32-bit NEC frame with 9 ms AGC leader pulse and 4.5 ms space.',
  },
  {
    id: 'daikin-ac-cool-22',
    name: 'Daikin Inverter AC (Cool · 22°C · Auto Fan)',
    brand: 'Daikin',
    category: 'AC_UNIT',
    protocol: 'Daikin',
    addressHex: '11 DA 27 00',
    commandHex: 'C5 00 00 D7',
    frequencyHz: 38000,
    dutyCycle: 0.33,
    rawPulsesUs: [
      3650, 1620, 440, 420, 440, 420, 440, 420, 440, 1280, 440, 420, 440, 420, 440, 420,
      440, 1280, 440, 1280, 440, 420, 440, 1280, 440, 1280, 440, 420, 440, 1280, 440, 1280,
      440, 420, 440, 420, 440, 1280, 440, 420, 440, 1280, 440, 1280, 440, 420, 440, 420,
      440, 420, 440, 420, 440, 1280, 440, 420, 440, 420, 440, 1280, 440, 420, 440, 1280,
      440, 420, 440, 29000,
    ],
    notes: 'HVAC remotes send full desired state every press. Use a parametric AC state encoder instead of storing hundreds of static buttons.',
  },
  {
    id: 'noisy-rx-capture',
    name: 'Noisy / Weak Ambient Capture (QA Demo)',
    brand: 'Unknown',
    category: 'FAN',
    protocol: 'RAW',
    addressHex: '00 00 00 00',
    commandHex: '00 00 00 00',
    frequencyHz: 44500,
    dutyCycle: 0.33,
    rawPulsesUs: [
      8400, 4120, 120, 590, 910, 1540, 310, 490, 680, 1820, 140, 620, 740, 450, 510, 1790,
      420, 610, 880, 480, 390, 73000, 550,
    ],
    notes: 'Deliberately noisy capture illustrating short glare spikes, off-nominal carrier, high jitter, and odd trailing edge.',
  },
  {
    id: 'nec-corrupt-tail-recovery',
    name: 'NEC Corrupt Tail (Recovery Demo)',
    brand: 'LG',
    category: 'TV',
    protocol: 'NEC',
    addressHex: '04 00 00 00',
    commandHex: '02 00 00 00',
    frequencyHz: 38000,
    dutyCycle: 0.33,
    rawPulsesUs: [
      9000, 4500, 560, 560, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560,
      560, 560, 560, 1690, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
      560, 1690, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560, 560, 560,
      560, 560, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
      560, 1690, 560, 39500, 0, 120, 0,
    ],
    notes: 'Mirrors capture.py recovery: trailing zero-length glitches are stripped on replay/export when the leading 67-edge NEC frame passes checksum.',
  },
];
