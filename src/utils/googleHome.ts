import { VirtualDeviceState, SceneMacro, applyDeviceCommand } from './stateEngine';

export interface GoogleSyncDevice {
  id: string;
  type: string;
  traits: string[];
  name: {
    name: string;
    defaultNames: string[];
    nicknames: string[];
  };
  willReportState: boolean;
  roomHint: string;
  deviceInfo: {
    manufacturer: string;
    model: string;
    hwVersion: string;
    swVersion: string;
  };
  attributes?: Record<string, unknown>;
}

function getActionableButtonsForDevice(d: VirtualDeviceState): Array<{ slug: string; label: string }> {
  if (d.category === 'SPEAKER') {
    return [
      { slug: 'bass_up', label: 'Bass Up' },
      { slug: 'bass_down', label: 'Bass Down' },
      { slug: 'treble_up', label: 'Treble Up' },
      { slug: 'bass_boost', label: 'Bass Boost' },
      { slug: 'eq_movie', label: 'EQ Movie' },
    ];
  }
  if (d.category === 'PROJECTOR') {
    return [
      { slug: 'keystone_up', label: 'Keystone Up' },
      { slug: 'keystone_down', label: 'Keystone Down' },
      { slug: 'eco_mode', label: 'Eco Mode' },
      { slug: 'menu', label: 'Menu' },
    ];
  }
  if (d.category === 'FAN') {
    return [
      { slug: 'turbo', label: 'Turbo' },
      { slug: 'breeze', label: 'Breeze Mode' },
      { slug: 'timer_2h', label: 'Timer 2H' },
    ];
  }
  return [];
}

