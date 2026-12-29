import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Minus,
  Plus,
  Power,
  RefreshCw,
  VolumeX,
  Wind,
  Play,
} from 'lucide-react';
import {
  QueuedIrBurst,
  SCENE_MACROS,
  SceneMacro,
  VirtualDeviceState,
} from '../utils/stateEngine';
import {
  SAMPLE_IR_SIGNALS,
  toFlipperIrFormat,
  toIrplusXmlFormat,
  toLircConfigFormat,
} from '../utils/irCodec';

interface RemoteConsoleViewProps {
  devices: VirtualDeviceState[];
  queueLog: QueuedIrBurst[];
  onSendCommand: (
    deviceId: string,
    command: string,
    params?: Record<string, string | number | boolean>,
  ) => void;
  onRunMacro: (macro: SceneMacro) => void;
  onResyncPower: (deviceId: string) => void;
}

const RECONCILE_LABEL: Record<VirtualDeviceState['lastReconciledBy'], string> = {
  assumed: 'Assumed (one-way IR)',
  'lan-ping': 'Verified (LAN ping)',
  'smart-plug': 'Verified (smart plug)',
  manual: 'Verified (manual sync)',
};

export function RemoteConsoleView({
  devices,
  queueLog,
  onSendCommand,
  onRunMacro,
  onResyncPower,
}: RemoteConsoleViewProps) {
  const [activeId, setActiveId] = useState(devices[0]?.id ?? 'living-tv');
  const [exportScope, setExportScope] = useState<'active' | 'all'>('active');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const activeDevice = devices.find((d) => d.id === activeId) ?? devices[0];

  function getExportButtons(device: VirtualDeviceState): Array<{ label: string; pulsesUs: number[]; frequencyHz: number }> {
    const base = SAMPLE_IR_SIGNALS.find((s) => s.category === device.category)?.rawPulsesUs ?? SAMPLE_IR_SIGNALS[1].rawPulsesUs;
    const freq = device.category === 'TV' ? 37900 : 38000;
    const labels =
      device.category === 'AC_UNIT'
        ? ['Power_On', 'Power_Off', 'Temp_Up', 'Temp_Down', 'Mode_Cool', 'Swing']
        : device.category === 'SPEAKER'
          ? ['Power', 'Vol_Up', 'Vol_Down', 'Mute', 'Bass_Up', 'Bass_Down', 'Treble_Up', 'Bass_Boost', 'EQ_Movie']
          : device.category === 'FAN'
            ? ['Power', 'Speed_1', 'Speed_2', 'Speed_3', 'Breeze', 'Timer_2H']
            : device.category === 'PROJECTOR'
              ? ['Power_On', 'Power_Off', 'Vol_Up', 'Vol_Down', 'Mute', 'Keystone_Up', 'Keystone_Down', 'Eco_Mode']
              : ['Power_On', 'Power_Off', 'Vol_Up', 'Vol_Down', 'Mute', 'Ch_Up', 'Ch_Down', 'Home'];
    return labels.map((label, idx) => ({
      label,
      frequencyHz: freq,
      // Vary trailing gap deterministically per button so simulator exports stay unique and inspectable
      pulsesUs: base.map((p, i) => (i === base.length - 1 ? p + idx * 120 : p)),
    }));
  }

  function triggerExport(format: 'json' | 'flipper' | 'lirc' | 'irplus') {
    const targets = exportScope === 'active' ? [activeDevice] : devices;
    const fileStem =
      exportScope === 'active'
        ? activeDevice.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'remote'
        : 'ocrustar-studio-remotes';

    let content = '';
    let ext = 'json';
    let mime = 'application/json';

    if (format === 'json') {
      content = JSON.stringify(
        {
          exportedBy: 'Ocrustar Studio (Simulator Sample Waveforms)',
          generatedAt: new Date().toISOString(),
          devices: targets.map((d) => ({
            id: d.id,
            name: d.name,
            brand: d.brand,
            model: d.model,
            room: d.room,
            category: d.category,
            protocol: d.protocol,
            hasDiscretePower: d.hasDiscretePower,
            buttons: getExportButtons(d).map((b) => ({
              label: b.label,
              frequencyHz: b.frequencyHz,
              pulsesUs: b.pulsesUs,
            })),
          })),
        },
        null,
        2,
      );
      ext = 'json';
      mime = 'application/json';
    } else if (format === 'flipper') {
      const blocks = targets.flatMap((d) =>
        getExportButtons(d).map((b) =>
          toFlipperIrFormat({
            name: `${d.id}_${b.label}`,
            protocol: d.protocol,
            frequencyHz: b.frequencyHz,
            pulsesUs: b.pulsesUs,
            mode: 'raw',
          }),
        ),
      );
      content = blocks.join('\n#\n') + '\n';
      ext = 'ir';
      mime = 'text/plain';
    } else if (format === 'lirc') {
      content = targets
        .map((d) =>
          toLircConfigFormat({
            remoteName: d.name,
            frequencyHz: 38000,
            buttons: getExportButtons(d),
          }),
        )
        .join('\n');
      ext = 'lircd.conf';
      mime = 'text/plain';
    } else {
      const dev = targets[0];
      content = toIrplusXmlFormat({
        manufacturer: dev.brand,
        model: exportScope === 'all' ? `${targets.length} Devices Bundle` : dev.model,
        buttons: targets.flatMap((d) =>
          getExportButtons(d).map((b) => ({
            label: exportScope === 'all' ? `${d.name} - ${b.label}` : b.label,
            pulsesUs: b.pulsesUs,
          })),
        ),
      });
      ext = 'irplus';
      mime = 'application/xml';
    }

    const filename = `${fileStem}.${ext}`;
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setExportNotice(`Exported ${filename} (simulator sample waveforms)`);
    window.setTimeout(() => setExportNotice(null), 3000);
  }

  // Keyboard shortcuts supporting accessible desktop control
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (!activeDevice) return;
      if (e.key === '+' || e.key === '=') {
        if (activeDevice.category === 'AC_UNIT') onSendCommand(activeDevice.id, 'TEMP_UP');
        else if (['TV', 'PROJECTOR', 'SPEAKER', 'SETTOP'].includes(activeDevice.category)) {
          onSendCommand(activeDevice.id, 'VOL_UP');
        }
      } else if (e.key === '-') {
        if (activeDevice.category === 'AC_UNIT') onSendCommand(activeDevice.id, 'TEMP_DOWN');
        else if (['TV', 'PROJECTOR', 'SPEAKER', 'SETTOP'].includes(activeDevice.category)) {
          onSendCommand(activeDevice.id, 'VOL_DOWN');
        }
      } else if (
        e.key.toLowerCase() === 'm' &&
        ['TV', 'PROJECTOR', 'SPEAKER', 'SETTOP'].includes(activeDevice.category)
      ) {
        onSendCommand(activeDevice.id, 'MUTE_TOGGLE');
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeDevice, onSendCommand]);

  function handleHapticSend(command: string, params?: Record<string, string | number | boolean>) {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(12);
      } catch {
        // Ignore on unsupported browsers
      }
    }
    onSendCommand(activeDevice.id, command, params);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Virtual Remote Console & Queue
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Simulate one-way IR control with discrete power preference, external state reconciliation tags, and mutex-serialized macro bursts.
          </p>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap shrink-0">
          Keys: +/- adjust · M mute
        </p>
      </div>

      {/* Appliance Selector Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3" role="tablist" aria-label="Configured appliances">
        {devices.map((dev) => {
          const isSelected = dev.id === activeDevice?.id;
          return (
            <button
              key={dev.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveId(dev.id)}
              className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors duration-100 whitespace-nowrap cursor-pointer ${
                isSelected
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600 dark:border-teal-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800 dark:hover:bg-slate-800'
              }`}
            >
              {dev.name} · {dev.powerOn ? 'On' : 'Off'}
            </button>
          );
        })}
      </div>

      {/* Main Split: Anodized Physical Remote + State / Scenes / Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Physical Dark Metallic Hardware Remote Casing */}
        <div className="lg:col-span-4 flex justify-center">
          <div className="w-full max-w-[300px] rounded-[28px] bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950 border border-slate-700 p-6 text-slate-100 shadow-lg space-y-6">
            {/* Remote Top Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  {activeDevice.brand} · {activeDevice.protocol}
                </p>
                <p className="text-sm font-semibold text-white truncate">{activeDevice.name}</p>
              </div>
              <button
                type="button"
                aria-label={`Toggle power for ${activeDevice.name}`}
                onClick={() =>
                  handleHapticSend(
                    activeDevice.hasDiscretePower
                      ? activeDevice.powerOn
                        ? 'POWER_OFF'
                        : 'POWER_ON'
                      : 'POWER_TOGGLE',
                  )
                }
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  activeDevice.powerOn
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-slate-700 hover:bg-red-600 text-slate-200 hover:text-white'
                }`}
              >
                <Power className="w-5 h-5" />
              </button>
            </div>

            {/* Segmented Hardware Readout */}
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 font-mono tabular-nums">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{activeDevice.powerOn ? 'POWER ON' : 'STANDBY'}</span>
                <span>{activeDevice.hasDiscretePower ? 'DISCRETE' : 'TOGGLE'}</span>
              </div>
              {activeDevice.category === 'AC_UNIT' ? (
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-3xl font-semibold text-teal-400">
                    {activeDevice.targetTempC}°C
                  </span>
                  <span className="text-xs text-slate-300 uppercase">
                    {activeDevice.acMode} · {activeDevice.fanSpeed}
                  </span>
                </div>
              ) : activeDevice.category === 'SPEAKER' ? (
                <div className="mt-2 space-y-1">
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-semibold text-teal-400">
                      {activeDevice.muted ? 'MUTE' : `VOL ${activeDevice.volume}`}
                    </span>
                    <span className="text-xs text-slate-300 uppercase">
                      {activeDevice.eqMode ?? 'movie'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>BASS {activeDevice.bass ?? 5}</span>
                    <span>TREB {activeDevice.treble ?? 5}</span>
                    <span>{activeDevice.bassBoost ? 'BOOST ON' : activeDevice.input}</span>
                  </div>
                </div>
              ) : activeDevice.category === 'FAN' ? (
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-xl font-semibold text-teal-400 uppercase">
                    {activeDevice.fanSpeed}
                  </span>
                  <span className="text-xs text-slate-400">BLDC</span>
                </div>
              ) : (
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-2xl font-semibold text-teal-400">
                    {activeDevice.muted ? 'MUTE' : `VOL ${activeDevice.volume}`}
                  </span>
                  <span className="text-xs text-slate-300">
                    {activeDevice.input ?? `CH ${activeDevice.channel}`}
                  </span>
                </div>
              )}
            </div>

            {/* Controls tailored by device capability */}
            {activeDevice.category === 'AC_UNIT' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    aria-label="Decrease target temperature"
                    onClick={() => handleHapticSend('TEMP_DOWN')}
                    className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-1 text-sm font-medium cursor-pointer"
                  >
                    <Minus className="w-4 h-4" /> Temp
                  </button>
                  <button
                    type="button"
                    aria-label="Increase target temperature"
                    onClick={() => handleHapticSend('TEMP_UP')}
                    className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-1 text-sm font-medium cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Temp
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(['cool', 'dry', 'fan-only', 'heat', 'auto'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleHapticSend('SET_AC_MODE', { mode })}
                      className={`py-2 px-2 rounded-lg text-xs font-medium capitalize border transition-colors cursor-pointer ${
                        activeDevice.acMode === mode
                          ? 'bg-teal-600 border-teal-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleHapticSend('TOGGLE_SWING')}
                    className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      activeDevice.swing
                        ? 'bg-slate-600 border-slate-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    Swing
                  </button>
                </div>
              </div>
            )}

            {activeDevice.category === 'SPEAKER' && (
              <div className="space-y-4">
                {/* Volume & Mute */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleHapticSend('VOL_DOWN')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Vol −
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle Mute"
                    onClick={() => handleHapticSend('MUTE_TOGGLE')}
                    className={`h-11 rounded-lg border flex items-center justify-center cursor-pointer ${
                      activeDevice.muted
                        ? 'bg-amber-600 border-amber-500 text-white'
                        : 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    <VolumeX className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('VOL_UP')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Vol +
                  </button>
                </div>

                {/* Bass & Treble */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleHapticSend('BASS_DOWN')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Bass −
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('BASS_UP')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Bass +
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('TREBLE_DOWN')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Treble −
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('TREBLE_UP')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Treble +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleHapticSend('BASS_BOOST_TOGGLE')}
                  className={`w-full h-10 rounded-lg border text-xs font-medium transition-colors duration-100 cursor-pointer ${
                    activeDevice.bassBoost
                      ? 'bg-teal-600 border-teal-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {activeDevice.bassBoost ? 'Bass Boost On' : 'Bass Boost'}
                </button>

                {/* EQ Modes */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-400">EQ Preset</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['movie', 'music', 'voice'] as const).map((eq) => (
                      <button
                        key={eq}
                        type="button"
                        onClick={() => handleHapticSend('SET_EQ', { eq })}
                        className={`py-2 rounded-md text-[11px] font-medium capitalize border transition-colors duration-100 cursor-pointer ${
                          activeDevice.eqMode === eq
                            ? 'bg-teal-600 border-teal-500 text-white'
                            : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {eq}
                      </button>
                    ))}
                  </div>
                </div>

                {activeDevice.availableInputs && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-400">Input Source</p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeDevice.availableInputs.map((inp) => (
                        <button
                          key={inp}
                          type="button"
                          onClick={() => handleHapticSend('SET_INPUT', { input: inp })}
                          className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors duration-100 cursor-pointer ${
                            activeDevice.input === inp
                              ? 'bg-teal-600 border-teal-500 text-white'
                              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {inp}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeDevice.category === 'FAN' && (
              <div className="grid grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as const).map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => handleHapticSend('SET_FAN_SPEED', { speed })}
                    className={`h-12 rounded-xl text-xs font-medium capitalize border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      activeDevice.fanSpeed === speed
                        ? 'bg-teal-600 border-teal-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <Wind className="w-3.5 h-3.5" />
                    {speed}
                  </button>
                ))}
              </div>
            )}

            {(activeDevice.category === 'TV' || activeDevice.category === 'PROJECTOR' || activeDevice.category === 'SETTOP') && (
              <div className="space-y-4">
                {/* Directional Pad */}
                <div className="grid grid-cols-3 gap-2 max-w-[196px] mx-auto">
                  <div />
                  <button
                    type="button"
                    aria-label="Navigate Up"
                    onClick={() => handleHapticSend('DPAD_UP')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <div />
                  <button
                    type="button"
                    aria-label="Navigate Left"
                    onClick={() => handleHapticSend('DPAD_LEFT')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('DPAD_OK')}
                    className="h-11 rounded-lg bg-slate-700 hover:bg-teal-600 border border-slate-600 text-xs font-semibold cursor-pointer"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    aria-label="Navigate Right"
                    onClick={() => handleHapticSend('DPAD_RIGHT')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <div />
                  <button
                    type="button"
                    aria-label="Navigate Down"
                    onClick={() => handleHapticSend('DPAD_DOWN')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                  <div />
                </div>

                {/* Volume & Channel Controls */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleHapticSend('VOL_UP')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Vol +
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle Mute"
                    onClick={() => handleHapticSend('MUTE_TOGGLE')}
                    className={`h-11 rounded-lg border flex items-center justify-center cursor-pointer ${
                      activeDevice.muted
                        ? 'bg-amber-600 border-amber-500 text-white'
                        : 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    <VolumeX className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('CH_UP')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Ch +
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('VOL_DOWN')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Vol −
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('HOME')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Home
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHapticSend('CH_DOWN')}
                    className="h-11 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Ch −
                  </button>
                </div>

                {activeDevice.category === 'PROJECTOR' && (
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleHapticSend('KEYSTONE_DOWN')}
                      className="h-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium cursor-pointer"
                    >
                      Keystone −
                    </button>
                    <button
                      type="button"
                      onClick={() => handleHapticSend('KEYSTONE_UP')}
                      className="h-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium cursor-pointer"
                    >
                      Keystone +
                    </button>
                    <button
                      type="button"
                      onClick={() => handleHapticSend('TOGGLE_ECO')}
                      className={`h-10 rounded-lg border text-[11px] font-medium transition-colors duration-100 cursor-pointer ${
                        activeDevice.ecoMode
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Eco Mode
                    </button>
                  </div>
                )}

                {activeDevice.availableInputs && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-400">Input Source</p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeDevice.availableInputs.map((inp) => (
                        <button
                          key={inp}
                          type="button"
                          onClick={() => handleHapticSend('SET_INPUT', { input: inp })}
                          className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors duration-100 cursor-pointer ${
                            activeDevice.input === inp
                              ? 'bg-teal-600 border-teal-500 text-white'
                              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {inp}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Discrete vs Toggle Resync Action */}
            <button
              type="button"
              onClick={() => onResyncPower(activeDevice.id)}
              className="w-full py-2 px-3 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Flip Assumed Power (No IR Blast)
            </button>
          </div>
        </div>

        {/* Right Side: Virtual State Reconciliation + Scene Macros + Command Queue Log */}
        <div className="lg:col-span-8 space-y-6">
          {/* Scene Macros */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Multi-Step Scene Macros
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {SCENE_MACROS.map((macro) => (
                <div
                  key={macro.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {macro.name}
                      </h3>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {macro.steps.length} steps
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {macro.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRunMacro(macro)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run {macro.name}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Room Virtual State Table */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Virtual State Reconciliation Table
            </h2>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto bg-white dark:bg-slate-900">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="text-left font-semibold py-2.5 px-4">Appliance</th>
                    <th className="text-left font-semibold py-2.5 px-3">Power</th>
                    <th className="text-left font-semibold py-2.5 px-3">Active State</th>
                    <th className="text-left font-semibold py-2.5 px-4">Confidence Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {devices.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {d.name}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        <span className={d.powerOn ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
                          {d.powerOn ? 'ON' : 'OFF'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {d.category === 'AC_UNIT'
                          ? `${d.targetTempC}°C · ${d.acMode} · ${d.fanSpeed}`
                          : d.category === 'SPEAKER'
                            ? `${d.muted ? 'Muted' : `Vol ${d.volume}`} · Bass ${d.bass} · EQ ${d.eqMode}`
                            : d.category === 'FAN'
                              ? `Speed: ${d.fanSpeed}${d.breezeMode ? ' · Breeze' : ''}`
                              : `${d.muted ? 'Muted' : `Vol ${d.volume}`}${d.input ? ` · ${d.input}` : ` · Ch ${d.channel}`}`}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {RECONCILE_LABEL[d.lastReconciledBy]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Portable Remote Export */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Portable Remote Export
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Download matching JSON, Flipper, LIRC, or IRPLUS files (synthesized simulator sample waveforms).
                </p>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 self-start sm:self-auto shrink-0" role="group" aria-label="Export scope">
                <button
                  type="button"
                  onClick={() => setExportScope('active')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    exportScope === 'active'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Active Device
                </button>
                <button
                  type="button"
                  onClick={() => setExportScope('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    exportScope === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  All Devices
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'json', label: 'Full JSON' },
                { id: 'flipper', label: 'Flipper .ir' },
                { id: 'lirc', label: 'LIRC .lircd.conf' },
                { id: 'irplus', label: 'IRPLUS .irplus' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => triggerExport(item.id as 'json' | 'flipper' | 'lirc' | 'irplus')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  {item.label}
                </button>
              ))}
            </div>
            {exportNotice && (
              <p className="text-xs font-mono text-teal-700 dark:text-teal-400" role="status">
                {exportNotice}
              </p>
            )}
          </section>

          {/* Serialized USB Command Queue Log */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                USB Command Queue Log
              </h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {queueLog.length} recent bursts
              </span>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto bg-white dark:bg-slate-900">
              {queueLog.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Press any button on the remote or run Movie Mode to inspect serialized USB bursts and inter-command delays.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="text-left font-semibold py-2 px-4">Appliance</th>
                      <th className="text-left font-semibold py-2 px-3">Command</th>
                      <th className="text-left font-semibold py-2 px-3">Protocol</th>
                      <th className="text-right font-semibold py-2 px-4">Spacing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {queueLog.slice(0, 12).map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2 px-4 text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {entry.deviceName}
                        </td>
                        <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-400 whitespace-nowrap">
                          {entry.command}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                          {entry.protocol}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {entry.delayBeforeMs} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
