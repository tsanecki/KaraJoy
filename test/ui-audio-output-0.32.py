# Chromium UI with mocked Electron IPC and device enumeration; physical routing is not emulated as real hardware.
import pathlib, os, json, base64
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).parent
exec((base/'ui-smoke-0.24.py').read_text().split('with sync_playwright() as pw:')[0])
original=mock
initial={'deviceId':'','delayMs':0}
def start(browser,prefs):
 global mock
 injection=''';window.audioSaved=DATA;window.kara.loadQueueSession=()=>({data:{version:1,entries:[]}});window.kara.persistQueueSession=()=>({ok:true});const origSettings=window.kara.settings;window.kara.settings=async()=>({...await origSettings(),audio:audioSaved});window.kara.saveAudio=async p=>{window.audioSaved=p;calls.push(['audio',p]);};window.devicesMock=[{kind:'audiooutput',deviceId:'usb',label:'USB Audio'},{kind:'audiooutput',deviceId:'bt',label:'Bluetooth'},{kind:'audioinput',deviceId:'mic',label:'Microphone'}];const md=new EventTarget();md.enumerateDevices=async()=>window.devicesMock;Object.defineProperty(navigator,'mediaDevices',{value:md});'''.replace('DATA',json.dumps(prefs))
 mock=original.rstrip().removesuffix('})();')+injection+'})();'
 p=browser.new_page(viewport={'width':1360,'height':1000});p.set_default_timeout(5000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));setup(p,'operator');p.wait_for_selector('.song-row');p.locator('#settings-open').click();p.wait_for_function("document.querySelector('#audio-device').options.length===3");return p,errors
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);p,errors=start(browser,initial)
 assert p.locator('#audio-device').input_value()=='';assert p.locator('#audio-delay-value').inner_text()=='0 ms';assert p.locator('#audio-device option').all_text_contents()==['Domyślne urządzenie systemowe','USB Audio','Bluetooth']
 p.locator('#audio-device').select_option('bt');p.wait_for_function("audioSaved.deviceId==='bt'");p.locator('#audio-delay').fill('350');p.wait_for_function('audioSaved.delayMs===350');assert p.locator('#audio-delay-value').inner_text()=='+350 ms';assert p.evaluate('AudioOutput.visualTime(1000,audioPreferences.delayMs,1.25)')==562.5
 p.locator('#audio-delay-reset').click();p.wait_for_function('audioSaved.delayMs===0');p.locator('#audio-delay').fill('-200');p.wait_for_function('audioSaved.delayMs===-200');prefs=p.evaluate('audioSaved');p.evaluate("devicesMock=devicesMock.filter(d=>d.deviceId!=='bt');navigator.mediaDevices.dispatchEvent(new Event('devicechange'))");p.wait_for_function("document.querySelector('#audio-device').selectedOptions[0].textContent.includes('niedostępne')");assert p.locator('#audio-device').input_value()=='bt';assert not errors,errors;p.close()
 p,errors=start(browser,prefs);assert p.locator('#audio-device').input_value()=='bt';assert p.locator('#audio-delay-value').inner_text()=='-200 ms';p.locator('#audio-delay').fill('350');p.wait_for_function('audioSaved.delayMs===350');p.locator('.brand-icon').evaluate('(img,url)=>img.src=url','data:image/png;base64,'+base64.b64encode((pathlib.Path(root)/'assets/karajoy-icon.png').read_bytes()).decode());p.screenshot(path=str(preview/'KaraJoy-0.32-audio-settings-preview.png'));assert not errors,errors;browser.close()
print('PASS: output enumeration, selection, signed correction, reset, persistence, device disappearance and restart (mock IPC/devices).')
