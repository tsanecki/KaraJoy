# Real local MP4 playback; only the song audio and Electron IPC are mocked.
import pathlib, os, base64, re
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).parent
exec((base/'ui-smoke-0.24.py').read_text().split('with sync_playwright() as pw:')[0])
mock=mock.replace('HTMLMediaElement.prototype','HTMLAudioElement.prototype').replace('onSong:()=>{},onClock:()=>{}','onSong:fn=>{window.receiveSong=fn},onClock:fn=>{window.receiveClock=fn}')
# Navigation to localhost/file URLs is blocked in this test environment.
# Use the actual MP4 bytes in a Blob; only the transport URL is substituted.
mp4=base64.b64encode((pathlib.Path(root)/'assets/plasma.mp4').read_bytes()).decode()
logo=base64.b64encode((pathlib.Path(root)/'assets/karajoy-logo.webp').read_bytes()).decode()
icon=base64.b64encode((pathlib.Path(root)/'assets/karajoy-icon.png').read_bytes()).decode()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']); errors=[]
 def open_page(view,w,h):
  p=browser.new_page(viewport={'width':w,'height':h});p.set_default_timeout(10000);p.on('pageerror',lambda e:errors.append(str(e)));p.evaluate(mock)
  blob=p.evaluate("b=>URL.createObjectURL(new Blob([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],{type:'video/mp4'}))",mp4)
  html=pathlib.Path(root+'/index.html').read_text();html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',html);html=html.replace('assets/plasma.mp4',blob).replace('assets/karajoy-logo.webp','data:image/webp;base64,'+logo).replace('assets/karajoy-icon.png','data:image/png;base64,'+icon)
  html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+pathlib.Path(root+'/style.css').read_text()+'</style>');html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+pathlib.Path(root+'/'+m[1]).read_text()+'</script>',html)
  if view=='audience': html=html.replace("const audience=new URLSearchParams(location.search).get('view')==='audience'",'const audience=true')
  p.set_content(html);p.wait_for_function("!$('idle-video').paused && !$('idle-video').hidden && $('idle-video').currentTime>0.1");return p
 def state(p,visible):
  p.wait_for_function("$('idle-background').hidden === "+str(not visible).lower());p.wait_for_function("$('idle-video').paused === "+str(not visible).lower())
 p=open_page('operator',1360,900);a=open_page('audience',1280,720);p.wait_for_selector('.song-row');p.evaluate('pitch.prepare=async()=>true')
 assert p.locator('.brand-icon').is_visible() and a.locator('.brand-icon').is_hidden()
 assert p.evaluate("document.querySelector('.brand-icon').naturalWidth===512")
 for page in [p,a]:
  page.wait_for_function("document.querySelector('.idle-logo').naturalWidth===1254")
  assert page.locator('.idle-logo').is_visible()
 assert a.evaluate("$('idle-video').muted && $('idle-video').loop && $('idle-video').duration===20")
 a.screenshot(path=str(preview/'KaraJoy-0.27-idle-preview.png'));p.screenshot(path=str(preview/'KaraJoy-0.27-DJ-preview.png'))
 # Verify real looping near the end (no audio or playback simulation for this element).
 a.evaluate("$('idle-video').currentTime=19.7");a.wait_for_function("$('idle-video').currentTime<1 && !$('idle-video').paused")
 for name in ['Moonspell – Love Crimes','Samael – Moongate']:
  p.get_by_role('button',name='Dodaj do kolejki: '+name,exact=True).click()
 p.locator('#queue-start').click();p.wait_for_function("performanceQueue.phase()==='waiting'");state(p,True)
 a.evaluate("x=>receiveAnnouncement(x)",p.evaluate('lastAnnouncement'));a.wait_for_selector('#announcement');state(a,True)
 assert p.locator('.idle-logo').is_hidden() and a.locator('.idle-logo').is_hidden()
 a.screenshot(path=str(preview/'KaraJoy-0.27-announcement-preview.png'))
 # Mirror song and clock IPC to the audience.
 a.evaluate('d=>receiveSong(d)',p.evaluate('song'))
 p.locator('#play').click();p.wait_for_function("performanceQueue.phase()==='playing'");state(p,False)
 p.wait_for_function('lastClock.stageIdle===false');a.evaluate('x=>receiveAnnouncement(x)',None);a.evaluate('d=>receiveClock(d)',p.evaluate('lastClock'));state(a,False)
 assert p.locator('.idle-logo').is_hidden() and a.locator('.idle-logo').is_hidden()
 p.locator('#play').click();state(p,True);p.wait_for_function('lastClock.stageIdle===true');a.evaluate('d=>receiveClock(d)',p.evaluate('lastClock'));state(a,True)
 assert p.locator('.idle-logo').is_visible() and a.locator('.idle-logo').is_visible()
 p.locator('#play').click();state(p,False)
 p.locator('#transport-defer').click();p.wait_for_function("performanceQueue.phase()==='waiting'");state(p,True);a.evaluate('x=>receiveAnnouncement(x)',p.evaluate('lastAnnouncement'));state(a,True)
 p.locator('#queue-stop').click();state(p,True);assert p.locator('#announcement').is_hidden();assert p.locator('.idle-logo').is_visible();assert not errors,errors
 browser.close()
print('PASS: real logos, branding visibility, real MP4 looping, idle, queue announcement, playback, pause/resume, defer, stop and audience clock.')
