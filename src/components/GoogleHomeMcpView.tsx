import { useMemo, useState } from 'react';
import { Copy, Check, Play } from 'lucide-react';
import { buildCt108SyncResponse, buildQueryResponse, buildSyncResponse, executeGoogleCommand } from '../utils/googleHome';
import { SCENE_MACROS, VirtualDeviceState } from '../utils/stateEngine';

interface GoogleHomeMcpViewProps {
  devices: VirtualDeviceState[];
  onApplyGoogleDevices: (nextDevices: VirtualDeviceState[], logLabel: string) => void;
}

const MCP_TOOLS = [
  { name: 'list_devices', scope: 'mcp:read', approval: 'Automatic', description: 'List configured IR appliances, room hints, and current virtual states.' },
  { name: 'send_ir_command', scope: 'mcp:tx', approval: 'Rate-limited', description: 'Enqueue a verified IR command with idempotency key and burst guard.' },
  { name: 'run_scene', scope: 'mcp:tx', approval: 'Rate-limited', description: 'Run a named multi-step macro (e.g., Movie Mode) with inter-command delays.' },
  { name: 'learn_ir_button', scope: 'mcp:learn', approval: 'Human confirm', description: 'Arm the Ocrustar RX window for 3-sample median capture and QA check.' },
  { name: 'identify_remote', scope: 'mcp:read', approval: 'Automatic', description: 'Rank Flipper-IRDB / probonopd/irdb matches from Vision or pulse fingerprint.' },
];

const OAUTH_STEPS = [
  'Google Home opens /oauth/authorize with state, client_id, and pinned Google redirect URI.',
  'Admin signs into IR Console (session cookie scoped with __Host- prefix) and explicitly approves access.',
  'Controller issues a one-time authorization code; /oauth/token accepts both client_secret_basic and client_secret_post.',
  'Server validates the configured random client secret (minimum 8 chars; long random secret recommended) and returns bearer tokens.',
  'SYNC logs count-only diagnostics (appliance count, scene count, timestamp) without tokens, secrets, or raw IR captures.',
];

