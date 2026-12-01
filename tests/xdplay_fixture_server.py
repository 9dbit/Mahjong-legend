"""Loopback-only fixture: actual native server/SQLite/engine and synthetic wallet."""
import argparse,copy,os,secrets,sys,tempfile,threading
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import uvicorn
parser=argparse.ArgumentParser()
parser.add_argument('--port',type=int,required=True)
parser.add_argument('--mode',choices=('v2','legacy','malformed','win'),default='v2')
args=parser.parse_args()
if not 1024<=args.port<=65535:raise SystemExit('Invalid fixture port')
if any(key.startswith('RAILWAY_') or key.startswith('ENGINE_RESTORE_') for key in os.environ):raise SystemExit('Fixture requires an isolated local CI process')
temporary=tempfile.TemporaryDirectory(prefix='xdplay-native-browser-')
os.environ.update({'AGENCY_WALLET_MODE':'sandbox','AGENCY_ENVIRONMENT':'sandbox','AGENCY_DEPLOYMENT_ID':'mahjong-wild-browser-fixture',
 'AGENCY_CORE_DEPLOYMENT_ID':'xdplay-v2-browser-core','MAHJONG_AGENCY_DB_PATH':str(Path(temporary.name)/'native.sqlite'),
 'AGENCY_WALLET_SECRET':secrets.token_hex(32),'AGENCY_STUDIO_SYNC':'0','ENGINE_BACKUP_ENABLED':'false'})
import agency_runtime as native
from agency_runtime import app
outcome_source='actual native engine outcome'
if args.mode=='win':raise SystemExit('Winning-hand fixture belongs to UNO only')
source={'provider':'soft-tech','game':'mahjong-wild','environment':'sandbox','deployment_id':'xdplay-v2-browser-core',
 'operator_id':'op_v2test_native','tenant_id':'op_v2test_native','player_id':'legacy_test_player','session_id':'session_native_browser',
 'coin_scale':0,'currency':'VCOIN','expires_at':'2099-01-01T00:00:00.000Z'}
if args.mode!='legacy':source.update(v2_synthetic_only=True,xdplay_player_id='xp_browser_fixture',player_fingerprint='xf_browser_fixture',
 currency_display={'version':1,'transaction':{'code':'VCOIN','scale':0},'display':{'code':'IDR','scale':0,'symbol':'Rp','rate':{'numerator':'100','denominator':'1'}},'locale':'id-ID','rounding':'HALF_UP'})
if args.mode=='malformed':source['currency_display']=None
balance=10000
rounds={}
calls=[]
lock=threading.RLock()
class Wallet:
 def request(self,action,payload):
  global balance
  with lock:
   if action=='redeem':return copy.deepcopy(source)
   if action=='status':return {'balance':str(balance),'reserved':'0','operator_id':'unrelated_status_identity','currency_display':{'version':999}}
   if action=='reserve':
    rid=payload['round_ref']
    if rid not in rounds:
     calls.append({'action':'reserve','stake':payload['stake']});rounds[rid]={'id':rid,'stake':payload['stake']};balance-=int(payload['stake'])
    return copy.deepcopy(rounds[rid])
   if action=='settle':
    row=rounds[payload['round_id']]
    if not row.get('settled'):
     row.update(settled=True,payout=payload['payout']);calls.append({'action':'settle','payout':payload['payout']});balance+=int(payload['payout'])
    return {'ok':True}
   raise AssertionError(action)
native.wallet=lambda:Wallet()
@app.get('/__qa/proof')
def proof():
 return {'mode':args.mode,'outcome_source':outcome_source,'balance_minor':str(balance),'rounds':list(rounds.values()),'calls':calls,
 'fixture':'actual-native-http-sqlite-and-engine/synthetic-wallet','commercial_invoice_eligible':False}
# Preserve native catch-all ordering while exposing this fixture-only evidence route.
app.router.routes.insert(0,app.router.routes.pop())
try:uvicorn.run(app,host='127.0.0.1',port=args.port,log_level='warning')
finally:temporary.cleanup()
