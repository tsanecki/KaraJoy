# Real Chromium media elements and Web Audio summing; generated WAV tones only.
# about:blank has no AudioWorklet, so the existing DSP has separate Node tests.
import base64, io, math, os, pathlib, struct, wave
from playwright.sync_api import sync_playwright
src=pathlib.Path(__file__).resolve().parents[1]/'src'
def tone(f):
 b=io.BytesIO()
 with wave.open(b,'wb') as w:
  w.setparams((1,2,24000,0,'NONE','not compressed'));w.writeframes(b''.join(struct.pack('<h',int(10000*math.sin(2*math.pi*f*i/24000))) for i in range(24000*12)))
 return 'data:audio/wav;base64,'+base64.b64encode(b.getvalue()).decode()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);p=b.new_page();p.set_content('<audio id="master" preload="auto"></audio><script>'+ (src/'audio-mixer.js').read_text()+'</script>');p.evaluate('''(urls) => {window.master=document.querySelector('audio');window.followers=[];window.errors=[];window.mix=KaraMixer.create(master,{makeAudio:()=>{const a=document.createElement('audio');followers.push(a);return a},onError:e=>errors.push(e)});mix.load(urls.map(url=>({url})));mix.select(1,true);setInterval(()=>mix.sync(),20);}''',[tone(440),tone(880)]);p.wait_for_function('master.readyState>=2 && followers[0].readyState>=2',timeout=8000);p.evaluate('''async () => {const ctx=new AudioContext();await ctx.resume();const bus=mix.connect(ctx);window.analyser=ctx.createAnalyser();analyser.fftSize=4096;analyser.smoothingTimeConstant=0;bus.connect(analyser);analyser.connect(ctx.destination);await master.play()}''');p.wait_for_function('!followers[0].paused && master.currentTime>.6',timeout=8000)
 def spectrum():return p.evaluate('''() => {const a=analyser,x=new Float32Array(a.frequencyBinCount);a.getFloatFrequencyData(x);const bin=f=>Math.round(f*2*x.length/a.context.sampleRate);const peak=f=>Math.max(...x.slice(bin(f)-2,bin(f)+3));return [peak(440),peak(880)]}''')
 p.wait_for_timeout(350);both=spectrum();print('Mixed 440 Hz / 880 Hz peaks (dB):',both);assert both[0]>-55 and both[1]>-55,both
 p.evaluate('mix.setTrackVolume(1,.25)');p.wait_for_timeout(350);quiet=spectrum();print('Second stem at 25% (dB):',quiet);assert abs(quiet[0]-both[0])<2 and 9<both[1]-quiet[1]<15,(both,quiet)
 p.evaluate('mix.setTrackVolume(1,0)');p.wait_for_timeout(350);zero=spectrum();print('Second stem at 0% (dB):',zero);assert abs(zero[0]-both[0])<2 and zero[1]<zero[0]-25,zero
 p.evaluate('mix.setTrackVolume(1,1)');p.wait_for_timeout(350);restored=spectrum();assert abs(restored[1]-both[1])<2,restored
 p.evaluate('mix.select(0,false)');p.wait_for_timeout(900);only=spectrum();print('Only 880 Hz:',only);assert only[1]>-55 and only[0]<only[1]-25,only
 p.evaluate('mix.select(0,true);master.currentTime=5;master.playbackRate=1.2');p.wait_for_timeout(600);delta=p.evaluate('Math.abs(master.currentTime-followers[0].currentTime)');print('Seek and rate drift (s):',delta);assert delta<.15;assert p.evaluate('followers[0].playbackRate')==1.2
 p.evaluate('master.pause()');p.wait_for_function('followers[0].paused');p.evaluate('mix.load([{url:master.src}])');assert p.evaluate('followers[0].paused && !followers[0].getAttribute("src")');assert p.evaluate('errors')==[],p.evaluate('errors');b.close();print('Real Chromium Web Audio mix / toggle / rate / seek / pause / cleanup: PASS')
