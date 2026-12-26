import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSignalQuality,
  evaluateConservativeRecovery,
  parseRawPulses,
  parseRawPulsesPreserveZeros,
  prontoHexToRaw,
  rawToProntoHex,
  SAMPLE_IR_SIGNALS,
  toElkSmartFrameSummary,
  toFlipperIrFormat,
  toIrplusXmlFormat,
  toLircConfigFormat,
} from './irCodec';

test('rawToProntoHex and prontoHexToRaw round-trip within carrier rounding', () => {
  const sample = SAMPLE_IR_SIGNALS[1]; // NEC Vol Up
  const pronto = rawToProntoHex(sample.rawPulsesUs, sample.frequencyHz);
  assert.ok(pronto.startsWith('0000 '));

  const decoded = prontoHexToRaw(pronto);
  assert.ok(Math.abs(decoded.frequencyHz - sample.frequencyHz) <= 250);
  assert.equal(decoded.pulsesUs.length, sample.rawPulsesUs.length);
  assert.ok(Math.abs(decoded.pulsesUs[0] - sample.rawPulsesUs[0]) <= 60);
});

test('parseRawPulses strips Flipper +/- signs and ignores invalid tokens', () => {
  const parsed = parseRawPulses('+9000 -4500, 560; bad +560');
  assert.deepEqual(parsed, [9000, 4500, 560, 560]);
});

test('evaluateConservativeRecovery recovers intact leading NEC frame and rejects unrecoverable zeros', () => {
  const necCorrupt = SAMPLE_IR_SIGNALS.find((s) => s.id === 'nec-corrupt-tail-recovery');
  assert.ok(necCorrupt);
  const preserved = parseRawPulsesPreserveZeros(necCorrupt.rawPulsesUs.join(' '));
  assert.ok(preserved.includes(0));
  const rec = evaluateConservativeRecovery(preserved);
  assert.equal(rec.state, 'recovered_nec');
  assert.equal(rec.usablePulses.length, 67);

  const bad = evaluateConservativeRecovery([9000, 0, 500, 0, 400, 0]);
  assert.equal(bad.state, 'invalid');
  assert.equal(bad.usablePulses.length, 0);
});

test('toFlipperIrFormat, toLircConfigFormat, and toIrplusXmlFormat produce valid exports', () => {
  const rawOut = toFlipperIrFormat({
    name: 'Power On',
    protocol: 'NEC',
    frequencyHz: 38000,
    pulsesUs: [9000, 4500, 560, 560],
    mode: 'raw',
  });
  assert.match(rawOut, /Filetype: IR signals file/);
  assert.match(rawOut, /type: raw/);
  assert.match(rawOut, /frequency: 38000/);

  const parsedOut = toFlipperIrFormat({
    name: 'Power On',
    protocol: 'NEC',
    addressHex: '04 00 00 00',
    commandHex: '02 00 00 00',
    frequencyHz: 38000,
    pulsesUs: [9000, 4500],
    mode: 'parsed',
  });
  assert.match(parsedOut, /type: parsed/);
  assert.match(parsedOut, /protocol: NEC/);

  const lirc = toLircConfigFormat({
    remoteName: 'boAt Speaker',
    frequencyHz: 38000,
    buttons: [{ label: 'Bass Up', pulsesUs: [9000, 4500, 560, 560] }],
  });
  assert.match(lirc, /begin raw_codes/);
  assert.match(lirc, /name Bass_Up/);

  const xml = toIrplusXmlFormat({
    manufacturer: 'boAt',
    model: 'Soundbar <IR>',
    buttons: [{ label: 'Bass & Treble', pulsesUs: [9000, 4500, 560] }],
  });
  assert.match(xml, /WINLIRC_RAW/);
  assert.match(xml, /Bass &amp; Treble/);
});

test('analyzeSignalQuality passes clean Samsung capture and fails noisy capture', () => {
  const clean = analyzeSignalQuality(SAMPLE_IR_SIGNALS[0].rawPulsesUs, SAMPLE_IR_SIGNALS[0].frequencyHz);
  assert.equal(clean.status, 'pass');
  assert.equal(clean.clipped, false);
  assert.ok(clean.score >= 82);

  const noisy = analyzeSignalQuality(SAMPLE_IR_SIGNALS[3].rawPulsesUs, SAMPLE_IR_SIGNALS[3].frequencyHz);
  assert.equal(noisy.status, 'fail');
  assert.equal(noisy.clipped, true);
  assert.ok(noisy.issues.length >= 3);
});

test('toElkSmartFrameSummary computes USB 64-byte bulk packets and hex preview', () => {
  const summary = toElkSmartFrameSummary(SAMPLE_IR_SIGNALS[0].rawPulsesUs, 37900);
  assert.ok(summary.encodedPayloadBytes > 0);
  assert.ok(summary.usb64BytePackets >= 1);
  assert.match(summary.previewHex, /^88 55/);
});
