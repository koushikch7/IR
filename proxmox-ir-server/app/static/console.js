'use strict';

const $ = (id) => document.getElementById(id);
let devices = [];
let busy = false;

// Accessible in-page modal dialogs (replaces browser alert/confirm/prompt)
function openDialog({ title, message, confirmText = 'Confirm', cancelText = 'Cancel', danger = false, inputLabel = '', defaultValue = '', requireMatch = '' }) {
  const dlg = $('appDialog');
  if (typeof dlg?.showModal !== 'function') {
    const text = title + '\n\n' + message;
    if (!inputLabel) return Promise.resolve(window.confirm(text));
    const answer = window.prompt(text + '\n' + inputLabel, defaultValue);
    if (answer == null || (requireMatch && answer !== requireMatch)) return Promise.resolve(null);
    return Promise.resolve(answer.trim());
  }
  const inputWrap = $('dlgInputWrap');
  const input = $('dlgInput');
  const okBtn = $('dlgOk');
  $('dlgTitle').textContent = title;
  $('dlgMessage').textContent = message;
  okBtn.textContent = confirmText;
  okBtn.className = danger ? 'danger' : 'primary';
  $('dlgCancel').textContent = cancelText;
  inputWrap.hidden = !inputLabel;
  if (inputLabel) {
    $('dlgInputLabel').textContent = inputLabel;
    input.value = defaultValue;
    okBtn.disabled = Boolean(requireMatch && input.value !== requireMatch);
    input.oninput = () => {
      okBtn.disabled = Boolean(requireMatch && input.value !== requireMatch);
    };
  } else {
    input.oninput = null;
    okBtn.disabled = false;
  }

  return new Promise((resolve) => {
    const finish = (value) => {
      dlg.onclose = null;
      $('dlgCancel').onclick = null;
      $('dlgForm').onsubmit = null;
      if (dlg.open) dlg.close();
      resolve(value);
    };
    $('dlgCancel').onclick = () => finish(null);
    dlg.onclose = () => resolve(null);
    $('dlgForm').onsubmit = (e) => {
      e.preventDefault();
      if (requireMatch && input.value !== requireMatch) return;
      finish(inputLabel ? input.value.trim() : true);
    };
    dlg.showModal();
    if (inputLabel) setTimeout(() => input.focus(), 20);
  });
}

window.uiConfirm = async (title, message, confirmText = 'Continue', danger = false) =>
  (await openDialog({ title, message, confirmText, danger })) === true;

window.uiPrompt = (title, message, inputLabel, defaultValue = '', confirmText = 'Save') =>
  openDialog({ title, message, inputLabel, defaultValue, confirmText });

window.uiTypeConfirm = async (title, message, requiredText, confirmText = 'Delete') =>
  (await openDialog({
    title,
    message,
    inputLabel: `Type "${requiredText}" to confirm`,
    confirmText,
    danger: true,
    requireMatch: requiredText,
  })) === requiredText;

async function api(path, data) {
  const res = await fetch(
    path,
    data === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-IR-UI': '1' },
          body: JSON.stringify(data),
        },
  );
  if (res.status === 401) {
    $('notice').textContent = 'Your session expired. Reload the page to sign in again.';
    throw Error('Sign in required (401)');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg = typeof body.detail === 'string'
      ? body.detail
      : Array.isArray(body.detail)
        ? body.detail.map((z) => `${(z.loc||[]).slice(-1)[0]}: ${z.msg}`).join('; ')
        : `Request failed (${res.status}).`;
    throw Error(msg);
  }
  return res.json();
}

function show(name) {
  if(name==='studio' && !['owner','admin'].includes(document.documentElement.dataset.role))name='remote';
  for (const s of document.querySelectorAll('main > section')) {
    s.hidden = s.id !== name;
  }
  for (const b of document.querySelectorAll('[data-tab]')) {
    b.setAttribute('aria-current', String(b.dataset.tab === name));
  }
  $('notice').textContent = '';
}

document.querySelectorAll('[data-tab]').forEach((b) => {
  b.onclick = () => show(b.dataset.tab);
});

function captureLabel(btn) {
  if (btn.capture_state === 'invalid') return 'Needs re-learn';
  if (btn.capture_state === 'recovered_nec') return 'Recovered NEC';
  if (btn.capture_state === 'usable' || btn.learned) return 'Ready';
  return 'Not learned';
}

