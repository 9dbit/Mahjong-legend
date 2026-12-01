// Shared, side-effect-free currency rendering. No network, wallet, game admission or billing authorization.
const invalid=code=>{throw Error(code);};
function integer(x,code='INVALID_AMOUNT'){if(typeof x!=='string'||!/^(0|[1-9][0-9]{0,23})$/.test(x))invalid(code);return BigInt(x);}
function positive(x){const n=integer(x,'INVALID_RATE');if(n===0n)invalid('INVALID_RATE');return n;}
function scale(x){if(!Number.isInteger(x)||x<0||x>8)invalid('INVALID_SCALE');return x;}
function rounding(x){if(!['HALF_UP','HALF_EVEN','DOWN'].includes(x))invalid('INVALID_ROUNDING');return x;}
export function roundRational(n,d,policy){
  rounding(policy);
  if(typeof n!=='bigint'||typeof d!=='bigint'||n<0n||d<=0n)invalid('INVALID_RATIONAL');
  const q=n/d,r=n%d;
  if(policy==='DOWN')return q;
  if(r*2n>d)return q+1n;
  if(r*2n<d)return q;
  return policy==='HALF_UP'||q%2n===1n?q+1n:q;
}
export function convertMinor(amount,target,policy){
  const n=integer(amount),r=target.rate;
  return String(roundRational(n*positive(r.numerator),positive(r.denominator),policy));
}
export function formatMinor(amount,currency,locale,symbol){
  if(typeof amount!=='string'||!/^(0|[1-9][0-9]{0,47})$/.test(amount))invalid('INVALID_AMOUNT');
  const n=BigInt(amount),s=scale(currency.scale),factor=10n**BigInt(s);
  const whole=n/factor,frac=String(n%factor).padStart(s,'0');
  const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:0});
  const parts=new Intl.NumberFormat(locale,{minimumFractionDigits:1}).formatToParts(1.1);
  const sep=parts.find(p=>p.type==='decimal')?.value??'.';
  const digits=new Intl.NumberFormat(locale,{useGrouping:false,maximumFractionDigits:0});
  const localFrac=[...frac].map(d=>digits.format(BigInt(d))).join('');
  return (symbol||currency.code)+' '+fmt.format(whole)+(s?sep+localFrac:'');
}

function code(x){if(typeof x!=='string'||!/^[A-Z][A-Z0-9]{1,11}$/.test(x))invalid('INVALID_CURRENCY');return x;}
export function normalizeDisplayConfig(input){
 if(!input||typeof input!=='object'||Array.isArray(input))invalid('INVALID_CONFIG');
 const {transaction,display,locale,rounding:policy}=input;
 const tx={code:code(transaction?.code),scale:scale(transaction?.scale)};
 const numerator=positive(display?.rate?.numerator),denominator=positive(display?.rate?.denominator);
 const gcd=(a,b)=>{while(b)[a,b]=[b,a%b];return a;};
 const g=gcd(numerator,denominator);
 const dest={code:code(display?.code),scale:scale(display?.scale),rate:{numerator:String(numerator/g),denominator:String(denominator/g)},symbol:display?.symbol};
 if(typeof dest.symbol!=='string'||!dest.symbol.trim()||dest.symbol.length>12||/[\x00-\x1f\x7f]/.test(dest.symbol))invalid('INVALID_SYMBOL');
 if(tx.code===dest.code&&(tx.scale!==dest.scale||dest.rate.numerator!=='1'||dest.rate.denominator!=='1'))invalid('INCONSISTENT_CURRENCY');
 if(typeof locale!=='string'||locale.length>32)invalid('INVALID_LOCALE');
 let canonical;try{canonical=Intl.getCanonicalLocales(locale)[0];}catch{invalid('INVALID_LOCALE');}
 if(!canonical||!Intl.NumberFormat.supportedLocalesOf([canonical]).length)invalid('INVALID_LOCALE');
 return {transaction:tx,display:dest,locale:canonical,rounding:rounding(policy)};
}
// This validates data consistency, not authenticity. Caller must supply a
// snapshot received through its already-authenticated server-side session.
export function renderSessionAmount(session,amountMinor){
 if(!session||typeof session!=='object'||!session.currency_display||!Number.isSafeInteger(session.currency_display.version)||session.currency_display.version<1)invalid('SESSION_CURRENCY_REQUIRED');
 const cfg=normalizeDisplayConfig(session.currency_display);
 if(session.currency!==cfg.transaction.code||(session.coin_scale??session.scale)!==cfg.transaction.scale)invalid('SESSION_CURRENCY_MISMATCH');
 const minor=convertMinor(amountMinor,cfg.display,cfg.rounding);
 return {transaction_minor:amountMinor,transaction_code:cfg.transaction.code,display_minor:minor,display_code:cfg.display.code,display_text:formatMinor(minor,cfg.display,cfg.locale,cfg.display.symbol),currency_version:session.currency_display.version};
}
