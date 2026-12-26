import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCt108SyncResponse, buildQueryResponse, buildSyncResponse, executeGoogleCommand } from './googleHome';
import { INITIAL_DEVICES, SCENE_MACROS } from './stateEngine';

test('buildSyncResponse maps devices, scenes, and actionable button scenes', () => {
  const sync = buildSyncResponse('req-1', 'user-1', INITIAL_DEVICES, SCENE_MACROS);
  assert.equal(sync.requestId, 'req-1');
  assert.ok(sync.payload.devices.length > INITIAL_DEVICES.length + SCENE_MACROS.length);

  const ac = sync.payload.devices.find((d) => d.id === 'living-ac');
  assert.equal(ac?.type, 'action.devices.types.AC_UNIT');
  assert.ok(ac?.traits.includes('action.devices.traits.TemperatureSetting'));

  const bassUpScene = sync.payload.devices.find((d) => d.id === 'btn::boat-speaker::bass_up');
  assert.equal(bassUpScene?.type, 'action.devices.types.SCENE');

  const scene = sync.payload.devices.find((d) => d.id === 'scene-movie-mode');
  assert.equal(scene?.type, 'action.devices.types.SCENE');
});

test('buildCt108SyncResponse enforces one-way CT108 traits and count-only summary', () => {
  const sync = buildCt108SyncResponse('req-ct', 'user-1', INITIAL_DEVICES);
  assert.ok(sync.counts.appliances >= 4);
  assert.ok(sync.counts.scenes >= 8);
  const speaker = sync.payload.devices.find((d) => d.id === 'boat-speaker');
  assert.equal(speaker?.willReportState, false);
  assert.equal(speaker?.attributes?.commandOnlyVolume, true);
  assert.equal(speaker?.traits.includes('action.devices.traits.OnOff'), false);
  const proj = sync.payload.devices.find((d) => d.id === 'living-projector');
  assert.equal(proj?.attributes?.commandOnlyOnOff, true);
});

test('buildQueryResponse projects AC and TV state cleanly', () => {
  const query = buildQueryResponse('req-2', INITIAL_DEVICES);
  assert.equal(query.payload.devices['living-tv'].currentInput, 'HDMI 1');
  assert.equal(query.payload.devices['living-ac'].thermostatMode, 'off');
});

test('executeGoogleCommand updates state and handles missing devices gracefully', () => {
  const ok = executeGoogleCommand('req-3', INITIAL_DEVICES, 'living-ac', 'action.devices.commands.ThermostatTemperatureSetpoint', {
    thermostatTemperatureSetpoint: 21,
  });
  assert.equal(ok.response.payload.commands[0].status, 'SUCCESS');
  assert.equal(ok.nextDevices.find((d) => d.id === 'living-ac')?.targetTempC, 21);

  const missing = executeGoogleCommand('req-4', INITIAL_DEVICES, 'ghost-device', 'action.devices.commands.OnOff', { on: true });
  assert.equal(missing.response.payload.commands[0].status, 'ERROR');
  assert.equal(missing.response.payload.commands[0].errorCode, 'deviceNotFound');
});
