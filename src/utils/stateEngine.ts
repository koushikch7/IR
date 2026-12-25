export type DeviceCategory = 'TV' | 'PROJECTOR' | 'SPEAKER' | 'AC_UNIT' | 'SETTOP' | 'FAN';

export interface VirtualDeviceState {
  id: string;
  name: string;
  room: string;
  category: DeviceCategory;
  brand: string;
  model: string;
  protocol: string;
  transport: 'ir_usb' | 'bluetooth';
  powerOn: boolean;
  hasDiscretePower: boolean;
  lastReconciledBy: 'assumed' | 'lan-ping' | 'smart-plug' | 'manual';
  lastCommandAt: string | null;
  // TV / Projector / STB / Speaker
  volume?: number;
  muted?: boolean;
  input?: string;
  availableInputs?: string[];
  channel?: number;
  // Speaker audio
  bass?: number;
  treble?: number;
  bassBoost?: boolean;
  eqMode?: 'movie' | 'music' | 'voice';
  // Projector
  keystone?: number;
  ecoMode?: boolean;
  // AC
  targetTempC?: number;
  ambientTempC?: number;
  acMode?: 'cool' | 'heat' | 'dry' | 'fan-only' | 'auto';
  swing?: boolean;
  // Fan / AC
  fanSpeed?: 'low' | 'medium' | 'high' | 'auto';
  breezeMode?: boolean;
  fanLightOn?: boolean;
}

export interface QueuedIrBurst {
  id: string;
  deviceId: string;
  deviceName: string;
  command: string;
  priority: 'high' | 'normal';
  delayBeforeMs: number;
  protocol: string;
  discreteUsed: boolean;
  status: 'queued' | 'transmitting' | 'confirmed';
  timestamp: string;
}

export interface SceneMacro {
  id: string;
  name: string;
  description: string;
  steps: Array<{
    deviceId: string;
    command: string;
    delayMs: number;
    params?: Record<string, string | number | boolean>;
  }>;
}

export const INITIAL_DEVICES: VirtualDeviceState[] = [
  {
    id: 'living-projector',
    name: 'Projector',
    room: 'Living Room',
    category: 'PROJECTOR',
    brand: 'Projector IR',
    model: '4K Cinema',
    protocol: 'NEC',
    transport: 'ir_usb',
    powerOn: true,
    hasDiscretePower: true,
    lastReconciledBy: 'smart-plug',
    lastCommandAt: null,
    volume: 35,
    muted: false,
    input: 'HDMI 1',
    availableInputs: ['HDMI 1', 'HDMI 2', 'USB', 'AV'],
    keystone: 0,
    ecoMode: false,
  },
  {
    id: 'boat-speaker',
    name: 'boAt Speaker',
    room: 'Living Room',
    category: 'SPEAKER',
    brand: 'boAt',
    model: 'Soundbar IR',
    protocol: 'NEC',
    transport: 'ir_usb',
    powerOn: true,
    hasDiscretePower: false,
    lastReconciledBy: 'assumed',
    lastCommandAt: null,
    volume: 42,
    muted: false,
    bass: 5,
    treble: 5,
    bassBoost: false,
    eqMode: 'movie',
    input: 'Bluetooth',
    availableInputs: ['Bluetooth', 'HDMI ARC', 'Optical', 'AUX'],
  },
  {
    id: 'living-fan',
    name: 'Ceiling Fan',
    room: 'Living Room',
    category: 'FAN',
    brand: 'Atomberg',
    model: 'Renesa Smart',
    protocol: 'NEC',
    transport: 'ir_usb',
    powerOn: true,
    hasDiscretePower: false,
    lastReconciledBy: 'assumed',
    lastCommandAt: null,
    fanSpeed: 'medium',
    breezeMode: false,
    fanLightOn: false,
  },
  {
    id: 'living-ac',
    name: 'Inverter Split AC',
    room: 'Living Room',
    category: 'AC_UNIT',
    brand: 'Daikin',
    model: 'FTKM50U',
    protocol: 'Daikin',
    transport: 'ir_usb',
    powerOn: false,
    hasDiscretePower: true,
    lastReconciledBy: 'smart-plug',
    lastCommandAt: null,
    targetTempC: 23,
    ambientTempC: 27,
    acMode: 'cool',
    fanSpeed: 'auto',
    swing: true,
  },
  {
    id: 'living-tv',
    name: 'Living Room QLED TV',
    room: 'Living Room',
    category: 'TV',
    brand: 'Samsung',
    model: 'QN65Q80C',
    protocol: 'Samsung32',
    transport: 'ir_usb',
    powerOn: true,
    hasDiscretePower: true,
    lastReconciledBy: 'lan-ping',
    lastCommandAt: null,
    volume: 28,
    muted: false,
    input: 'HDMI 1',
    availableInputs: ['HDMI 1', 'HDMI 2', 'HDMI 3', 'Apple TV', 'Optical'],
    channel: 104,
  },
];