const selected = () => devices.find((x) => x.id === $('device').value);

function buttons(key) {
  const list = selected()?.buttons || [];
  $('button').replaceChildren(
    ...list.map((b) => new Option(`${b.label} · ${captureLabel(b)}`, b.key_slug)),
  );
  if (key && [...$('button').options].some((b) => b.value === key)) {
    $('button').value = key;
  }
  $('capture').disabled = busy || !$('button').value;
}

$('device').onchange = () => buttons();

async function reload(dev = $('sdev')?.value || $('device').value, key = $('button').value) {
  devices = (await api('/api/v1/devices')).devices;
  $('device').replaceChildren(...devices.map((d) => new Option(d.name, d.id)));
  if (devices.some((d) => d.id === dev)) $('device').value = dev;
  buttons(key);
}

const route = (d, b, op) =>
  `/api/v1/devices/${encodeURIComponent(d)}/buttons/${encodeURIComponent(b)}/${op}`;

$('capture').onclick = async () => {
  if (busy) return;
  const d = selected();
  const key = $('button').value;
  const b = d?.buttons.find((k) => k.key_slug === key);
  if (!b) {
    $('result').textContent = 'Select a device and a button before listening.';
    return;
  }
  if (b.learned) {
    const ok = await window.uiConfirm(
      `Replace "${b.label}"?`,
      'A successful capture replaces this saved signal. Failed or zero-length captures keep the previous recording.',
      'Start listening',
    );
    if (!ok) return;
  }
  if ($('edit').disabled) return;
  busy = true; $('edit').disabled=true;
  $('capture').disabled = $('device').disabled = $('button').disabled = true;
  let left = 8;
  const tick = () => {
    $('result').textContent = left > 0
      ? `Listening for ${d.name} · ${b.label}. Press the physical button once (${left--} s remaining).`
      : 'Finishing capture…';
  };
  tick();
  const timer = setInterval(tick, 1000);
  try {
    const r = await api(route(d.id, key, 'learn'), {});
    clearInterval(timer);
    const issueText = Array.isArray(r.issues) && r.issues.length ? ` Notes: ${r.issues.join(' ')}` : '';
    $('result').textContent = `Saved ${b.label}. Quality: ${r.quality_status} (${r.quality_score}/100).${issueText}`;
    try {
      await reload(d.id, key);
    } catch {
      $('notice').textContent = 'Capture saved, but the button list could not refresh. Reload the page.';
    }
  } catch (e) {
    $('result').textContent = `Not saved: ${e.message}. Aim directly at the receiver and try again.`;
  } finally {
    clearInterval(timer);
    busy = false; $('edit').disabled=false;
    $('device').disabled = $('button').disabled = false;
    buttons(key);
  }
};

function form(id, fn) {
  $(id).onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('button[type="submit"], button:not([type])');
    if (btn) btn.disabled = true;
    try {
      await fn(Object.fromEntries(new FormData(f)), f);
    } catch (err) {
      $('notice').textContent = err.message;
    } finally {
      if (btn) btn.disabled = false;
    }
  };
}

