from playwright.sync_api import sync_playwright
from pathlib import Path
# Optional Chromium test with real decoding, synthetic audio and a mock Electron bridge.
import os, subprocess, tempfile
root=Path(__file__).resolve().parents[1]
os.chdir(root)
temp=tempfile.TemporaryDirectory()
for extension in ['mp3','ogg']:
 subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','sine=frequency=500:duration=45',str(Path(temp.name)/('br.'+extension))],check=True)

mock=Path('test/ui-smoke-0.24.py').read_text().split("mock=r'''")[1].split("'''")[0]
mock=mock[:mock.index('Object.defineProperty')]+mock[mock.index(' window.kara='):]
mock+="""
window.brAudios=[];window.realAudio=Audio;window.Audio=function(){let el=new realAudio();brAudios.push(el);return el};
window.writes=[];let serial=0;
function tr(title){return {id:String(++serial),title,url:'PLACEHOLDER/br.'+title.split('.').pop()}}
kara.breakLoad=async()=>({tracks:[tr('Nocna trasa.mp3'),tr('Muzyka przy barze.ogg')],enabled:true,volume:.35,shuffle:false});
kara.breakSave=async data=>writes.push(data);
kara.breakPick=async()=>[tr('Dodany.mp3')];
kara.breakDrop=async files=>files.map(f=>tr(f.name));
"""
mock=mock.replace('PLACEHOLDER',Path(temp.name).resolve().as_uri())
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required','--allow-file-access-from-files'])
 p=b.new_page(viewport={'width':1150,'height':790})
 p.set_default_timeout(5500)
 errors=[]
 p.on('pageerror',lambda e: errors.append(str(e)))
 p.on('console',lambda msg:print(msg.text[:170],flush=True) if msg.type=='error' else None)
 p.add_init_script(mock)
 try:
  p.goto(Path('src/index.html').resolve().as_uri())
  p.wait_for_timeout(850)
  print('start',p.evaluate('[breakPlayer.playing,brAudios.length,brAudios[0]?.currentTime,brAudios[0]?.volume,document.querySelector("#break-notice").textContent]'),flush=True)
  assert p.evaluate('breakPlayer.playing')
  p.click('#break-toggle')
  p.click('#break-add')
  p.wait_for_function('()=>breakPlayer.list.tracks.length===3')
  p.click('#break-next')
  p.wait_for_function('()=>brAudios.at(-1).currentTime>.42 && brAudios.at(-1).src.endsWith(".ogg")')
  p.click('#break-shuffle')
  p.locator('#break-list li').nth(2).drag_to(p.locator('#break-list li').first,target_position={'x':7,'y':2})
  print('reorder',p.evaluate('writes.at(-1)'),flush=True)
  assert p.evaluate("breakPlayer.list.tracks[0].id==='3'")
  p.evaluate("""()=>{const dt=new DataTransfer();dt.items.add(new File(['a'],'Z zewnątrz.ogg'));const r=document.querySelectorAll('#break-list li')[1];r.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientY:r.getBoundingClientRect().top+1}));}""")
  p.wait_for_function("()=>breakPlayer.list.tracks[1]?.title==='Z zewnątrz.ogg'")
  assert p.evaluate('writes.at(-1).shuffle')
  p.locator('#break-list li').first.locator('button').last.click()
  p.click('#break-pause')
  p.wait_for_function('()=>brAudios.at(-1).paused')
  p.click('#break-play')
  p.wait_for_function('()=>brAudios.at(-1).volume===.35')
  p.evaluate("""async()=>{audio.src='../../br.mp3';await playKaraoke()}""")
  assert p.evaluate('brAudios.at(-1).paused && !audio.paused && brAudios.at(-1).volume===0')
  pos=p.evaluate('brAudios.at(-1).currentTime')
  p.evaluate("audio.pause()")
  p.wait_for_timeout(480)
  assert p.evaluate('brAudios.at(-1).paused')
  p.evaluate("audio.dispatchEvent(new Event('ended'))")
  p.wait_for_function('()=>brAudios.at(-1).volume===.35 && !brAudios.at(-1).paused')
  assert p.evaluate('brAudios.at(-1).currentTime')>=pos
  p.click('#break-shuffle')
  p.click('#break-previous')
  p.wait_for_function('()=>brAudios.at(-1).currentTime>.1 && brAudios.at(-1).src.endsWith(".mp3")')
  p.locator('#break-volume').fill('64')
  p.wait_for_function('()=>writes.at(-1).volume===.64')
  p.click('#break-stop')
  p.wait_for_function('()=>!breakPlayer.playing')
  p.click('#settings-open')
  p.uncheck('#break-auto')
  assert not p.evaluate('writes.at(-1).enabled')
  assert not errors,errors
  print('PASS',flush=True)
 finally:
  print('errors',errors[:4],flush=True)
  b.close()