export function GoogleHomeMcpView({ devices, onApplyGoogleDevices }: GoogleHomeMcpViewProps) {
  const [contractMode, setContractMode] = useState<'ct108' | 'virtual'>('ct108');
  const [activeIntent, setActiveIntent] = useState<'SYNC' | 'QUERY' | 'EXECUTE'>('SYNC');
  const [targetDeviceId, setTargetDeviceId] = useState(devices[1]?.id ?? 'living-ac');
  const [execCommand, setExecCommand] = useState('action.devices.commands.ThermostatTemperatureSetpoint');
  const [tempParam, setTempParam] = useState(21);
  const [volumeParam, setVolumeParam] = useState(32);
  const [inputParam, setInputParam] = useState('HDMI 2');
  const [lastPayload, setLastPayload] = useState<string>(() =>
    JSON.stringify(buildCt108SyncResponse('req-sync-ct108', 'home-owner-01', devices), null, 2),
  );
  const [copied, setCopied] = useState(false);

  const ct108Sync = useMemo(() => buildCt108SyncResponse('req-sync-ct108', 'home-owner-01', devices), [devices]);

  function handleContractSwitch(mode: 'ct108' | 'virtual') {
    setContractMode(mode);
    setActiveIntent('SYNC');
    const res =
      mode === 'ct108'
        ? buildCt108SyncResponse('req-sync-ct108', 'home-owner-01', devices)
        : buildSyncResponse('req-sync-001', 'home-owner-01', devices, SCENE_MACROS);
    setLastPayload(JSON.stringify(res, null, 2));
  }

  function triggerIntent(intent: 'SYNC' | 'QUERY' | 'EXECUTE') {
    setActiveIntent(intent);
    const reqId = `req-${intent.toLowerCase()}-${Date.now().toString().slice(-4)}`;

    if (intent === 'SYNC') {
      const res =
        contractMode === 'ct108'
          ? buildCt108SyncResponse(reqId, 'home-owner-01', devices)
          : buildSyncResponse(reqId, 'home-owner-01', devices, SCENE_MACROS);
      setLastPayload(JSON.stringify(res, null, 2));
      return;
    }

    if (intent === 'QUERY') {
      const res = buildQueryResponse(reqId, devices);
      setLastPayload(JSON.stringify(res, null, 2));
      return;
    }

    let params: Record<string, unknown> = {};
    if (execCommand === 'action.devices.commands.OnOff') params = { on: true };
    else if (execCommand === 'action.devices.commands.ThermostatTemperatureSetpoint') params = { thermostatTemperatureSetpoint: tempParam };
    else if (execCommand === 'action.devices.commands.ThermostatSetMode') params = { thermostatMode: 'cool' };
    else if (execCommand === 'action.devices.commands.setVolume') params = { volumeLevel: volumeParam };
    else if (execCommand === 'action.devices.commands.SetInput') params = { newInput: inputParam };
    else if (execCommand === 'action.devices.commands.SetFanSpeed') params = { fanSpeed: 'high' };

    const { nextDevices, response } = executeGoogleCommand(reqId, devices, targetDeviceId, execCommand, params);
    setLastPayload(JSON.stringify(response, null, 2));
    if (response.payload.commands[0].status === 'SUCCESS') {
      onApplyGoogleDevices(nextDevices, `Google EXECUTE -> ${execCommand.split('.').pop()}`);
    }
  }

  async function copyPayload() {
    try {
      await navigator.clipboard.writeText(lastPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Google Home Fulfillment &amp; MCP Server
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Compare the live CT108 one-way Cloud-to-Cloud SYNC contract against virtual state previews, and review OAuth token handling and MCP tool scopes.
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 self-start md:self-auto shrink-0" role="group" aria-label="Google Home contract mode">
          <button
            type="button"
            onClick={() => handleContractSwitch('ct108')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
              contractMode === 'ct108'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            CT108 One-Way Contract
          </button>
          <button
            type="button"
            onClick={() => handleContractSwitch('virtual')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
              contractMode === 'virtual'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Virtual State Preview
          </button>
        </div>
      </div>

      {/* Count-Only SYNC Diagnostics Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Count-only SYNC diagnostics">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Appliances</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {ct108Sync.counts.appliances}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Button Scenes</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {ct108Sync.counts.scenes}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">State Reporting</p>
          <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-50">
            {contractMode === 'ct108' ? 'Off' : 'Simulated'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Token Auth</p>
          <p className="mt-1 text-lg font-semibold font-mono text-teal-700 dark:text-teal-400">
            Basic or Form
          </p>
        </div>
      </section>

      {/* Interactive Fulfillment Simulator */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['SYNC', 'QUERY', 'EXECUTE'] as const).map((intent) => (
              <button
                key={intent}
                type="button"
                onClick={() => triggerIntent(intent)}
                className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  activeIntent === intent
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                {intent}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={copyPayload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied JSON' : 'Copy Payload'}
          </button>
        </div>

        {/* EXECUTE Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 items-end">
          <div className="md:col-span-4">
            <label htmlFor="gh-device" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Target Device (for EXECUTE)
            </label>
            <select
              id="gh-device"
              value={targetDeviceId}
              onChange={(e) => setTargetDeviceId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.category})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label htmlFor="gh-cmd" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Command
            </label>
            <select
              id="gh-cmd"
              value={execCommand}
              onChange={(e) => setExecCommand(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="action.devices.commands.OnOff">OnOff (true)</option>
              <option value="action.devices.commands.ThermostatTemperatureSetpoint">ThermostatTemperatureSetpoint</option>
              <option value="action.devices.commands.ThermostatSetMode">ThermostatSetMode (cool)</option>
              <option value="action.devices.commands.setVolume">setVolume</option>
              <option value="action.devices.commands.SetInput">SetInput</option>
              <option value="action.devices.commands.SetFanSpeed">SetFanSpeed (high)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            {execCommand === 'action.devices.commands.ThermostatTemperatureSetpoint' && (
              <>
                <label htmlFor="gh-temp" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Temp (°C)
                </label>
                <input
                  id="gh-temp"
                  type="number"
                  min={16}
                  max={30}
                  value={tempParam}
                  onChange={(e) => setTempParam(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </>
            )}
            {execCommand === 'action.devices.commands.setVolume' && (
              <>
                <label htmlFor="gh-vol" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Volume
                </label>
                <input
                  id="gh-vol"
                  type="number"
                  min={0}
                  max={100}
                  value={volumeParam}
                  onChange={(e) => setVolumeParam(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </>
            )}
            {execCommand === 'action.devices.commands.SetInput' && (
              <>
                <label htmlFor="gh-input" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Input
                </label>
                <input
                  id="gh-input"
                  type="text"
                  value={inputParam}
                  onChange={(e) => setInputParam(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </>
            )}
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => triggerIntent('EXECUTE')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 rounded-lg cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Dispatch
            </button>
          </div>
        </div>

        <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-[340px]">
          {lastPayload}
        </pre>
      </section>

      {/* CT108 Native Exposure & Constraints Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            CT108 Native Exposure &amp; Constraints
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            One-way IR: command-only traits, zero fabricated state
          </p>
        </div>
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
              <tr>
                <th className="text-left py-2.5 px-3 font-semibold">Appliance</th>
                <th className="text-left py-2.5 px-3 font-semibold">Traits</th>
                <th className="text-left py-2.5 px-3 font-semibold">CT108 Constraint</th>
                <th className="text-right py-2.5 px-3 font-semibold">Button Scenes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {devices.map((d) => {
                const entry = ct108Sync.payload.devices.find((x) => x.id === d.id);
                const sceneCount = ct108Sync.payload.devices.filter((x) => x.id.startsWith(`btn::${d.id}::`)).length;
                const traits = entry ? entry.traits.map((t) => t.split('.').pop()).join(', ') : 'None (scenes only)';
                const notes: string[] = [];
                if (entry?.attributes?.commandOnlyVolume) notes.push('commandOnlyVolume (±1–5 relative)');
                if (entry?.attributes?.commandOnlyFanSpeed) notes.push('commandOnlyFanSpeed');
                if (entry?.attributes?.commandOnlyOnOff) notes.push('commandOnlyOnOff (discrete pair)');
                else if (entry) notes.push('No discrete power pair');
                else notes.push('Needs discrete power or voice pair');
                return (
                  <tr key={d.id}>
                    <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {d.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-teal-700 dark:text-teal-400 whitespace-nowrap">
                      {traits}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                      {notes.join(' · ')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {sceneCount}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* OAuth Hardening + MCP Tool Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Hardened OAuth 2.0 Flow (CT108)
          </h2>
          <ol className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
            {OAUTH_STEPS.map((step, i) => (
              <li key={i} className="flex gap-3 leading-relaxed">
                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums shrink-0">
                  0{i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              MCP Server Tool Registry (/mcp)
            </h2>
            <span className="text-xs text-slate-500 font-mono">LAN / VPN scoped</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="text-left py-2 px-3 font-semibold">Tool</th>
                  <th className="text-left py-2 px-3 font-semibold">Scope</th>
                  <th className="text-left py-2 px-3 font-semibold">Policy</th>
                  <th className="text-left py-2 px-3 font-semibold">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {MCP_TOOLS.map((tool) => (
                  <tr key={tool.name}>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {tool.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-teal-700 dark:text-teal-400 whitespace-nowrap">
                      {tool.scope}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {tool.approval}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 leading-relaxed">
                      {tool.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