let profiles=[],starterRequest=0;
async function loadStarters(){const seq=++starterRequest,sel=$('starterChoice');try{const result=await api('/studio/starters');if(seq!==starterRequest)return;const old=sel.value;profiles=result.profiles;sel.replaceChildren(new Option('Blank remote',''));for(const [prefix,title] of [['preset:','Starter layouts'],['copy:','Copy learned remote']]){const g=document.createElement('optgroup');g.label=title;for(const p of profiles.filter(x=>x.id.startsWith(prefix)))g.append(new Option(p.label,p.id));sel.append(g)}if(profiles.some(p=>p.id===old))sel.value=old;starterSummary()}catch{if(!profiles.length)$('starterHint').textContent='Starter catalog unavailable. Blank setup still works.'}}
function starterSummary(){const p=profiles.find(x=>x.id===$('starterChoice').value);$('newdevcat').disabled=!!p;$('newdevcat').hidden=$('typeLabel').hidden=!!p;$('starterHint').textContent=!p?'Create a blank remote and add buttons later.':p.id.startsWith('copy:')?`${p.ready} usable signals will be copied. Use this only for the same model. Your source remote stays untouched. Voice starts off.`:`${p.total} labeled buttons and a starter layout. Learn the physical remote once; this template does not contain manufacturer codes. Voice starts off.`}
$('starterChoice').onchange=starterSummary;$('adddevice').closest('details').addEventListener('toggle',e=>{if(e.currentTarget.open)loadStarters()});
form('adddevice', async (v, f) => {
  const source=$('starterChoice').value;
  const result=await window.studioCreateRemote(async()=>{
    if(source){const r=await api('/studio/starters',{name:v.name,room:v.room,source});return {id:r.id,msg:`${v.name} created: ${r.ready}/${r.total} controls ready.`}}
    const {device}=await api('/api/v1/devices',v);return {id:device.id,msg:`${device.name} created.`};
  });
  if(!result)return;
  f.reset();starterSummary();f.closest('details').open=false;
  $('notice').textContent=result.msg+(result.opened?' This remote is selected.':' Saved, but could not open it. ');
  if(!result.opened){const retry=document.createElement('button');retry.type='button';retry.textContent='Open created remote';retry.onclick=async()=>{if(await window.studioRetryOpen(result.id))$('notice').textContent='Created remote is now open.'};$('notice').append(retry)}
});

form('addbutton', async (v, f) => {
  const d = selected();
  if (!d) throw Error('Choose a device first.');
  const { button } = await api(`/api/v1/devices/${encodeURIComponent(d.id)}/buttons`, v);
  await reload(d.id, button.key_slug);
  f.reset();
  $('notice').textContent = `Button "${button.label}" ready. Click Start listening to capture it.`;
});

async function gstatus() {
  const g = await api('/console/google');
  $('gstatus').textContent = g.configured
    ? 'Credentials saved locally. Finish account linking in the Google Home app and say “Hey Google, sync my devices”.'
    : 'Not configured yet. Enter your Google project ID, client ID, and client secret below.';
  $('gform').elements.project.value = g.project || '';
  $('gform').elements.client.value = g.client || '';
}

form('gform', async (v, f) => {
  await api('/console/google', v);
  f.elements.secret.type = 'password';
  f.elements.secret.value = '';
  f.elements.password.value = '';
  await gstatus();
  $('notice').textContent = 'Google Home linking settings saved.';
});

form('pform', async (v, f) => {
  if (v.again !== v.new_password) throw Error('New passwords do not match.');
  delete v.again;
  await api('/console/password', v);
  f.reset();
  $('notice').textContent = 'App password changed. Older sessions have been signed out.';
});

// Build HTTPS endpoint rows with one-click copy buttons
for (const [name, path] of [
  ['Authorization URL', '/oauth/authorize'],
  ['Token URL', '/oauth/token'],
  ['Fulfillment URL', '/api/v1/google/fulfillment'],
]) {
  const row = document.createElement('div');
  row.className = 'endpoint-row';
  const left = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = name + ': ';
  const code = document.createElement('code');
  const fullUrl = location.origin + path;
  code.textContent = fullUrl;
  left.append(strong, code);

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'ghost';
  copyBtn.textContent = 'Copy';
  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      copyBtn.textContent = 'Copied';
      setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
    } catch {
      $('notice').textContent = 'Select and copy the URL manually.';
    }
  };
  row.append(left, copyBtn);
  $('urls').append(row);
}

$('generateGoogleSecret').onclick = () => {
  const el = $('gform').elements.secret;
  el.type = 'text';
  el.value = Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
  $('notice').textContent = 'Generated a new secret. Copy it into your Google Home Developer Console before saving.';
};

function updateHardware() {
  return api('/readyz')
    .then((h) => {
      $('hw').textContent = h.ir_hardware.connected
        ? (h.ir_hardware.transport==='mock'?'Simulated IR':`USB ready · ${h.ir_hardware.driver_mode}`)
        : 'USB offline';
    })
    .catch(() => {
      $('hw').textContent = 'USB check failed';
    });
}

window.irIdentity.then(me=>Promise.all([reload(), me.role==='owner'?gstatus():null,me.role==='owner'?updateHardware():null])).catch((e) => {
  $('notice').textContent = e.message;
});

setInterval(() => {
  if (!document.hidden && document.documentElement.dataset.role==='owner') updateHardware();
}, 10000);