export function buildSyncResponse(
  requestId: string,
  agentUserId: string,
  devices: VirtualDeviceState[],
  scenes: SceneMacro[],
): { requestId: string; payload: { agentUserId: string; devices: GoogleSyncDevice[] } } {
  const mappedDevices: GoogleSyncDevice[] = [];

  for (const d of devices) {
    if (d.category === 'AC_UNIT') {
      mappedDevices.push({
        id: d.id,
        type: 'action.devices.types.AC_UNIT',
        traits: [
          'action.devices.traits.OnOff',
          'action.devices.traits.TemperatureSetting',
          'action.devices.traits.FanSpeed',
        ],
        name: { name: d.name, defaultNames: [`${d.brand} ${d.model}`], nicknames: [d.name] },
        willReportState: true,
        roomHint: d.room,
        deviceInfo: {
          manufacturer: d.brand,
          model: d.model,
          hwVersion: d.transport,
          swVersion: '1.0.0',
        },
        attributes: {
          availableThermostatModes: ['off', 'cool', 'heat', 'dry', 'fan-only', 'auto'],
          thermostatTemperatureUnit: 'C',
          thermostatTemperatureRange: { minThresholdCelsius: 16, maxThresholdCelsius: 30 },
          availableFanSpeeds: {
            speeds: [
              { speed_name: 'low', speed_values: [{ speed_synonym: ['low'], lang: 'en' }] },
              { speed_name: 'medium', speed_values: [{ speed_synonym: ['medium'], lang: 'en' }] },
              { speed_name: 'high', speed_values: [{ speed_synonym: ['high'], lang: 'en' }] },
              { speed_name: 'auto', speed_values: [{ speed_synonym: ['auto'], lang: 'en' }] },
            ],
            ordered: true,
          },
        },
      });
    } else if (d.category === 'SPEAKER') {
      mappedDevices.push({
        id: d.id,
        type: 'action.devices.types.SPEAKER',
        traits: [
          'action.devices.traits.OnOff',
          'action.devices.traits.Volume',
          'action.devices.traits.InputSelector',
          'action.devices.traits.Modes',
          'action.devices.traits.Toggles',
        ],
        name: { name: d.name, defaultNames: [`${d.brand} ${d.model}`], nicknames: [d.name] },
        willReportState: true,
        roomHint: d.room,
        deviceInfo: {
          manufacturer: d.brand,
          model: d.model,
          hwVersion: d.transport,
          swVersion: '1.0.0',
        },
        attributes: {
          volumeMaxLevel: 100,
          volumeCanMuteAndUnmute: true,
          availableInputs: (d.availableInputs ?? ['Bluetooth', 'HDMI ARC', 'Optical', 'AUX']).map((inp) => ({
            key: inp,
            names: [{ name_synonym: [inp], lang: 'en' }],
          })),
          availableModes: [
            {
              name: 'eq',
              name_values: [{ name_synonym: ['eq', 'equalizer', 'sound mode'], lang: 'en' }],
              settings: ['movie', 'music', 'voice'].map((m) => ({
                setting_name: m,
                setting_values: [{ setting_synonym: [m], lang: 'en' }],
              })),
            },
          ],
          availableToggles: [
            { name: 'bass_boost', name_values: [{ name_synonym: ['bass boost'], lang: 'en' }] },
          ],
        },
      });
    } else if (d.category === 'TV' || d.category === 'PROJECTOR') {
      mappedDevices.push({
        id: d.id,
        type: 'action.devices.types.TV',
        traits: [
          'action.devices.traits.OnOff',
          'action.devices.traits.Volume',
          'action.devices.traits.InputSelector',
        ],
        name: { name: d.name, defaultNames: [`${d.brand} ${d.model}`], nicknames: [d.name] },
        willReportState: true,
        roomHint: d.room,
        deviceInfo: {
          manufacturer: d.brand,
          model: d.model,
          hwVersion: d.transport,
          swVersion: '1.0.0',
        },
        attributes: {
          volumeMaxLevel: 100,
          volumeCanMuteAndUnmute: true,
          availableInputs: (d.availableInputs ?? ['HDMI 1', 'HDMI 2']).map((inp) => ({
            key: inp,
            names: [{ name_synonym: [inp], lang: 'en' }],
          })),
        },
      });
    } else if (d.category === 'FAN') {
      mappedDevices.push({
        id: d.id,
        type: 'action.devices.types.FAN',
        traits: ['action.devices.traits.OnOff', 'action.devices.traits.FanSpeed'],
        name: { name: d.name, defaultNames: [`${d.brand} ${d.model}`], nicknames: [d.name] },
        willReportState: true,
        roomHint: d.room,
        deviceInfo: {
          manufacturer: d.brand,
          model: d.model,
          hwVersion: d.transport,
          swVersion: '1.0.0',
        },
        attributes: {
          availableFanSpeeds: {
            speeds: [
              { speed_name: 'low', speed_values: [{ speed_synonym: ['low', 'slow'], lang: 'en' }] },
              { speed_name: 'medium', speed_values: [{ speed_synonym: ['medium'], lang: 'en' }] },
              { speed_name: 'high', speed_values: [{ speed_synonym: ['high', 'fast', 'turbo'], lang: 'en' }] },
            ],
            ordered: true,
          },
        },
      });
    } else {
      mappedDevices.push({
        id: d.id,
        type: 'action.devices.types.SETTOP',
        traits: ['action.devices.traits.OnOff', 'action.devices.traits.Volume', 'action.devices.traits.Channel'],
        name: { name: d.name, defaultNames: [`${d.brand} ${d.model}`], nicknames: [d.name] },
        willReportState: true,
        roomHint: d.room,
        deviceInfo: {
          manufacturer: d.brand,
          model: d.model,
          hwVersion: d.transport,
          swVersion: '1.0.0',
        },
      });
    }

    // Expose custom buttons as dedicated Google Home SCENE entities so every button is voice-actionable
    for (const btn of getActionableButtonsForDevice(d)) {
      const sceneLabel = `${d.name} ${btn.label}`;
      mappedDevices.push({
        id: `btn::${d.id}::${btn.slug}`,
        type: 'action.devices.types.SCENE',
        traits: ['action.devices.traits.Scene'],
        name: { name: sceneLabel, defaultNames: [sceneLabel], nicknames: [sceneLabel] },
        willReportState: false,
        roomHint: d.room,
        deviceInfo: {
          manufacturer: 'Ocrustar IR',
          model: 'Actionable Button',
          hwVersion: d.transport,
          swVersion: '1.0.0',
        },
        attributes: { sceneReversible: false },
      });
    }
  }

  const mappedScenes: GoogleSyncDevice[] = scenes.map((s) => ({
    id: `scene-${s.id}`,
    type: 'action.devices.types.SCENE',
    traits: ['action.devices.traits.Scene'],
    name: { name: s.name, defaultNames: [s.name], nicknames: [s.name] },
    willReportState: false,
    roomHint: 'Living Room',
    deviceInfo: {
      manufacturer: 'Ocrustar Studio',
      model: 'Macro Scene',
      hwVersion: 'Virtual',
      swVersion: '1.0.0',
    },
    attributes: { sceneReversible: false },
  }));

  return {
    requestId,
    payload: {
      agentUserId,
      devices: [...mappedDevices, ...mappedScenes],
    },
  };
}

