import pytest
from fastapi import HTTPException
from xdplay_display import display_fields
GAME='mahjong-wild'
def session(**changes):
 return {'tenant_id':'op_v2test_native','operator_id':'op_v2test_native','session_id':'session_native_test','game':GAME,
  'currency':'VCOIN','coin_scale':0,'environment':'sandbox','v2_synthetic_only':True,'xdplay_player_id':'xp_native_test','player_fingerprint':'xf_native_test',
  'expires_at':'2099-01-01T00:00:00.000Z','currency_display':{'version':1,'transaction':{'code':'VCOIN','scale':0},
  'display':{'code':'IDR','scale':0,'symbol':'Rp','rate':{'numerator':'100','denominator':'1'}},'locale':'id-ID','rounding':'HALF_UP'},**changes}
def test_projection_is_whitelisted_detached_and_legacy_compatible():
 source=session(wallet_secret='must-not-leak',player_id='legacy-private-id')
 result=display_fields(source,GAME)['xdplay_display_session']
 assert result['operator_id']=='op_v2test_native' and result['game_id']==GAME
 assert 'wallet_secret' not in result and 'player_id' not in result
 source['currency_display']['display']['symbol']='bad'
 assert result['currency_display']['display']['symbol']=='Rp'
 assert display_fields({'game':GAME},GAME)=={}
@pytest.mark.parametrize('change',[
 {'currency_display':None},{'v2_synthetic_only':False},{'environment':'production'},
 {'game':'different-game'},{'operator_id':'different-operator'},{'currency':'USD'},
 {'coin_scale':2},{'xdplay_player_id':'xp_'},{'expires_at':'2026-02-30T00:00:00Z'},
 {'expires_at':'2000-01-01T00:00:00Z'},{'session_expired':True},{'operator_id':None},
 {'scale':False},{'id':None},{'game_id':None},{'expires_at':8640000000000001},{'expires_at':True},
])
def test_present_invalid_v2_is_rejected(change):
 with pytest.raises(HTTPException) as exc:display_fields(session(**change),GAME)
 assert exc.value.status_code==409

def test_partial_metadata_does_not_downgrade():
 for key in ('currency_display','xdplay_player_id','player_fingerprint','v2_synthetic_only'):
  with pytest.raises(HTTPException):display_fields({key:session()[key]},GAME)

def test_protected_operator_session_is_bound_and_projected():
 source=session(v2_session_kind='operator-sandbox',v2_synthetic_only=False,
  commercial_invoice_eligible=False,provider='soft-tech',core_deployment_id='core_integration',deployment_id='core_integration')
 result=display_fields(source,GAME)['xdplay_display_session']
 assert result['v2_session_kind']=='operator-sandbox' and result['v2_synthetic_only'] is False
 assert result['core_deployment_id']=='core_integration' and result['commercial_invoice_eligible'] is False
 for changes in ({'v2_session_kind':'unknown'},{'commercial_invoice_eligible':True},{'provider':'other'},
                 {'deployment_id':'other_core'},{'v2_synthetic_only':True},{'core_deployment_id':None}):
  with pytest.raises(HTTPException):display_fields({**source,**changes},GAME)
 with pytest.raises(HTTPException):display_fields({'v2_session_kind':'operator-sandbox'},GAME)
