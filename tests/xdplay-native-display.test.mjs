import test from 'node:test';
import assert from 'node:assert/strict';
import {bindNativeDisplay} from '../web/assets/xdplay-sdk/native-display.mjs';
const game='mahjong-wild';
const session=(scale=0)=>({game_id:game,operator_id:'op_v2test_native',session_id:'session_native_test',currency:'VCOIN',coin_scale:scale,
 environment:'sandbox',v2_synthetic_only:true,xdplay_player_id:'xp_native_test',player_fingerprint:'xf_native_test',expires_at:'2099-01-01T00:00:00.000Z',
 currency_display:{version:1,transaction:{code:'VCOIN',scale},display:{code:'IDR',scale:0,symbol:'Rp',rate:{numerator:'100',denominator:'1'}},locale:'id-ID',rounding:'HALF_UP'}});
const bind=source=>bindNativeDisplay({xdplay_display_session:source},game);
test('native formatter keeps authoritative large strings exact and rejects unsafe numeric amounts',()=>{
 const display=bind(session());
 assert.equal(display.formatMajor('9007199254740993'),'Rp 900.719.925.474.099.300');
 assert.equal(display.formatMajor(25),'Rp 2.500');
 for(const value of [9007199254740993,Infinity,NaN,{},null,true])assert.throws(()=>display.formatMajor(value));
 assert.equal(display.formatMajor('-0'),'Rp 0');
});
test('fractional UI numbers must be exact at the session scale without rounding',()=>{
 const display=bind(session(2));assert.equal(display.formatMajor(0.25),'Rp 2.500');
 assert.throws(()=>display.formatMajor(0.1+0.2),/INEXACT_DECIMAL_AMOUNT/);
 assert.throws(()=>display.formatMajor(90071992547409.92),/UNSAFE_DISPLAY_NUMBER/);
 assert.throws(()=>bind(session()).formatMajor(0.25),/INEXACT_DECIMAL_AMOUNT/);
});
test('a valid bound V2 session never downgrades or silently changes identity/config',()=>{
 const source=session(),display=bind(source);assert.equal(bindNativeDisplay({},game),null);
 assert.throws(()=>bindNativeDisplay({},game,display),/DISAPPEARED/);
 for(const changed of [null,{...source,operator_id:'another_operator'},{...source,currency_display:{...source.currency_display,version:2}}])assert.throws(()=>bindNativeDisplay({xdplay_display_session:changed},game,display));
 source.currency_display.display.symbol='Changed';assert.equal(display.format('1'),'Rp 100');
});

test('protected operator display binds Core and refuses downgrade or changed identity',()=>{
 const source={...session(),provider:'soft-tech',core_deployment_id:'core_integration',v2_session_kind:'operator-sandbox',v2_synthetic_only:false,commercial_invoice_eligible:false};
 const display=bind(source);assert.equal(display.snapshot.core_deployment_id,'core_integration');
 assert.equal(display.snapshot.v2_synthetic_only,false);
 for(const change of [{core_deployment_id:'other_core'},{v2_session_kind:'unknown'},{commercial_invoice_eligible:true},{v2_synthetic_only:true}])
   assert.throws(()=>bindNativeDisplay({xdplay_display_session:{...source,...change}},game,display));
 assert.throws(()=>bindNativeDisplay({xdplay_display_session:session()},game,display));
});