export function buildQueryResponse(
  requestId: string,
  devices: VirtualDeviceState[],
): { requestId: string; payload: { devices: Record<string, Record<string, unknown>> } } {
  const states: Record<string, Record<string, unknown>> = {};
  for (const d of devices) {
    const base: Record<string, unknown> = {
      online: true,
      status: 'SUCCESS',
      on: d.powerOn,
    };
    if (d.category === 'AC_UNIT') {
      base.thermostatMode = d.powerOn ? (d.acMode ?? 'cool') : 'off';
      base.thermostatTemperatureSetpoint = d.targetTempC ?? 23;
      base.thermostatTemperatureAmbient = d.ambientTempC ?? 27;
      base.currentFanSpeedSetting = d.fanSpeed ?? 'auto';
    } else if (d.category === 'SPEAKER') {
      base.currentVolume = d.volume ?? 40;
      base.isMuted = Boolean(d.muted);
      base.currentInput = d.input ?? 'Bluetooth';
      base.currentModeSettings = { eq: d.eqMode ?? 'movie' };
      base.currentToggleSettings = { bass_boost: Boolean(d.bassBoost) };
    } else if (d.category === 'TV' || d.category === 'PROJECTOR') {
      base.currentVolume = d.volume ?? 25;
      base.isMuted = Boolean(d.muted);
      base.currentInput = d.input ?? 'HDMI 1';
    } else if (d.category === 'FAN') {
      base.currentFanSpeedSetting = d.fanSpeed ?? 'medium';
    } else if (d.category === 'SETTOP') {
      base.currentVolume = d.volume ?? 60;
      base.isMuted = Boolean(d.muted);
      base.currentChannel = d.channel ?? 100;
    }
    states[d.id] = base;
  }

  return { requestId, payload: { devices: states } };
}

export function executeGoogleCommand(
  requestId: string,
  devices: VirtualDeviceState[],
  targetId: string,
  commandName: string,
  params: Record<string, unknown>,
): {
  nextDevices: VirtualDeviceState[];
  response: {
    requestId: string;
    payload: {
      commands: Array<{
        ids: string[];
        status: 'SUCCESS' | 'ERROR';
        states?: Record<string, unknown>;
        errorCode?: string;
      }>;
    };
  };
} {
  const idx = devices.findIndex((d) => d.id === targetId);
  if (idx === -1) {
    return {
      nextDevices: devices,
      response: {
        requestId,
        payload: {
          commands: [{ ids: [targetId], status: 'ERROR', errorCode: 'deviceNotFound' }],
        },
      },
    };
  }

  const working = devices.map((d) => ({ ...d }));
  const current = working[idx];

  let irCommand = 'NOOP';
  let irParams: Record<string, string | number | boolean> = {};

  if (commandName === 'action.devices.commands.OnOff') {
    irCommand = params.on ? 'POWER_ON' : 'POWER_OFF';
  } else if (commandName === 'action.devices.commands.ThermostatTemperatureSetpoint') {
    irCommand = 'SET_TEMP';
    irParams = { tempC: Number(params.thermostatTemperatureSetpoint ?? 23) };
  } else if (commandName === 'action.devices.commands.ThermostatSetMode') {
    const mode = String(params.thermostatMode ?? 'cool');
    if (mode === 'off') {
      irCommand = 'POWER_OFF';
    } else {
      irCommand = 'SET_AC_MODE';
      irParams = { mode };
    }
  } else if (commandName === 'action.devices.commands.setVolume') {
    irCommand = 'SET_VOLUME';
    irParams = { volume: Number(params.volumeLevel ?? 30) };
  } else if (commandName === 'action.devices.commands.mute') {
    irCommand = 'MUTE_TOGGLE';
  } else if (commandName === 'action.devices.commands.SetInput') {
    irCommand = 'SET_INPUT';
    irParams = { input: String(params.newInput ?? 'HDMI 1') };
  } else if (commandName === 'action.devices.commands.SetFanSpeed') {
    irCommand = 'SET_FAN_SPEED';
    irParams = { speed: String(params.fanSpeed ?? 'medium') };
  } else {
    return {
      nextDevices: devices,
      response: {
        requestId,
        payload: {
          commands: [{ ids: [targetId], status: 'ERROR', errorCode: 'functionNotSupported' }],
        },
      },
    };
  }

  const { next } = applyDeviceCommand(current, irCommand, irParams);
  working[idx] = next;

  const states: Record<string, unknown> = { online: true, on: next.powerOn };
  if (next.category === 'AC_UNIT') {
    states.thermostatMode = next.powerOn ? next.acMode : 'off';
    states.thermostatTemperatureSetpoint = next.targetTempC;
    states.currentFanSpeedSetting = next.fanSpeed;
  } else if (next.category === 'SPEAKER') {
    states.currentVolume = next.volume;
    states.isMuted = Boolean(next.muted);
    states.currentInput = next.input;
  } else if (next.category === 'TV' || next.category === 'PROJECTOR') {
    states.currentVolume = next.volume;
    states.isMuted = Boolean(next.muted);
    states.currentInput = next.input;
  } else if (next.category === 'FAN') {
    states.currentFanSpeedSetting = next.fanSpeed;
  }

  return {
    nextDevices: working,
    response: {
      requestId,
      payload: {
        commands: [{ ids: [targetId], status: 'SUCCESS', states }],
      },
    },
  };
}
