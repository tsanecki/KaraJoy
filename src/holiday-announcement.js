/* Seasonal announcement decorations; local calendar, no network or saved settings. */
(function(root){
 function easter(year){
  const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;
  return new Date(year,Math.floor(n/31)-1,n%31+1);
 }
 function season(date=new Date()){
  const month=date.getMonth(),day=date.getDate();
  if(month===11&&day>=15&&day<=26)return 'christmas';
  if((month===11&&day===31&&date.getHours()>=18)||(month===0&&day===1&&date.getHours()<6))return 'newyear';
  const sunday=easter(date.getFullYear()),monday=new Date(sunday);monday.setDate(monday.getDate()+1);
  return [sunday,monday].some(d=>d.getMonth()===month&&d.getDate()===day)?'easter':null;
 }
 if(typeof module!=='undefined')module.exports={season,easter};
 if(!root.document)return;
 const host=document.getElementById('announcement');if(!host)return;
 const layer=document.createElement('div');layer.className='holiday-particles';layer.setAttribute('aria-hidden','true');host.prepend(layer);
 let active=null;
 function refresh(){
  const next=host.hidden?null:season();if(next===active)return;active=next;layer.replaceChildren();if(!next)return;
  const symbols=next==='christmas'?['hat','⭐']:next==='newyear'?['🎈']:['🥚','🐇'];
  for(let i=0;i<24;i++){
   const item=document.createElement('span'),symbol=symbols[i%symbols.length];
   if(symbol==='hat')item.innerHTML='<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#db273c" d="M12 47Q19 7 42 13L55 36 44 38 36 23Q35 41 43 47Z"/><path fill="#fff5e8" d="M9 44Q29 36 46 44L47 53Q27 48 9 54Z"/><circle cx="53" cy="38" r="7" fill="#fff5e8"/></svg>';
   else item.textContent=symbol;
   item.style.setProperty('--x',((i*37+7)%100)+'%');item.style.setProperty('--duration',(12+i%9)+'s');item.style.setProperty('--delay',(-i*2.7)+'s');item.style.setProperty('--size',(22+i%5*5)+'px');item.style.setProperty('--drift',((i%2?1:-1)*(25+i%6*12))+'px');layer.append(item);
  }
 }
 new MutationObserver(refresh).observe(host,{attributes:true,attributeFilter:['hidden']});
 setInterval(refresh,60000);refresh();
})(globalThis);
