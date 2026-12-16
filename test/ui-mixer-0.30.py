# Actual UI interactions using the earlier mock Electron IPC/audio harness.
import pathlib, os, base64
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).parent
exec((base/'ui-smoke-0.24.py').read_text().split('with sync_playwright() as pw:')[0])
mock=mock.replace("audio:[{asset:'a0'}]","audio:[{asset:'a0',name:'Podkład instrumentalny'},{asset:'a1',name:'Wokal prowadzący'},{asset:'a2',name:'Chórki'}]")
mock=mock.replace('get(){return paused}','get(){return this._paused!==false}').replace('paused=true}});','this._paused=true}});').replace('paused=false;return Promise.resolve()','this._paused=false;return Promise.resolve()')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);p=browser.new_page(viewport={'width':1360,'height':900});p.set_default_timeout(5000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));setup(p,'operator');p.wait_for_selector('.song-row');p.evaluate('pitch.prepare=async()=>true');p.get_by_role('button',name='Dodaj do kolejki: Moonspell – Love Crimes',exact=True).click();p.locator('#queue-start').click();p.wait_for_function("performanceQueue.phase()==='waiting'")
 names=p.locator('#track label span')
 assert names.all_text_contents()==['Ścieżka 1','Ścieżka 2','Ścieżka 3']
 assert p.locator('#audio-hide-track-names').is_checked()
 p.evaluate("window.kara.saveAudio=async prefs=>window.savedAudio=prefs")
 checks=p.locator('#track input[type=checkbox]');sliders=p.locator('#track input[type=range]');outputs=p.locator('#track output');assert checks.count()==sliders.count()==3;assert sliders.nth(0).is_enabled() and sliders.nth(1).is_disabled();checks.nth(1).check();checks.nth(2).check();sliders.nth(1).fill('25');sliders.nth(2).fill('60');assert p.evaluate('mixer.trackVolumes')==[1,.25,.6];assert outputs.all_text_contents()==['100%','25%','60%'];checks.nth(1).uncheck();assert sliders.nth(1).is_disabled();checks.nth(1).check();assert sliders.nth(1).input_value()=='25';p.locator('#play').click();p.wait_for_function("performanceQueue.phase()==='playing'");sliders.nth(1).fill('0');assert p.evaluate('mixer.trackVolumes')==[1,0,.6];assert checks.nth(1).is_checked();sliders.nth(1).fill('25')
 for hidden,expected in [(False,'Wokal prowadzący'),(True,'Ścieżka 2')]:
  p.evaluate("$('audio-hide-track-names').click()")
  assert p.evaluate('savedAudio.hideTrackNames')==hidden
  assert names.nth(1).text_content()==names.nth(1).get_attribute('title')==expected
  assert sliders.nth(1).get_attribute('aria-label')=='Głośność: '+expected+('' if hidden else ' (ścieżka 2)')
  assert p.evaluate('mixer.trackVolumes')==[1,.25,.6] and not p.evaluate('audio.paused')
 p.evaluate("$('title').textContent='Przykładowy utwór';$('artist').textContent='Przykład trzech ścieżek audio'");p.locator('.brand-icon').evaluate('(img,url)=>img.src=url','data:image/png;base64,'+base64.b64encode((pathlib.Path(root)/'assets/karajoy-icon.png').read_bytes()).decode());p.wait_for_function("document.querySelector('.brand-icon').naturalWidth===512");p.screenshot(path=str(preview/'KaraJoy-0.30-mixer-preview.png'));p.locator('#play').click();assert p.evaluate('audio.paused');sliders.nth(0).fill('80');assert p.evaluate('mixer.trackVolumes')==[.8,.25,.6];p.locator('#queue-stop').click();p.evaluate("load({base:'kjmedia://song/test/',manifest:{title:'Single',artist:'Test',audio:[{asset:'a0',name:'Podkład'}],extensions:{}},scene:{width:1280,height:720,layers:[]}})");assert checks.count()==sliders.count()==1 and checks.first.is_checked();assert sliders.first.input_value()=='100';assert p.evaluate('mixer.trackVolumes')==[1];assert not errors,errors;browser.close();print('Chromium mocked IPC/audio: per-track levels, live changes, mute/restore, readout, new-song reset: PASS')
