import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDeviceCommand, INITIAL_DEVICES, planMacroExecution, SCENE_MACROS } from './stateEngine';

test('applyDeviceCommand clamps AC temperature to safe bounds and tracks discrete power', () => {
  const ac = INITIAL_DEVICES.find((d) => d.id === 'living-ac')!;
  const { next: turnedOn, discreteUsed } = applyDeviceCommand(ac, 'POWER_ON');
  assert.equal(turnedOn.powerOn, true);
  assert.equal(discreteUsed, true);

  const { next: tooCold } = applyDeviceCommand(turnedOn, 'SET_TEMP', { tempC: 10 });
  assert.equal(tooCold.targetTempC, 16);

  const { next: tooHot } = applyDeviceCommand(turnedOn, 'SET_TEMP', { tempC: 40 });
  assert.equal(tooHot.targetTempC, 30);
});

test('applyDeviceCommand flags toggle fallback and clamps boAt speaker bass', () => {
  const speaker = INITIAL_DEVICES.find((d) => d.id === 'boat-speaker')!;
  const { next, discreteUsed, commandLabel } = applyDeviceCommand(speaker, 'POWER_OFF');
  assert.equal(next.powerOn, false);
  assert.equal(discreteUsed, false);
  assert.match(commandLabel, /TOGGLE/);

  const { next: bassUp } = applyDeviceCommand(speaker, 'BASS_UP');
  assert.equal(bassUp.bass, 6);
});

test('planMacroExecution sequences Movie Mode steps with inter-command delays', () => {
  const movie = SCENE_MACROS.find((m) => m.id === 'movie-mode')!;
  const result = planMacroExecution(movie, INITIAL_DEVICES);
  assert.equal(result.queue.length, movie.steps.length);
  assert.ok(result.totalDurationMs > 1000);

  const tv = result.nextDevices.find((d) => d.id === 'living-tv')!;
  const ac = result.nextDevices.find((d) => d.id === 'living-ac')!;
  const fan = result.nextDevices.find((d) => d.id === 'living-fan')!;
  assert.equal(tv.input, 'HDMI 2');
  assert.equal(tv.volume, 34);
  assert.equal(ac.powerOn, true);
  assert.equal(ac.targetTempC, 22);
  assert.equal(fan.fanSpeed, 'low');
});
