import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSignalQuality,
  parseRawPulses,
  prontoHexToRaw,
  rawToProntoHex,
  SAMPLE_IR_SIGNALS,
  toElkSmartFrameSummary,
  toFlipperIrFormat,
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

test('toFlipperIrFormat emits valid Flipper raw and parsed headers', () => {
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
