'use strict';
const mahjongFetch=window.fetch.bind(window),mahjongSessionKey='xdplay:mahjong-wild:session-id';
let mahjongSessionId=sessionStorage.getItem(mahjongSessionKey)||'';
sessionStorage.removeItem('mahjongAgencyLaunch');
window.fetch=(input,init={})=>{
 const url=new URL(typeof input==='string'?input:input.url,location.href);
 const protectedPath=(url.pathname.startsWith('/api/agency/')&&url.pathname!=='/api/agency/launch')||['/api/state','/api/spin','/api/last-round','/api/verify','/api/reset'].includes(url.pathname);
 if(url.origin===location.origin&&protectedPath&&mahjongSessionId){const headers=new Headers(init.headers||(input instanceof Request?input.headers:undefined));headers.set('X-XDPLAY-Session',mahjongSessionId);init={...init,headers};}
 return mahjongFetch(input,init);
};
window.SoftTechNavigation.enable();
window.MahjongAgencyReady=(async()=>{
 const params=new URLSearchParams(location.hash.slice(1)),token=params.get('xdplay_launch')||params.get('softtech_launch');
 if(token){mahjongSessionId='';sessionStorage.removeItem(mahjongSessionKey);params.delete('xdplay_launch');params.delete('softtech_launch');history.replaceState(null,'',location.pathname+location.search+(params.size?'#'+params:''));}
 const pending=token;
 if(pending){
  const r=await fetch('/api/agency/launch',{method:'POST',signal:AbortSignal.timeout(15000),credentials:'same-origin',headers:{'Content-Type':'application/json','X-ML-Request':'local-demo'},body:JSON.stringify({token:pending})});
  const d=await r.json();if(!r.ok){if(r.status<500&&r.status!==429)sessionStorage.removeItem('mahjongAgencyLaunch');const e=Error(d.error||'Launch gagal');e.status=r.status;throw e;}
  if(typeof d.session_id!=='string'||!d.session_id)throw Error('Invalid launch session');
  mahjongSessionId=d.session_id;sessionStorage.setItem(mahjongSessionKey,mahjongSessionId);
  window.SoftTechNavigation.update(d);
  sessionStorage.removeItem('mahjongAgencyLaunch');
 }
 const response=await fetch('/api/agency/context',{signal:AbortSignal.timeout(15000),credentials:'same-origin',cache:'no-store'});
 const context=await response.json();if(!response.ok){const e=Error(context.error||'Buka game melalui website agen');e.status=response.status;throw e;}window.SoftTechNavigation.update(context);
 try{
  const {bindNativeDisplay}=await import('/assets/xdplay-sdk/native-display.mjs');
  window.MahjongBindDisplay=envelope=>{
   try{window.XDPlayDisplay=bindNativeDisplay(envelope,'mahjong-wild',window.XDPlayDisplay);}
   catch(error){window.XDPlayDisplayBlocked=true;document.querySelectorAll('#spin-btn,#auto-btn').forEach(button=>button.disabled=true);throw error;}
  };
  window.MahjongBindDisplay(context);
 }catch(error){window.XDPlayDisplayBlocked=true;document.querySelectorAll('#spin-btn,#auto-btn').forEach(button=>button.disabled=true);throw error;}

})();
// The game awaits this promise and displays its error. Keep rejected launches
// from creating an unhandled rejection before deferred renderer scripts load.
window.MahjongAgencyReady.catch(e=>window.SoftTechNavigation.error(e));
