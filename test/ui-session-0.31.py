# Chromium with mocked Electron IPC/audio; persistence is separately tested on real files in Node.
import pathlib, os, json, base64
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).parent
exec((base/'ui-smoke-0.24.py').read_text().split('with sync_playwright() as pw:')[0])
original=mock
entry=lambda id,artist,title,singer,rate,key,fmt='KJ':dict(songId=id,artist=artist,title=title,singer=singer,rate=rate,key=key,format=fmt)
a=entry('a','Moonspell','Love Crimes','Anna',90,2,'KFN'); b=entry('c','Samael','Moongate','Tomek',110,-1); c=entry('b','Moonspell','Ruin & Misery','Ola',100,0)
def session(entries):return dict(version=1,entries=entries)
def start(browser,stored,slow=False):
 global mock
 mock=original
 p=browser.new_page(viewport={'width':1360,'height':900});p.set_default_timeout(5000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 injection=''';window.storedSession=DATA;window.saves=[];window.kara.loadQueueSession=()=>({data:window.storedSession,warning:null});window.kara.persistQueueSession=d=>{window.storedSession=JSON.parse(JSON.stringify(d));window.saves.push(d);return {ok:true};};window.kara.exportQueueSession=async d=>{window.exported=d;return true;};window.kara.importQueueSession=async replace=>{window.replacing=replace;return window.imported||null;};'''.replace('DATA',json.dumps(stored,ensure_ascii=False))
 if slow:injection+='const scan=window.kara.scanLibrary;window.kara.scanLibrary=()=>new Promise(resolve=>window.releaseScan=()=>scan().then(resolve));'
 mock=mock.rstrip().removesuffix('})();')+injection+'})();'
 setup(p,'operator');p.evaluate('pitch.prepare=async()=>true');return p,errors
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);p,errors=start(browser,session([a,b,c]),True)
 assert p.locator('.queue-row').count()==3;assert p.locator('#queue-start').is_disabled();assert p.evaluate('playCount')==0;assert p.evaluate('saves.length')==0;p.evaluate('releaseScan()');p.wait_for_selector('.song-row');assert p.locator('#queue-start').is_enabled();assert 'Przywrócono kolejkę' in p.locator('#queue-save-status').inner_text()
 p.locator('.queue-row').nth(1).locator('.queue-select').click();editor=p.locator('#queue-editor');assert editor.locator('input').nth(0).input_value()=='Tomek';editor.locator('input').nth(0).fill('Tomasz');editor.locator('input').nth(1).fill('108');editor.locator('input').nth(2).fill('-3');assert p.evaluate('storedSession.entries[1].singer')=='Tomasz';assert p.evaluate('storedSession.entries[1].rate')==108;assert p.evaluate('storedSession.entries[1].key')==-3
 p.locator('.queue-row').nth(1).locator('.queue-grip').drag_to(p.locator('.queue-row').nth(0),target_position={'x':40,'y':5});assert p.evaluate('storedSession.entries.map(x=>x.songId)')==['c','a','b'];assert editor.locator('input').nth(0).input_value()=='Tomasz';p.locator('#queue-export').click();p.wait_for_function('window.exported!==undefined');assert p.evaluate('exported')==p.evaluate('storedSession');p.locator('#queue-start').click();p.wait_for_function("performanceQueue.phase()==='waiting'");assert p.locator('#queue-import').is_disabled();p.locator('#play').click();p.wait_for_function("performanceQueue.phase()==='playing'");p.locator('#transport-defer').click();p.wait_for_function("performanceQueue.phase()==='waiting'");assert p.evaluate('storedSession.entries.map(x=>x.songId)')==['a','c','b'];saved=p.evaluate('storedSession');assert not errors,errors;p.close()
 p,errors=start(browser,saved);p.wait_for_selector('.song-row');assert p.locator('.queue-row').count()==3;assert p.evaluate('performanceQueue.phase()')=='idle';assert p.evaluate('playCount')==0;p.locator('.queue-row').nth(1).locator('.queue-select').click();assert p.locator('#queue-editor input').nth(0).input_value()=='Tomasz';p.evaluate('(data)=>window.imported=data',session([c,b]));p.locator('#queue-import').click();p.wait_for_function('storedSession.entries.length===2');assert p.evaluate('replacing') is True;assert not p.locator('#queue-editor').is_visible();p.evaluate('window.imported=null');p.locator('#queue-import').click();assert p.evaluate('storedSession.entries.length')==2
 p.evaluate('(data)=>window.imported=data',session([a,b,c]));p.locator('#queue-import').click();p.wait_for_function('storedSession.entries.length===3');p.locator('.brand-icon').evaluate('(img,url)=>img.src=url','data:image/png;base64,'+base64.b64encode((pathlib.Path(root)/'assets/karajoy-icon.png').read_bytes()).decode());p.locator('.queue-row').first.locator('.queue-select').click();p.screenshot(path=str(preview/'KaraJoy-0.31-queue-preview.png'));assert not errors,errors;browser.close()
print('PASS: startup restore, scan gating, no autoplay, edit/reorder autosave, export, active import lock, defer, restart, import replacement/cancel.')
