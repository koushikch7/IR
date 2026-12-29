'use strict';
// One early preference controller. Identity and actions already exist in HTML.
(()=>{
  const root=document.documentElement,key='ir_console_theme';
  const media=typeof matchMedia==='function'?matchMedia('(prefers-color-scheme: dark)'):null;
  function preference(){try{const v=localStorage.getItem(key);if(v==='dark'||v==='light')return v}catch{}return null}
  function apply(v){root.dataset.theme=v;const b=document.getElementById('siteTheme');if(b)b.setAttribute('aria-checked',String(v==='dark'))}
  function sync(){apply(preference()||(media?.matches?'dark':'light'))}
  sync();
  window.irIdentity=Promise.resolve({username:root.dataset.user||null,role:root.dataset.role==='guest'?null:root.dataset.role});
  if(media?.addEventListener)media.addEventListener('change',()=>{if(!preference())sync()});
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null)sync()});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  document.addEventListener('DOMContentLoaded',()=>{
    apply(root.dataset.theme);
    document.getElementById('siteTheme').onclick=()=>{const v=root.dataset.theme==='dark'?'light':'dark';apply(v);try{localStorage.setItem(key,v)}catch{}};
    const out=document.getElementById('siteLogout');if(out)out.onclick=async()=>{out.disabled=true;try{const r=await fetch('/console/logout',{method:'POST',credentials:'same-origin',headers:{'X-IR-UI':'1'}});if(!r.ok)throw Error();location.replace(['/home','/privacy','/guide'].includes(location.pathname)?location.pathname:'/controller')}catch{const status=document.getElementById('siteIdentity');if(status)status.textContent='Sign out failed. Retry.';out.disabled=false}};
  });
})();
