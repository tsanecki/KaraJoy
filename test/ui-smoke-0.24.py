# Optional browser smoke test with mock Electron IPC and mocked audio playback.
import pathlib, re, os
from playwright.sync_api import sync_playwright
root=str(pathlib.Path(__file__).resolve().parents[1]/'src')
preview=pathlib.Path(os.environ.get('KJ_PREVIEW_DIR',str(pathlib.Path.cwd()/'ui-previews')))
preview.mkdir(parents=True,exist_ok=True)
mock=r'''(() => {
 let dirs=['/muzyka/karaoke','/muzyka/metal'], lyrics={fill:'file',guide:'off',breakMin:10};
 let librarySettings={doubleClick:'queue'};let calls=[];window.calls=calls;window.playCount=0;window.lastClock=null;let paused=true;let qsettings={mode:'auto',seconds:20};Object.defineProperty(HTMLAudioElement.prototype,'src',{set(v){this._src=v},get(){return this._src||''}});Object.defineProperty(HTMLAudioElement.prototype,'paused',{get(){return paused}});Object.defineProperty(HTMLAudioElement.prototype,'pause',{value:function(){paused=true}});
 Object.defineProperty(HTMLAudioElement.prototype,'play',{value:function(){window.playCount++;paused=false;return Promise.resolve()}});
 window.kara={clock:d=>{window.lastClock=d}, onSong:()=>{},onClock:()=>{},onImportProgress:()=>{},onLibraryProgress:()=>{},onLibraryUpdated:()=>{}, audience:async()=>{calls.push(['audience'])},audienceFullscreen:async()=>{calls.push(['fullscreen'])},open:async()=>null,
 settings:async()=>({directories:dirs,lyrics,queue:qsettings,library:librarySettings}),saveLibrary:async p=>{librarySettings=p;calls.push(['libraryPrefs',p]);},saveQueue:async p=>{qsettings=p;calls.push(['queuePrefs',p]);},announcement:a=>{window.lastAnnouncement=a;calls.push(['announce',a]);},onAnnouncement:fn=>{window.receiveAnnouncement=fn},saveLyrics:async p=>{lyrics=p;calls.push(['prefs',p]);return {directories:dirs,lyrics}},addDirectories:async()=>{dirs=[...dirs,'/nowy/katalog'];return {directories:dirs,lyrics}},removeDirectory:async i=>{dirs=dirs.filter((_,j)=>i!==j);return {directories:dirs,lyrics}},
 scanLibrary:async()=>({songs:dirs.length?[{id:'a',artist:'Moonspell',title:'Love Crimes',path:'/muzyka/metal/a.kfn',format:'KFN'},{id:'b',artist:'Moonspell',title:'Ruin & Misery',path:'/muzyka/metal/b.kj',format:'KJ'},{id:'c',artist:'Samael',title:'Moongate',path:'/muzyka/metal/c.kj',format:'KJ'},{id:'d',artist:'Łódź',title:'Świat',path:'/muzyka/karaoke/d.cdg',format:'CDG'}]:[],skipped:0,errors:[]}),
 playLibrary:async id=>{calls.push(['play',id]);return {base:'kjmedia://song/test/',manifest:{title:id==='a'?'Love Crimes':id==='b'?'Ruin & Misery':'Moongate',artist:id==='c'?'Samael':'Moonspell',audio:[{asset:'a0'}],extensions:{}},scene:{width:1280,height:720,layers:[]}}}};
})();'''
def setup(page,view):
 page.evaluate(mock)
 html=pathlib.Path(root+'/index.html').read_text()
 html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',html)
 html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+pathlib.Path(root+'/style.css').read_text()+'</style>')
 html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+pathlib.Path(root+'/'+m[1]).read_text()+'</script>',html)
 if view=='audience': html=html.replace("const audience=new URLSearchParams(location.search).get('view')==='audience'",'const audience=true')
 page.set_content(html)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=browser.new_page(viewport={'width':1360,'height':1200});page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));setup(page,'operator');page.wait_for_selector('.song-row');page.evaluate('pitch.prepare=async()=>true')
 # Test double-click and independent explicit controls on a separate operator page.
 d=browser.new_page(viewport={'width':1360,'height':1000});d.set_default_timeout(5000);d.on('pageerror',lambda e:errors.append(str(e)));setup(d,'operator');d.wait_for_selector('.song-row');d.evaluate('pitch.prepare=async()=>true')
 title=d.locator('.song-title').filter(has_text='Love Crimes');add=d.get_by_role('button',name='Dodaj do kolejki: Moonspell – Love Crimes',exact=True);play=d.get_by_role('button',name='Odtwórz Moonspell – Love Crimes',exact=True)
 title.click();assert d.evaluate('performanceQueue.snapshot().pending.length')==0;assert d.evaluate('playCount')==0
 title.dblclick();assert d.evaluate('performanceQueue.snapshot().pending.length')==1;assert d.evaluate('playCount')==0
 title.press('Enter');assert d.evaluate('performanceQueue.snapshot().pending.length')==2
 add.click();assert d.evaluate('performanceQueue.snapshot().pending.length')==3
 d.locator('#settings-open').click();pref=d.locator('#library-double-click');assert pref.input_value()=='queue';d.screenshot(path=str(preview/'KaraJoy-0.24-settings-preview.png'));pref.select_option('play');d.wait_for_function("calls.some(c=>c[0]==='libraryPrefs' && c[1].doubleClick==='play')");assert d.locator('#library-prefs-status').inner_text()=='Zapisano.';d.locator('#settings-back').click()
 title.click();assert d.evaluate('playCount')==0;title.dblclick();d.wait_for_function('playCount===1');assert d.evaluate('performanceQueue.snapshot().pending.length')==3;assert d.evaluate("calls.filter(c=>c[0]==='play').length") == 1
 add.click();assert d.evaluate('performanceQueue.snapshot().pending.length')==4
 d.locator('#settings-open').click();pref.select_option('queue');d.wait_for_function("calls.some(c=>c[0]==='libraryPrefs' && c[1].doubleClick==='queue')");d.locator('#settings-back').click();play.click();d.wait_for_function('playCount===2');assert d.evaluate('performanceQueue.snapshot().pending.length')==4
 d.locator('#queue-start').click();d.wait_for_function("performanceQueue.phase()==='waiting'");assert play.is_disabled();assert title.is_enabled();before=d.evaluate('performanceQueue.snapshot().pending.length');title.dblclick();assert d.evaluate('performanceQueue.snapshot().pending.length')==before+1;assert d.evaluate('playCount')==2
 d.locator('#settings-open').click();pref.select_option('play');d.locator('#settings-back').click();assert title.is_disabled();assert add.is_enabled();before=d.evaluate('performanceQueue.snapshot().pending.length');add.click();assert d.evaluate('performanceQueue.snapshot().pending.length')==before+1;assert d.evaluate('playCount')==2
 d.close();assert not errors,errors
 # Configured directories hide the shortcut, even when search is empty.
 shortcut=page.locator('#library-settings');assert not shortcut.is_visible()
 # Remove both configured folders, verify shortcut returns and opens settings.
 page.locator('#settings-open').click()
 page.locator('.directory-row button').first.click();page.wait_for_function("document.querySelectorAll('.directory-row').length===1")
 page.wait_for_function("!document.querySelector('#directory-add').disabled")
 page.locator('.directory-row button').first.click();page.wait_for_function("document.querySelectorAll('.directory-row').length===0")
 page.wait_for_function("!document.querySelector('#directory-add').disabled")
 page.locator('#settings-back').click();assert shortcut.is_visible();assert page.locator('.song-row').count()==0
 page.screenshot(path=str(preview/'KaraJoy-0.24-empty-preview.png'))
 shortcut.click();assert page.locator('#settings-page').is_visible();page.locator('#directory-add').click();page.wait_for_function("document.querySelectorAll('.directory-row').length===1 && !document.querySelector('#directory-add').disabled")
 page.locator('#settings-back').click();assert not shortcut.is_visible();assert page.locator('.song-row').count()==4
 # Type real spaces through the keyboard, including while the global PLAY shortcut is installed.
 search=page.locator('#library-search');search.click();search.press_sequentially('mo lo');assert search.input_value()=='mo lo';assert page.locator('.song-title').all_text_contents()==['Love Crimes'];assert page.evaluate('playCount')==0
 page.screenshot(path=str(preview/'KaraJoy-0.24-search-preview.png'))
 for query,expected in [('lo mo',['Love Crimes']),('spell crim',['Love Crimes']),('MO   LO',['Love Crimes']),('lod sw',['Świat']),('mo missing',[])]:
  search.fill(query);assert page.locator('.song-title').all_text_contents()==expected,query;assert not shortcut.is_visible()
 search.fill('');assert page.locator('.song-row').count()==4
 # Toolbar: three icon-only controls with accessible names and tooltips.
 assert page.locator('header nav button').count()==3
 assert page.locator('[data-kind]').count()==0
 for id,label in [('audience','Drugi ekran'),('settings-open','Ustawienia')]:
  b=page.locator('#'+id);assert b.get_attribute('title')==label;assert b.get_attribute('aria-label')==label;assert b.inner_text().strip()=='';assert b.locator('svg').count()==1
 page.get_by_role('button',name='Przełącz pełny ekran publiczności',exact=True).click();assert page.evaluate("calls.some(c=>c[0]==='fullscreen')");page.get_by_role('button',name='Drugi ekran',exact=True).click();assert page.evaluate("calls.some(c=>c[0]==='audience')")
 page.get_by_role('button',name='Ustawienia',exact=True).click();assert page.locator('#settings-page').is_visible();assert page.locator('#settings-open').get_attribute('aria-pressed')=='true';page.screenshot(path=str(preview/'KaraJoy-0.24-settings-preview.png'))
 page.locator('#settings-back').click();assert page.locator('#settings-open').get_attribute('aria-pressed')=='false';assert page.locator('#dj-page').is_visible()
 for name,singer,rate,key in [('Moonspell – Love Crimes','Anna','90','2'),('Samael – Moongate','Tomek','110','-1'),('Moonspell – Ruin & Misery','Ola','100','0')]:
  page.get_by_role('button',name='Dodaj do kolejki: '+name,exact=True).click();row=page.locator('.queue-row').last;assert row.locator('input').count()==0;row.locator('.queue-select').click();editor=page.locator('#queue-editor');assert editor.is_visible();editor.locator('input').nth(0).fill(singer);editor.locator('input').nth(1).fill(rate);editor.locator('input').nth(2).fill(key);assert row.locator('.queue-select').get_attribute('aria-pressed')=='true'
 page.evaluate('document.activeElement.blur()');rows=page.locator('.queue-row');assert rows.count()==3
 assert rows.nth(0).bounding_box()['height']<=35
 assert page.locator('#queue-editor input').count()==3
 assert page.locator('#queue-list').bounding_box()['x']+page.locator('#queue-list').bounding_box()['width']<=editor.bounding_box()['x']
 selected=rows.nth(2).get_attribute('data-queue-id')
 # Native Chromium drag from the third grip to the upper half of the first row.
 rows.nth(2).locator('.queue-grip').drag_to(rows.nth(0),target_position={'x':40,'y':5});assert page.evaluate("performanceQueue.snapshot().pending.map(x=>x.singer)")==['Ola','Anna','Tomek']
 # Drag back after the final row, ensuring both drop positions work.
 rows.nth(0).locator('.queue-grip').drag_to(rows.nth(2),target_position={'x':40,'y':int(rows.nth(2).bounding_box()['height'])-5});assert page.evaluate("performanceQueue.snapshot().pending.map(x=>x.singer)")==['Anna','Tomek','Ola']
 assert page.locator('.queue-row.selected').get_attribute('data-queue-id')==selected
 assert editor.locator('input').nth(0).input_value()=='Ola'
 rows.nth(0).locator('.queue-select').click();assert editor.locator('input').nth(0).input_value()=='Anna';assert editor.locator('input').nth(1).input_value()=='90';assert editor.locator('input').nth(2).input_value()=='2'
 editor.get_by_role('button',name='Zamknij ustawienia występu').click();assert not editor.is_visible();assert page.locator('.queue-row.selected').count()==0
 # Duplicate titles remain separate performances; deleting the selected item closes the editor.
 page.get_by_role('button',name='Dodaj do kolejki: Moonspell – Love Crimes',exact=True).click();assert not editor.is_visible();rows.last.locator('.queue-select').click();assert editor.locator('input').nth(0).input_value()=='';editor.locator('input').nth(0).fill('Inna osoba');assert page.evaluate('performanceQueue.snapshot().pending[0].singer')=='Anna';editor.get_by_role('button',name='Usuń występ Love Crimes').click();assert rows.count()==3;assert not editor.is_visible()
 # Preview a longer queue, then restore the three original performances.
 for i in range(8): page.get_by_role('button',name='Dodaj do kolejki: Moonspell – Ruin & Misery',exact=True).click()
 page.set_viewport_size({'width':1360,'height':900});page.screenshot(path=str(preview/'KaraJoy-0.24-DJ-preview.png'))
 rows.nth(0).locator('.queue-select').click();page.screenshot(path=str(preview/'KaraJoy-0.24-editor-preview.png'))
 page.set_viewport_size({'width':1024,'height':768});assert editor.is_visible();assert page.locator('#queue-panel').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');page.screenshot(path=str(preview/'KaraJoy-0.24-small-preview.png'))
 page.evaluate('performanceQueue.snapshot().pending.slice(3).forEach(p=>performanceQueue.remove(p.id))');page.set_viewport_size({'width':1360,'height':900});page.locator('#queue-start').click();assert not editor.is_visible();page.wait_for_function("performanceQueue.phase()==='waiting'");assert page.locator('#announce-singer').inner_text()=='Śpiewa: Anna';assert page.locator('#transport-defer').is_enabled();assert page.locator('#play').evaluate('(e)=>e.nextElementSibling.id')=='transport-defer';assert page.locator('#announcement button').count()==0;page.screenshot(path=str(preview/'KaraJoy-0.24-announcement-preview.png'))
 page.locator('#transport-defer').click();page.wait_for_function("performanceQueue.phase()==='waiting' && window.lastAnnouncement?.singer==='Tomek'");assert page.evaluate('playCount')==0;assert page.locator('#announce-count').inner_text()=='Start za 20 s';assert page.evaluate('audio.playbackRate')==1.1;assert page.locator('#pitch-value').inner_text()=='−1';assert page.evaluate("performanceQueue.snapshot().pending.map(x=>x.singer)")==['Anna','Ola']
 # Manual mode applies to the next preview. Defer while audio is playing.
 page.locator('#settings-open').click();page.locator('#queue-mode').select_option('manual');page.locator('#settings-back').click();page.locator('#play').click();page.wait_for_function("performanceQueue.phase()==='playing' && playCount===1");assert page.locator('#transport-defer').is_enabled();assert page.locator('#queue-next').is_visible();assert not page.evaluate('audio.paused');page.screenshot(path=str(preview/'KaraJoy-0.24-playing-preview.png'))
 page.evaluate('audio.currentTime=47');page.locator('#transport-defer').click();page.wait_for_function("performanceQueue.phase()==='waiting' && window.lastAnnouncement?.singer==='Anna'");assert page.evaluate('audio.paused');assert page.evaluate('playCount')==1;assert page.locator('#announce-count').inner_text()=='Oczekiwanie na DJ-a';assert page.evaluate('audio.playbackRate')==.9;assert page.locator('#pitch-value').inner_text()=='+2';assert page.evaluate("performanceQueue.snapshot().pending.map(x=>x.singer)")==['Tomek','Ola'];assert not page.locator('#queue-next').is_visible()
 # Defer during pause, then verify the deferred track is freshly loaded from the beginning.
 page.locator('#play').click();page.wait_for_function("performanceQueue.phase()==='playing' && playCount===2");page.locator('#play').click();assert page.evaluate('audio.paused');assert page.locator('#transport-defer').is_enabled();page.locator('#transport-defer').click();page.wait_for_function("performanceQueue.phase()==='waiting' && window.lastAnnouncement?.singer==='Tomek'");assert page.evaluate("performanceQueue.snapshot().pending.map(x=>x.singer)")==['Anna','Ola'];page.evaluate('audio.onloadedmetadata()');assert page.evaluate('audio.currentTime')==0;assert page.evaluate('audio.playbackRate')==1.1;assert page.locator('#pitch-value').inner_text()=='−1';assert page.evaluate("calls.filter(c=>c[0]==='play').map(c=>c[1])")==['a','c','a','c']
 page.keyboard.press('Space');page.wait_for_function("performanceQueue.phase()==='playing' && playCount===3");page.evaluate("audio.dispatchEvent(new Event('ended'))");page.wait_for_function("performanceQueue.phase()==='waiting' && window.lastAnnouncement?.singer==='Anna'");page.locator('#play').click();page.wait_for_function("performanceQueue.phase()==='playing' && playCount===4");page.locator('#queue-next').click();page.wait_for_function("performanceQueue.phase()==='waiting' && window.lastAnnouncement?.singer==='Ola'");assert page.locator('#transport-defer').is_disabled();assert not page.locator('#queue-next').is_visible();assert page.evaluate('performanceQueue.snapshot().pending.length')==0;page.locator('#play').click();page.wait_for_function("performanceQueue.phase()==='playing' && playCount===5");assert page.locator('#transport-defer').is_disabled();page.evaluate("audio.dispatchEvent(new Event('ended'))");page.wait_for_function("performanceQueue.phase()==='idle'");assert page.locator('#transport-defer').is_disabled();assert not errors,errors
 a=browser.new_page(viewport={'width':1280,'height':720});setup(a,'audience');a.evaluate("receiveAnnouncement({phase:'waiting',artist:'Moonspell',title:'Love Crimes',singer:'Anna',remaining:20})");assert a.locator('#announcement').is_visible();assert not a.locator('#transport-defer').is_visible();assert not a.locator('header').is_visible();a.locator('.stage').dblclick();a.wait_for_function("calls.some(c=>c[0]==='fullscreen')");assert a.locator('#announcement').is_visible();assert not a.locator('#audience-fullscreen').is_visible();print('Chromium mocked IPC/audio: configurable song double-click, conditional library settings shortcut, multi-fragment live search, space typing, compact queue, editor, drag/drop, deferral beside PLAY during preview/play/pause, preserved settings, restart from zero, skip, last item, audience fullscreen IPC: PASS');browser.close()
