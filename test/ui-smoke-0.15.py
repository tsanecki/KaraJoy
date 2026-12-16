# Optional browser smoke test with mock Electron IPC and mocked audio playback.
import pathlib, re, os
from playwright.sync_api import sync_playwright
root=str(pathlib.Path(__file__).resolve().parents[1]/'src')
mock=r'''(() => {
 let dirs=['/muzyka/karaoke','/muzyka/metal'], lyrics={fill:'file',guide:'off',breakMin:10};
 let calls=[];window.calls=calls;window.playCount=0;window.lastClock=null;
 Object.defineProperty(HTMLMediaElement.prototype,'play',{value:function(){window.playCount++;return Promise.resolve()}});
 window.kara={clock:d=>{window.lastClock=d}, onSong:()=>{},onClock:()=>{},onImportProgress:()=>{},onLibraryProgress:()=>{}, audience:async()=>{},open:async()=>null,
 settings:async()=>({directories:dirs,lyrics}),saveLyrics:async p=>{lyrics=p;calls.push(['prefs',p]);return {directories:dirs,lyrics}},addDirectories:async()=>{dirs=[...dirs,'/nowy/katalog'];return {directories:dirs,lyrics}},removeDirectory:async i=>{dirs=dirs.filter((_,j)=>i!==j);return {directories:dirs,lyrics}},
 scanLibrary:async()=>({songs:[{id:'a',artist:'Moonspell',title:'Love Crimes',path:'/muzyka/metal/a.kfn',format:'KFN'},{id:'b',artist:'Moonspell',title:'Ruin & Misery',path:'/muzyka/metal/b.kj',format:'KJ'},{id:'c',artist:'Samael',title:'Moongate',path:'/muzyka/metal/c.kj',format:'KJ'},{id:'d',artist:'Łódź',title:'Świat',path:'/muzyka/karaoke/d.cdg',format:'CDG'}],skipped:0,errors:[]}),
 playLibrary:async id=>{calls.push(['play',id]);return {base:'kjmedia://song/test/',manifest:{title:'Ruin & Misery',artist:'Moonspell',audio:[{asset:'a0'}],extensions:{}},scene:{width:1280,height:720,layers:[]}}}};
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
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=browser.new_page(viewport={'width':1150,'height':790});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));setup(page,'operator');page.wait_for_selector('.song-row');assert page.locator('.song-row').count()==4;assert page.locator('.artist-group h3').all_text_contents()==['Łódź','Moonspell','Samael'];assert not page.locator('#lyric-guide').is_visible();page.locator('#library-search').fill('lodz swiat');assert page.locator('.song-row').count()==1;page.locator('#library-search').fill('moon ruin');assert page.locator('.song-row').count()==1;page.locator('#library-search').fill('');page.locator('#settings-open').click();assert page.locator('#lyric-guide').is_visible();assert not page.locator('#dj-page').is_visible();page.locator('#lyric-guide').select_option('both');page.locator('#break-min').select_option('20');page.wait_for_function("calls.some(x=>x[0]==='prefs'&&x[1].guide==='both'&&x[1].breakMin===20)");page.locator('#directory-add').click();page.wait_for_function("document.querySelectorAll('.directory-row').length===3");page.locator('.directory-row button').last.click();page.wait_for_function("document.querySelectorAll('.directory-row').length===2");page.locator('#settings-back').click();page.evaluate('pitch.prepare=async()=>true');page.get_by_role('button',name='Ruin & Misery',exact=True).click();page.wait_for_function("playCount===1 && calls.some(x=>x[0]==='play'&&x[1]==='b')");assert page.locator('#title').inner_text()=='Ruin & Misery';page.wait_for_selector('.current-song');page.wait_for_function("window.lastClock?.lyricPreferences?.guide==='both' && window.lastClock?.lyricPreferences?.breakMin===20");assert not errors,errors
 # audience layout + no operator controls, no settings IPC
 a=browser.new_page(viewport={'width':1150,'height':790});setup(a,'audience');assert not a.locator('#library-panel').is_visible();assert not a.locator('#settings-page').is_visible();assert a.locator('#stage').is_visible();assert a.locator('#stage').bounding_box()['height']==790
 print('Chromium UI mock IPC: groups/search, settings navigation, save, directories add/remove, play invocation, lyric clock, audience layout: PASS')
 browser.close()
