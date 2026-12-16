# Chromium UI smoke with mock Electron IPC and song audio.
import pathlib, os, base64
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).parent
setup_code=(base/'ui-smoke-0.24.py').read_text().split('with sync_playwright() as pw:')[0]
# Embed the real logo for screenshots taken without a local HTTP server.
setup_code=setup_code.replace("html=pathlib.Path(root+'/index.html').read_text()", "html=pathlib.Path(root+'/index.html').read_text().replace('assets/karajoy-icon.png','data:image/png;base64,'+base64.b64encode(pathlib.Path(root+'/assets/karajoy-icon.png').read_bytes()).decode())")
exec(setup_code)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);p=browser.new_page(viewport={'width':1360,'height':900});p.set_default_timeout(5000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));setup(p,'operator');p.wait_for_selector('.song-row');p.evaluate('pitch.prepare=async()=>true')
 rate=p.locator('#rate');assert rate.get_attribute('type')=='range';assert rate.input_value()=='1';assert p.locator('#rate-value').inner_text()=='100%'
 for name in ['Moonspell – Love Crimes','Samael – Moongate']:
  p.get_by_role('button',name='Dodaj do kolejki: '+name,exact=True).click()
 p.locator('.queue-select').first.click();q=p.locator('#queue-editor input[type=range]');assert q.input_value()=='100';q.fill('91');assert p.locator('.queue-rate-value').inner_text()=='91%';assert p.evaluate('performanceQueue.snapshot().pending[0].rate')==91
 q.press('ArrowRight');assert q.input_value()=='92';assert p.evaluate('performanceQueue.snapshot().pending[0].rate')==92
 p.locator('.queue-select').last.click();q.fill('115');assert p.evaluate('performanceQueue.snapshot().pending[1].rate')==115
 p.locator('.queue-select').first.click();assert q.input_value()=='92';assert p.locator('.queue-rate-value').inner_text()=='92%'
 p.locator('#queue-start').click();p.wait_for_function("performanceQueue.phase()==='waiting'");assert rate.is_disabled();assert rate.input_value()=='0.92';assert p.locator('#rate-value').inner_text()=='92%';assert p.evaluate('audio.playbackRate')==.92
 p.locator('#play').click();p.wait_for_function("performanceQueue.phase()==='playing'");assert rate.is_enabled();rate.fill('1.07');assert p.evaluate('audio.playbackRate')==1.07;assert p.locator('#rate-value').inner_text()=='107%';rate.press('ArrowRight');assert p.evaluate('audio.playbackRate')==1.08;assert p.locator('#rate-value').inner_text()=='108%';assert p.evaluate('performanceQueue.snapshot().current.rate')==92
 p.locator('.queue-select').first.click();assert q.input_value()=='115';p.screenshot(path=str(preview/'KaraJoy-0.28-tempo-preview.png'));p.set_viewport_size({'width':1024,'height':768});assert p.locator('#queue-panel').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');assert q.is_visible();p.set_viewport_size({'width':1360,'height':900})
 p.locator('#transport-defer').click();p.wait_for_function("performanceQueue.phase()==='waiting'");assert p.locator('#rate-value').inner_text()=='115%';assert p.evaluate('performanceQueue.snapshot().pending[0].rate')==92
 p.locator('#play').click();p.wait_for_function("performanceQueue.phase()==='playing'");rate.press('Home');assert p.evaluate('audio.playbackRate')==.75;rate.press('End');assert p.evaluate('audio.playbackRate')==1.25;assert p.locator('#rate-value').inner_text()=='125%';assert not errors,errors
 browser.close()
print('PASS: live and queue tempo sliders, keyboard, bounds, saved tempo, defer, and live playback rate.')
