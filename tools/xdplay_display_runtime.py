"""Attach display-only consumers to the final generated native runtime."""

def apply(text):
    replacements = [
        ("  function controls(){", "  function controls(){\n    if(window.XDPlayDisplay&&!window.XDPlayDisplayBlocked){try{window.XDPlayDisplay.render('0');}catch(error){window.XDPlayDisplayBlocked=true;auto=0;clearTimeout(autoTimer);notice(error.message);}}\n    if(window.XDPlayDisplayBlocked){$('spin-btn').disabled=true;$('auto-btn').disabled=true;return;}"),
        ("const format=(n,d=2)=>Number(n).toLocaleString('id-ID',{minimumFractionDigits:d,maximumFractionDigits:d});",
         "const format=(n,d=2)=>window.XDPlayDisplay?window.XDPlayDisplay.formatMajor(n):Number(n).toLocaleString('id-ID',{minimumFractionDigits:d,maximumFractionDigits:d});"),
        ("const ready=!!state&&navigator.onLine&&Number(state.balance)>=stake;",
         "const ready=!window.XDPlayDisplayBlocked&&!!state&&navigator.onLine&&Number(state.balance)>=stake;"),
        ("$('auto-btn').disabled=(busy&&!auto)||state?.ticket?.status==='pending';",
         "$('auto-btn').disabled=Boolean(window.XDPlayDisplayBlocked)||(busy&&!auto)||state?.ticket?.status==='pending';"),
        ("  async function refresh(next){", "  async function refresh(next){\n    window.MahjongBindDisplay?.(next);"),
        ("$('balance').textContent=format(next.balance);",
         "$('balance').textContent=window.XDPlayDisplay?window.XDPlayDisplay.format(next.balance_minor):format(next.balance);if(window.XDPlayDisplay&&!last)$('last-win').textContent=format('0');"),
        ("  function winCount(value){", "  function winCount(value){\n    if(window.XDPlayDisplay)return;"),
        ("notice(`MENANG ${format(cumulative)}`,true);", "notice(window.XDPlayDisplay?'KOMBINASI MENANG':`MENANG ${format(cumulative)}`,true);"),
        ("stake:Number(data.stake_virtual_credits??stake),win:Number(data.win_virtual_credits)",
         "stake:window.XDPlayDisplay?String(data.stake_virtual_credits??stake):Number(data.stake_virtual_credits??stake),win:window.XDPlayDisplay?data.win_virtual_credits:Number(data.win_virtual_credits)"),
        ("    $('balance').textContent=format(Number(state.balance)-stake);", "    if(!window.XDPlayDisplay)$('balance').textContent=format(Number(state.balance)-stake);"),
        ("playback(last,Number(accepted.win_virtual_credits))", "playback(last,window.XDPlayDisplay?accepted.win_virtual_credits:Number(accepted.win_virtual_credits))"),
        ("$('last-win').textContent=format(displayWin);const policy=activeManifest?.bet;",
         "$('last-win').textContent=window.XDPlayDisplay?window.XDPlayDisplay.format(accepted.settlement.payout_minor):format(displayWin);const policy=activeManifest?.bet;"),
        ("notice('BERPUTAR');cancelAnimationFrame(winFrame);displayWin=0;$('last-win').textContent='0,00';",
         "notice('BERPUTAR');cancelAnimationFrame(winFrame);displayWin=0;$('last-win').textContent=format('0');"),
        ("    if(!navigator.onLine){notice('OFFLINE. SAMBUNGKAN INTERNET.');return;}",
         "    if(window.XDPlayDisplayBlocked)return;\n    if(window.XDPlayDisplay){try{window.XDPlayDisplay.render('0');}catch(error){window.XDPlayDisplayBlocked=true;cancelAuto();notice(error.message);controls();return;}}\n    if(!navigator.onLine){notice('OFFLINE. SAMBUNGKAN INTERNET.');return;}"),
    ]
    for old, new in replacements:
        if text.count(old) != 1:
            raise ValueError('Review XDPLAY display integration anchor: '+old[:100])
        text = text.replace(old, new)
    return text
