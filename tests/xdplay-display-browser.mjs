import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const cfg={"game":"mahjong-wild","command":"python","fixture":"tests/xdplay_fixture_server.py","page":"/","spin":"#spin-btn","boot":"#soft-tech-continue","overlay":"#soft-tech-splash","balance":"#balance","stake":"#bet-value","win":"#last-win","endpoint":"/api/spin","phases":1,"originalStake":"1","displayStake":"100","sdk":"web/assets/xdplay-sdk","generatedPattern":"^(?:mahjong_legend/server\\.py|web/(?:index\\.html|sw\\.js)|web/assets/(?:locked-v08|approved-v082|portrait-v085|fullframe-v086|studio-v090)/)","runtimeAssets":["web/assets/studio-v090/game.js","agency-client.js","web/index.html"]};
const repo=fileURLToPath(new URL('../',import.meta.url)),out=new URL('../qa-artifacts/xdplay-beta01/',import.meta.url);
await mkdir(out,{recursive:true});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
const sourceChanges=execFileSync('git',['status','--porcelain','--untracked-files=all'],{cwd:repo,encoding:'utf8'}).trimEnd().split('\n').filter(Boolean);
const generatedPath=new RegExp(cfg.generatedPattern);
const unexpectedSourceChanges=sourceChanges.filter(line=>!generatedPath.test(line.slice(3)));
if(process.env.XDPLAY_SOURCE_TREE_DIRTY_BEFORE_BUILD==='false')assert.deepEqual(unexpectedSourceChanges,[],'Source changed outside the explicit asset-build paths');
async function fixture(mode){
 const listener=createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');
 const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
 const child=spawn(cfg.command,[cfg.fixture,'--port',String(port),'--mode',mode],{cwd:repo,stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',data=>logs+=data);child.stderr.on('data',data=>logs+=data);
 const origin='http://127.0.0.1:'+port;
 for(let i=0;i<200;i++){
  if(child.exitCode!==null)throw Error('Fixture exited: '+logs);
  try{if((await fetch(origin+'/__qa/proof')).ok)return {origin,child,logs:()=>logs};}catch{}
  await pause(100);
 }
 child.kill();throw Error('Fixture startup timed out: '+logs);
}
async function stop(child){if(child.exitCode!==null)return;child.kill('SIGTERM');await Promise.race([once(child,'exit'),pause(4000)]);if(child.exitCode===null)child.kill('SIGKILL');}
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const results=[];
async function capture(page,name){
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',out)),fullPage:true});
 const preview=await page.screenshot({path:fileURLToPath(new URL(name+'-preview.jpg',out)),type:'jpeg',quality:68,fullPage:true});
 const encoded=preview.toString('base64'),size=6000,chunks=Math.ceil(encoded.length/size);
 console.log('XDPLAY_SCREENSHOT_META '+JSON.stringify({name,mime_type:'image/jpeg',sha256:createHash('sha256').update(preview).digest('hex'),bytes:preview.length,chunks}));
 for(let index=0;index<chunks;index++)console.log('XDPLAY_SCREENSHOT_CHUNK '+name+' '+index+' '+encoded.slice(index*size,(index+1)*size));
}

const cases=[['desktop-v2','v2',{width:1440,height:1000}],['mobile-v2','v2',{width:390,height:844}],
 ...(['uno-luck','mahjong-wild'].includes(cfg.game)?[['winning-v2','win',{width:1440,height:1000}]]:[]),
 ...(cfg.game==='skygate-5000'?[['symbol-v2','symbol',{width:1440,height:1000}]]:[]),
 ['desktop-legacy','legacy',{width:1440,height:1000}],['malformed-v2','malformed',{width:390,height:844}]];
try{
 for(const [name,mode,viewport] of cases){
  const isV2=['v2','win','symbol'].includes(mode),symbol=mode==='symbol'?'<b>TC</b>':'Rp';
  const server=await fixture(mode),page=await browser.newPage({viewport,reducedMotion:'reduce'});
  page.setDefaultTimeout(45000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  try{
   const rejectedLaunch=mode==='malformed'?page.waitForResponse(response=>response.url().endsWith('/api/agency/launch')&&response.request().method()==='POST'):null;
   await page.goto(server.origin+cfg.page+'#softtech_launch='+'a'.repeat(48));
   if(mode==='malformed'){
    assert.equal((await rejectedLaunch).status(),409);
    await page.waitForFunction(selector=>Boolean(document.querySelector(selector)?.disabled),cfg.spin);
    const proof=await fetch(server.origin+'/__qa/proof').then(response=>response.json());
    assert.equal(proof.calls.length,0);assert.equal(await page.evaluate(()=>Boolean(window.XDPlayDisplay)),false);
    results.push({name,rejected_before_wallet:true,wallet_calls:0});
   }else{
    if(isV2)await page.waitForFunction(()=>Boolean(window.XDPlayDisplay));
    await page.locator(cfg.boot).click();await page.locator(cfg.overlay).waitFor({state:'hidden',timeout:60000});
    await page.waitForFunction(selector=>{const button=document.querySelector(selector);return !button.disabled&&!button.classList.contains('busy');},cfg.spin);
    const balance=await page.locator(cfg.balance).innerText(),stake=await page.locator(cfg.stake).innerText();
    if(isV2){assert.equal(balance,symbol+' 1.000.000');assert.equal(stake,symbol+' '+cfg.displayStake);}
    else{assert.doesNotMatch(balance,/Rp/);assert.equal(await page.evaluate(()=>Boolean(window.XDPlayDisplay)),false);}
    if(isV2&&cfg.game==='skygate-5000'){
     assert.equal(await page.locator('#anteFeature').isDisabled(),true);
     await page.evaluate(()=>document.querySelector('#anteFeature').click());
     assert.equal(await page.locator(cfg.stake).innerText(),symbol+' '+cfg.displayStake);
    }
    for(let phase=0;phase<cfg.phases;phase++){
     const received=page.waitForResponse(response=>response.url().endsWith(cfg.endpoint)&&response.request().method()==='POST');
     await page.locator(cfg.spin).click();const response=await received;
     assert.equal(response.status(),200,await response.text());
     if(mode==='win'&&phase===2){
      await page.waitForFunction(()=>document.querySelector('#celebration-amount').textContent==='PAYOUT Rp 5.000 · WIN +Rp 2.500');
      await capture(page,'winning-celebration');
      await page.locator('#celebration-continue').click();
     }
     await page.waitForFunction(selector=>{const button=document.querySelector(selector);return !button.disabled&&!button.classList.contains('busy');},cfg.spin);
    }
    const proof=await fetch(server.origin+'/__qa/proof').then(response=>response.json());
    assert.equal(proof.calls.length,2);assert.equal(proof.calls[0].action,'reserve');assert.equal(proof.calls[0].stake,cfg.originalStake);
    assert.equal(proof.calls[1].action,'settle');assert.equal(proof.rounds.length,1);assert.equal(proof.rounds[0].settled,true);
    if(mode==='win'){if(cfg.game==='uno-luck')assert.equal(proof.calls[1].payout,'50');else assert.ok(BigInt(proof.calls[1].payout)>0n,'Winning fixture must settle a positive native payout');}
    if(isV2){
     const expected=await page.evaluate(proof=>({balance:window.XDPlayDisplay.format(proof.balance_minor),win:window.XDPlayDisplay.format(proof.calls[1].payout)}),proof);
     assert.equal(await page.locator(cfg.balance).innerText(),expected.balance);assert.equal(await page.locator(cfg.win).innerText(),expected.win);
     const stored=await page.evaluate(()=>window.XDPlayDisplay.snapshot);
     assert.equal(stored.game_id,cfg.game);assert.equal(stored.operator_id,'op_v2test_native');assert.equal(stored.currency_display.version,1);
     if(mode==='symbol'){
      await page.locator('#menu').click();await page.locator('#history').click();
      assert.match(await page.locator('#historyRows').innerText(),/<b>TC<\/b>/);
      assert.equal(await page.locator('#historyRows span b, #historyRows img').count(),0);await page.locator('#closeHistory').click();
     }
     if(mode==='win')await capture(page,'winning-settled-v2');
     await page.reload();await page.waitForFunction(()=>Boolean(window.XDPlayDisplay));
     await page.locator(cfg.boot).click();await page.locator(cfg.overlay).waitFor({state:'hidden',timeout:60000});
     await page.waitForFunction(({selector,text})=>document.querySelector(selector).textContent===text,{selector:cfg.balance,text:expected.balance});
    }
    assert.deepEqual(errors,[],name+' page errors');
    results.push({name,original_stake_minor:proof.calls[0].stake,settled_payout_minor:proof.calls[1].payout,balance_minor:proof.balance_minor,
     settled_rounds:1,source:'actual native HTTP + SQLite + engine; synthetic wallet fixture',outcome_source:proof.outcome_source||'actual native engine outcome'});
   }
   await capture(page,name);
  }catch(error){await capture(page,name+'-failure');throw Error(cfg.game+' '+name+': '+error.message+'\n'+server.logs());}
  finally{await page.close();await stop(server.child);}
 }
 const hash=async path=>createHash('sha256').update(await readFile(new URL('../'+path,import.meta.url))).digest('hex');
 const generated=await Promise.all(sourceChanges.map(async line=>({path:line.slice(3),status:line.slice(0,2),sha256:await hash(line.slice(3))})));
 await writeFile(new URL('native-display-proof.json',out),JSON.stringify({
  schema_version:1,passed:true,game_id:cfg.game,source_commit:sourceCommit,source_tree_dirty:sourceChanges.length>0,
  source_tree_dirty_before_build:process.env.XDPLAY_SOURCE_TREE_DIRTY_BEFORE_BUILD===undefined?null:process.env.XDPLAY_SOURCE_TREE_DIRTY_BEFORE_BUILD==='true',
  source_changes_after_build:sourceChanges,only_expected_generated_changes:unexpectedSourceChanges.length===0,
  generated_files_after_build:generated,generated_tracked_files:generated.filter(file=>file.status!=='??'),
  runtime_assets_sha256:Object.fromEntries(await Promise.all(cfg.runtimeAssets.map(async path=>[path,await hash(path)]))),
  sdk_sha256:Object.fromEntries(await Promise.all(['game-display.mjs','currency-display.mjs'].map(async name=>[name,await hash(cfg.sdk+'/'+name)]))),
  renderer:'actual-native-game',transport:'loopback fixture',results,commercial_invoice_eligible:false,live_deployment_tested:false,
 },null,2)+'\n');
 console.log('XDPLAY_PROOF '+JSON.stringify(JSON.parse(await readFile(new URL('native-display-proof.json',out),'utf8'))));
 console.log('PASS: '+cfg.game+' actual native desktop/mobile V2 display, legacy compatibility and original settlement units.');
}finally{await browser.close();}
