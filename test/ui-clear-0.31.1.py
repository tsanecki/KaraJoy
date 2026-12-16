# Chromium with mocked Electron dialogs, persistence and audio.
import pathlib, os
base=pathlib.Path(__file__).parent
exec((base/'ui-session-0.31.py').read_text().split('\nwith sync_playwright() as pw:')[0])
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
 original=original.rstrip().removesuffix('})();')+";window.kara.confirmClearQueue=async n=>{window.confirmedCount=n;return window.clearAnswer===true;};})();"
 p,errors=start(browser,session([a,b,c]));p.wait_for_selector('.song-row');clear=p.locator('#queue-clear');assert clear.is_enabled()
 p.locator('.queue-row').first.locator('.queue-select').click();clear.click();p.wait_for_function('window.confirmedCount===3');assert p.locator('.queue-row').count()==3;assert p.evaluate('saves.length')==0;assert p.locator('#queue-editor').is_visible()
 p.evaluate('window.clearAnswer=true');clear.click();p.wait_for_function('storedSession.entries.length===0');assert clear.is_disabled();assert not p.locator('#queue-editor').is_visible();assert p.locator('#queue-start').is_disabled();assert p.evaluate('saves.length')==1
 empty=p.evaluate('storedSession');assert not errors,errors;p.close()
 p,errors=start(browser,empty);p.wait_for_selector('.song-row');assert p.locator('#queue-clear').is_disabled();assert p.locator('.queue-row').count()==0;p.close()
 p,errors=start(browser,session([a,b,c]));p.wait_for_selector('.song-row');p.locator('#queue-start').click();p.wait_for_function("performanceQueue.phase()==='waiting'");p.locator('#play').click();p.wait_for_function("performanceQueue.phase()==='playing'");p.evaluate('window.clearAnswer=true');p.locator('#queue-clear').click();p.wait_for_function('storedSession.entries.length===1');assert p.evaluate('performanceQueue.phase()')=='playing';assert p.evaluate('storedSession.entries[0].songId')=='a';assert p.evaluate('playCount')==1;assert p.locator('#queue-clear').is_disabled();assert not errors,errors;p.close()
 p,errors=start(browser,session([a,b,c]));p.wait_for_selector('.song-row');p.locator('#queue-start').click();p.wait_for_function("performanceQueue.phase()==='waiting'");p.evaluate('()=>{window.kara.confirmClearQueue=()=>new Promise(r=>window.resolveClear=r)}');p.locator('#queue-clear').click();p.wait_for_function('typeof window.resolveClear==="function"');p.evaluate('performanceQueue.defer()');p.wait_for_function("performanceQueue.phase()==='waiting' && performanceQueue.snapshot().current.songId==='c'");p.evaluate('resolveClear(true)');p.wait_for_function("document.querySelector('#queue-save-status').textContent.includes('zmieniła się')");assert p.evaluate('storedSession.entries.map(x=>x.songId)')==['c','a','b'];assert not errors,errors;p.close();browser.close()
print('PASS: cancel, confirm, persistent empty queue, editor close, current playback preserved, stale confirmation rejected.')