export const SCENE_MACROS: SceneMacro[] = [
  {
    id: 'movie-mode',
    name: 'Movie Mode',
    description: 'Turns on Projector (HDMI 2), switches TV/soundbar, boosts boAt Speaker bass, cools AC to 22°C, and sets Fan low.',
    steps: [
      { deviceId: 'living-projector', command: 'POWER_ON', delayMs: 0 },
      { deviceId: 'living-tv', command: 'POWER_ON', delayMs: 180 },
      { deviceId: 'living-tv', command: 'SET_INPUT', delayMs: 220, params: { input: 'HDMI 2' } },
      { deviceId: 'living-tv', command: 'SET_VOLUME', delayMs: 180, params: { volume: 34 } },
      { deviceId: 'boat-speaker', command: 'BASS_UP', delayMs: 200 },
      { deviceId: 'living-ac', command: 'POWER_ON', delayMs: 260 },
      { deviceId: 'living-ac', command: 'SET_TEMP', delayMs: 220, params: { tempC: 22 } },
      { deviceId: 'living-fan', command: 'SET_FAN_SPEED', delayMs: 200, params: { speed: 'low' } },
    ],
  },
  {
    id: 'night-shutdown',
    name: 'All Off Night',
    description: 'Powers off Projector, TV, and boAt Speaker, sets AC to 25°C quiet cooling, and drops fan to low.',
    steps: [
      { deviceId: 'living-projector', command: 'POWER_OFF', delayMs: 0 },
      { deviceId: 'living-tv', command: 'POWER_OFF', delayMs: 220 },
      { deviceId: 'boat-speaker', command: 'POWER_OFF', delayMs: 200 },
      { deviceId: 'living-ac', command: 'SET_TEMP', delayMs: 240, params: { tempC: 25 } },
      { deviceId: 'living-fan', command: 'SET_FAN_SPEED', delayMs: 180, params: { speed: 'low' } },
    ],
  },
];

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function applyDeviceCommand(
  device: VirtualDeviceState,
  command: string,
  params: Record<string, string | number | boolean> = {},
  nowIso = new Date().toISOString(),
): { next: VirtualDeviceState; discreteUsed: boolean; commandLabel: string } {
  const next: VirtualDeviceState = { ...device, lastCommandAt: nowIso };
  let discreteUsed = false;
  let commandLabel = command;

  switch (command) {
    case 'POWER_ON':
      next.powerOn = true;
      discreteUsed = device.hasDiscretePower;
      commandLabel = device.hasDiscretePower ? 'POWER_ON (discrete)' : 'POWER_TOGGLE (assumed on)';
      break;
    case 'POWER_OFF':
      next.powerOn = false;
      discreteUsed = device.hasDiscretePower;
      commandLabel = device.hasDiscretePower ? 'POWER_OFF (discrete)' : 'POWER_TOGGLE (assumed off)';
      break;
    case 'POWER_TOGGLE':
      next.powerOn = !device.powerOn;
      discreteUsed = false;
      commandLabel = next.powerOn ? 'POWER_TOGGLE (on)' : 'POWER_TOGGLE (off)';
      break;
    case 'VOL_UP':
      next.volume = clamp((device.volume ?? 25) + 2, 0, 100);
      next.muted = false;
      commandLabel = `VOL_UP -> ${next.volume}%`;
      break;
    case 'VOL_DOWN':
      next.volume = clamp((device.volume ?? 25) - 2, 0, 100);
      next.muted = false;
      commandLabel = `VOL_DOWN -> ${next.volume}%`;
      break;
    case 'SET_VOLUME':
      next.volume = clamp(Number(params.volume ?? device.volume ?? 25), 0, 100);
      next.muted = false;
      commandLabel = `SET_VOLUME ${next.volume}%`;
      break;
    case 'MUTE_TOGGLE':
      next.muted = !device.muted;
      commandLabel = next.muted ? 'MUTE_ON' : 'MUTE_OFF';
      break;
    case 'BASS_UP':
      next.bass = clamp((device.bass ?? 5) + 1, 0, 10);
      commandLabel = `BASS_UP -> ${next.bass}`;
      break;
    case 'BASS_DOWN':
      next.bass = clamp((device.bass ?? 5) - 1, 0, 10);
      commandLabel = `BASS_DOWN -> ${next.bass}`;
      break;
    case 'TREBLE_UP':
      next.treble = clamp((device.treble ?? 5) + 1, 0, 10);
      commandLabel = `TREBLE_UP -> ${next.treble}`;
      break;
    case 'TREBLE_DOWN':
      next.treble = clamp((device.treble ?? 5) - 1, 0, 10);
      commandLabel = `TREBLE_DOWN -> ${next.treble}`;
      break;
    case 'BASS_BOOST_TOGGLE':
      next.bassBoost = !device.bassBoost;
      commandLabel = next.bassBoost ? 'BASS_BOOST_ON' : 'BASS_BOOST_OFF';
      break;
    case 'SET_EQ':
      if (['movie', 'music', 'voice'].includes(String(params.eq))) {
        next.eqMode = params.eq as VirtualDeviceState['eqMode'];
        commandLabel = `EQ_MODE ${next.eqMode}`;
      }
      break;
    case 'KEYSTONE_UP':
      next.keystone = clamp((device.keystone ?? 0) + 1, -15, 15);
      commandLabel = `KEYSTONE -> ${next.keystone}`;
      break;
    case 'KEYSTONE_DOWN':
      next.keystone = clamp((device.keystone ?? 0) - 1, -15, 15);
      commandLabel = `KEYSTONE -> ${next.keystone}`;
      break;
    case 'TOGGLE_ECO':
      next.ecoMode = !device.ecoMode;
      commandLabel = next.ecoMode ? 'ECO_ON' : 'ECO_OFF';
      break;
    case 'CH_UP':
      next.channel = clamp((device.channel ?? 1) + 1, 1, 999);
      commandLabel = `CH_UP -> ${next.channel}`;
      break;
    case 'CH_DOWN':
      next.channel = clamp((device.channel ?? 1) - 1, 1, 999);
      commandLabel = `CH_DOWN -> ${next.channel}`;
      break;
    case 'SET_INPUT':
      if (typeof params.input === 'string') {
        next.input = params.input;
        commandLabel = `SET_INPUT ${params.input}`;
      }
      break;
    case 'TEMP_UP':
      next.targetTempC = clamp((device.targetTempC ?? 23) + 1, 16, 30);
      commandLabel = `TEMP_SET ${next.targetTempC}°C`;
      break;
    case 'TEMP_DOWN':
      next.targetTempC = clamp((device.targetTempC ?? 23) - 1, 16, 30);
      commandLabel = `TEMP_SET ${next.targetTempC}°C`;
      break;
    case 'SET_TEMP':
      next.targetTempC = clamp(Number(params.tempC ?? device.targetTempC ?? 23), 16, 30);
      commandLabel = `TEMP_SET ${next.targetTempC}°C`;
      break;
    case 'SET_AC_MODE':
      if (['cool', 'heat', 'dry', 'fan-only', 'auto'].includes(String(params.mode))) {
        next.acMode = params.mode as VirtualDeviceState['acMode'];
        commandLabel = `AC_MODE ${next.acMode}`;
      }
      break;
    case 'TOGGLE_SWING':
      next.swing = !device.swing;
      commandLabel = next.swing ? 'SWING_ON' : 'SWING_OFF';
      break;
    case 'SET_FAN_SPEED':
      if (['low', 'medium', 'high', 'auto'].includes(String(params.speed))) {
        next.fanSpeed = params.speed as VirtualDeviceState['fanSpeed'];
        commandLabel = `FAN_SPEED ${next.fanSpeed}`;
      }
      break;
    case 'TOGGLE_BREEZE':
      next.breezeMode = !device.breezeMode;
      commandLabel = next.breezeMode ? 'BREEZE_ON' : 'BREEZE_OFF';
      break;
    case 'TOGGLE_FAN_LIGHT':
      next.fanLightOn = !device.fanLightOn;
      commandLabel = next.fanLightOn ? 'LIGHT_ON' : 'LIGHT_OFF';
      break;
    default:
      commandLabel = command;
  }

  return { next, discreteUsed, commandLabel };
}

export function planMacroExecution(
  macro: SceneMacro,
  devices: VirtualDeviceState[],
): {
  nextDevices: VirtualDeviceState[];
  queue: QueuedIrBurst[];
  totalDurationMs: number;
} {
  let working = devices.map((d) => ({ ...d }));
  const queue: QueuedIrBurst[] = [];
  let totalDurationMs = 0;

  macro.steps.forEach((step, idx) => {
    const devIndex = working.findIndex((d) => d.id === step.deviceId);
    if (devIndex === -1) return;
    const { next, discreteUsed, commandLabel } = applyDeviceCommand(
      working[devIndex],
      step.command,
      step.params,
    );
    working[devIndex] = next;
    totalDurationMs += step.delayMs + 42;
    queue.push({
      id: `${macro.id}-${idx}-${Date.now()}`,
      deviceId: next.id,
      deviceName: next.name,
      command: commandLabel,
      priority: 'normal',
      delayBeforeMs: step.delayMs,
      protocol: next.protocol,
      discreteUsed,
      status: 'confirmed',
      timestamp: new Date().toISOString(),
    });
  });

  return { nextDevices: working, queue, totalDurationMs };
}
