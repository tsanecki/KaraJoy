# Chromium with mocked Electron IPC; real settings controls and conversion progress display.
import pathlib, os, base64
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).parent
setup_code=(base/'ui-smoke-0.24.py').read_text().split('with sync_playwright() as pw:')[0]
setup_code=setup_code.replace("html=pathlib.Path(root+'/index.html').read_text()", "html=pathlib.Path(root+'/index.html').read_text().replace('assets/karajoy-icon.png','data:image/png;base64,'+base64.b64encode(pathlib.Path(root+'/assets/karajoy-icon.png').read_bytes()).decode())")
exec(setup_code)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);p=browser.new_page(viewport={'width':1360,'height':1250});p.set_default_timeout(5000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));setup(p,'operator');p.wait_for_selector('.song-row');p.locator('#settings-open').click()
 checkbox=p.locator('#library-save-converted');pref=p.locator('#library-double-click');assert not checkbox.is_checked();assert pref.input_value()=='queue';p.screenshot(path=str(preview/'KaraJoy-0.29-settings-preview.png'))
 checkbox.check();p.wait_for_function("calls.some(c=>c[0]==='libraryPrefs' && c[1].saveConverted===true && c[1].doubleClick==='queue')");pref.select_option('play');p.wait_for_function("calls.some(c=>c[0]==='libraryPrefs' && c[1].saveConverted===true && c[1].doubleClick==='play')");assert checkbox.is_checked();p.locator('#settings-back').click();p.locator('#settings-open').click();assert checkbox.is_checked();checkbox.uncheck();p.wait_for_function("calls.at(-1)[1].saveConverted===false && calls.at(-1)[1].doubleClick==='play'");assert p.locator('#library-prefs-status').inner_text()=='Zapisano.'
 # Simulate completion notifications; text must reflect the actual export outcome.
 for state,expected in [('disabled','bez zapisu KJ'),('saved','zapisany i wczytany'),('exists','bez zmian'),('error','nie udało się zapisać')]:
  p.evaluate('(state)=>displayImport({stage:"done",percent:100,output:{state,path:"/test/song.kj",message:"EACCES"}})',state);assert expected in p.locator('#import-detail').inner_text()
 # Reinitialize UI with stored preference as if relaunched.
 p2=browser.new_page(viewport={'width':1360,'height':1250});original=mock;mock=mock.replace("let librarySettings={doubleClick:'queue'}", "let librarySettings={doubleClick:'play',saveConverted:true}");setup(p2,'operator');p2.wait_for_selector('.song-row');p2.locator('#settings-open').click();assert p2.locator('#library-save-converted').is_checked();assert p2.locator('#library-double-click').input_value()=='play';assert not errors,errors;browser.close()
print('PASS: opt-in checkbox, independent double-click setting, stored preference on restart, truthful conversion progress.')
