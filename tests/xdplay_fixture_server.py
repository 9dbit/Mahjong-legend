"""Loopback-only fixture: actual native server/SQLite/engine and synthetic wallet."""
import argparse,copy,json,os,secrets,sys,tempfile,threading
from decimal import Decimal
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
if args.mode=='win':
 # Test-only deterministic replay: select an actual native engine seed before
 # the ticket commitment is exposed. Engine, transcript, wallet and UI stay real.
 original_get_ticket=native.get_ticket
 winning_seeds={}
 def get_winning_ticket(db,actor):
  ticket=original_get_ticket(db,actor)
  if ticket['state']!='ready':return ticket
  config=native.GameConfig(json.loads(ticket['config_json'])['math'])
  if config.digest not in winning_seeds:
   for attempt in range(256):
    seed=secrets.token_hex(32)
    outcome=native.play_round(seed,config)
    if Decimal('1')<=Decimal(outcome['total_payout_x'])<=Decimal('20') and outcome['free_spins_played']==0 and len(outcome['events'])<=12:
     if not native.verify_round(outcome,config)['valid']:raise RuntimeError('Winning fixture native replay failed')
     winning_seeds[config.digest]=seed
     break
   else:raise RuntimeError('Cannot prepare a bounded native winning seed')
  seed=winning_seeds[config.digest]
  if ticket['seed']!=seed:
   native.execute_write('autocommit_ticket_execute',db,'UPDATE tickets SET seed=? WHERE id=? AND state=?',(seed,ticket['id'],'ready'))
   ticket=db.execute('SELECT * FROM tickets WHERE id=?',(ticket['id'],)).fetchone()
  return ticket
 native.get_ticket=get_winning_ticket
 outcome_source='fixture-only replay of native-generated and verified winning seed; not RNG qualification'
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
