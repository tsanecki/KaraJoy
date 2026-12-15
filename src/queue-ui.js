// Announcement is independent of the song clock; it can be shown before any song is loaded.
function showAnnouncement(value){const a=KaraQueue.announcement(value);$('announcement').hidden=!a;if(!a)return;$('announce-label').textContent=a.phase==='error'?'WYSTĘP WSTRZYMANY':'NASTĘPNY WYSTĘP';$('announce-artist').textContent=a.artist||'Nieznany artysta';$('announce-title').textContent=a.title||'Bez tytułu';$('announce-singer').textContent='Śpiewa: '+(a.singer||'—');$('announce-count').textContent=a.phase==='loading'?'Przygotowanie utworu…':a.phase==='starting'?'Rozpoczynamy…':a.phase==='error'?'Oczekiwanie na DJ-a':a.remaining===null?'Oczekiwanie na DJ-a':`Start za ${a.remaining} s`;}
if(audience){window.kara.onAnnouncement?.(showAnnouncement);}
let queuePrefs=KaraQueue.preferences(),performanceQueue=null;
function applyQueuePrefs(p){queuePrefs=KaraQueue.preferences(p);$('queue-mode').value=queuePrefs.mode;$('queue-seconds').value=queuePrefs.seconds;$('queue-seconds').disabled=queuePrefs.mode==='manual';}
function addToQueue(s){if(!performanceQueue?.add(s,{singer:'',rate:100,key:0})){status('Kolejka jest pełna.');return;}}
if(!audience){
 let listKey='',lastAnnouncement='',lastActive=false,settingsSeq=0,dragId=null,selectedId=null,editorId=null,renderedSelection=null;
 function clearDrop(){for(const r of $('queue-list').querySelectorAll('.drop-before,.drop-after'))r.classList.remove('drop-before','drop-after');}
 function endDrag(){dragId=null;clearDrop();for(const r of $('queue-list').querySelectorAll('.dragging'))r.classList.remove('dragging');}
 function dragPosition(e,row){const rect=row.getBoundingClientRect();return e.clientY<rect.top+rect.height/2?'before':'after';}
 function wireDrag(row,handle,p){handle.draggable=true;handle.addEventListener('dragstart',e=>{dragId=p.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(p.id));row.classList.add('dragging');});handle.addEventListener('dragend',endDrag);row.addEventListener('dragover',e=>{if(dragId===null||dragId===p.id){clearDrop();return;}e.preventDefault();e.dataTransfer.dropEffect='move';clearDrop();row.classList.add('drop-'+dragPosition(e,row));});row.addEventListener('dragleave',e=>{if(!row.contains(e.relatedTarget))row.classList.remove('drop-before','drop-after');});row.addEventListener('drop',e=>{if(dragId===null)return;e.preventDefault();const id=dragId,position=dragPosition(e,row);endDrag();performanceQueue.reorder(id,p.id,position);});}
 document.addEventListener('dragend',endDrag);
 function deferCurrent(){if(operatorBusy||!['waiting','playing'].includes(performanceQueue.phase()))return;document.activeElement?.blur();performanceQueue.defer();}
 function button(label,fn,disabled=false){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;b.disabled=disabled;return b;}
 // The list holds only the performance identity and title; the editor is a separate,
 // stable DOM subtree so countdown ticks, edits and drag/drop never interrupt typing.
 function selectPending(id){selectedId=id;renderPending(performanceQueue.snapshot());}
 function renderEditor(s){
  const panel=$('queue-editor'),i=s.pending.findIndex(p=>p.id===selectedId),p=s.pending[i];
  if(!p){selectedId=null;editorId=null;panel.hidden=true;panel.replaceChildren();return;}
  panel.hidden=false;
  if(editorId!==p.id){
   editorId=p.id;panel.replaceChildren();
   const head=document.createElement('div');head.className='queue-editor-heading';
   const heading=document.createElement('h3');heading.textContent='Ustawienia występu';
   const close=button('×',()=>{const id=selectedId;selectPending(null);$('queue-list').querySelector(`[data-queue-id="${id}"] .queue-select`)?.focus();});close.setAttribute('aria-label','Zamknij ustawienia występu');head.append(heading,close);panel.append(head);
   const title=document.createElement('p');title.className='queue-editor-title';title.textContent=`${p.artist||'Nieznany artysta'} – ${p.title}`;title.title=title.textContent;panel.append(title);
   const fields=document.createElement('div');fields.className='queue-fields';
   function field(label,input){const l=document.createElement('label');l.textContent=label;l.append(input);fields.append(l);}
   function edit(values){performanceQueue.edit(p.id,values,false);}
   const singer=document.createElement('input');singer.id='singer-'+p.id;singer.type='text';singer.maxLength=100;singer.placeholder='Imię śpiewającego';singer.value=p.singer;singer.oninput=()=>edit({singer:singer.value});singer.onchange=()=>{singer.value=KaraQueue.performance({singer:singer.value}).singer;};field('Śpiewa',singer);
   const rate=document.createElement('input');rate.id='queue-rate-'+p.id;rate.type='range';rate.min=75;rate.max=125;rate.step=1;rate.value=p.rate;rate.setAttribute('aria-label','Tempo występu');
   const rateValue=document.createElement('output');rateValue.htmlFor=rate.id;rateValue.className='queue-rate-value';
   const showRate=()=>{const text=rate.value+'%';rateValue.textContent=text;rate.setAttribute('aria-valuetext',text);};
   rate.oninput=rate.onchange=()=>{showRate();edit({rate:+rate.value});};showRate();
   const rateLabel=document.createElement('label');rateLabel.className='queue-tempo';rateLabel.htmlFor=rate.id;const rateHead=document.createElement('span');rateHead.className='queue-tempo-heading';rateHead.append('Tempo',rateValue);rateLabel.append(rateHead,rate);fields.append(rateLabel);
   const keyInput=document.createElement('input');keyInput.type='number';keyInput.min=-6;keyInput.max=6;keyInput.step=1;keyInput.value=p.key;keyInput.oninput=()=>edit({key:keyInput.value||0});keyInput.onchange=()=>{keyInput.value=KaraQueue.performance({key:keyInput.value||0}).key;};field('Tonacja (półtony)',keyInput);panel.append(fields);
   const actions=document.createElement('div');actions.className='queue-editor-actions';
   const up=button('↑',()=>performanceQueue.move(p.id,-1));up.id='queue-editor-up';up.setAttribute('aria-label','Przesuń występ wyżej');up.title='Przesuń wyżej';
   const down=button('↓',()=>performanceQueue.move(p.id,1));down.id='queue-editor-down';down.setAttribute('aria-label','Przesuń występ niżej');down.title='Przesuń niżej';
   const remove=button('Usuń',()=>performanceQueue.remove(p.id));remove.setAttribute('aria-label','Usuń występ '+p.title);actions.append(up,down,remove);panel.append(actions);
  }
  $('queue-editor-up').disabled=i===0;$('queue-editor-down').disabled=i===s.pending.length-1;
 }
 function renderPending(s){
  if(!s.pending.some(p=>p.id===selectedId))selectedId=null;
  const key=JSON.stringify(s.pending.map(p=>[p.id,p.artist,p.title]));const list=$('queue-list'),changed=key!==listKey;
  if(changed){listKey=key;endDrag();const scroll=list.scrollTop;list.replaceChildren();
   s.pending.forEach((p,i)=>{const row=document.createElement('article');row.className='queue-row';row.dataset.queueId=p.id;
    const handle=document.createElement('span');handle.className='queue-grip';handle.textContent='⠿';handle.title='Przeciągnij, aby zmienić kolejność';handle.setAttribute('aria-hidden','true');wireDrag(row,handle,p);
    const title=button('',()=>selectPending(p.id));title.className='queue-select';title.setAttribute('aria-controls','queue-editor');title.title=`${p.artist||'Nieznany artysta'} – ${p.title}`;const number=document.createElement('span');number.className='queue-number';number.textContent=`${i+1}.`;const text=document.createElement('span');text.className='queue-song-title';text.textContent=title.title;title.append(number,text);row.append(handle,title);list.append(row);
   });list.scrollTop=scroll;
  }
  if(changed||renderedSelection!==selectedId){for(const row of list.children){const selected=Number(row.dataset.queueId)===selectedId;row.classList.toggle('selected',selected);row.querySelector('.queue-select').setAttribute('aria-pressed',String(selected));}renderedSelection=selectedId;}
  renderEditor(s);
 }
 function renderQueue(s){const active=s.phase!=='idle';const current=s.current;$('queue-count').textContent=`${s.pending.length} w kolejce`;$('queue-status').textContent=({idle:s.pending.length?'Gotowa do uruchomienia.':'Kolejka jest pusta.',loading:'Wczytywanie następnego utworu…',waiting:s.remaining===null?'Naciśnij PLAY lub spację.':`Start za ${s.remaining} s`,starting:'Rozpoczynanie odtwarzania…',playing:'Trwa występ.',error:'Błąd: '+s.error+' — ponów lub pomiń.'})[s.phase];$('queue-current').hidden=!current;$('queue-current').textContent=current?`${current.artist||'Nieznany artysta'} – ${current.title} · Śpiewa: ${current.singer||'—'} · ${current.rate}% · ${KaraPitch.format(current.key)} półtonów`:'';$('queue-start').hidden=active&&s.phase!=='error';$('queue-start').textContent=s.phase==='error'?'Ponów występ':'▶ Uruchom kolejkę';$('queue-start').disabled=operatorBusy||(!current&&!s.pending.length);$('queue-stop').hidden=!active;$('queue-stop').disabled=['loading','starting'].includes(s.phase);$('queue-next').hidden=!['playing','error'].includes(s.phase);$('queue-next').disabled=operatorBusy||$('queue-next').hidden;const canDefer=['waiting','playing'].includes(s.phase)&&!!current&&s.pending.length>0&&!operatorBusy;$('transport-defer').disabled=!canDefer;$('transport-defer').title=canDefer?'Przełóż występ na następną pozycję; przy powrocie zacznie się od początku':!current?'Brak aktywnego występu z kolejki':!s.pending.length?'Brak kolejnego występu':'Odłożenie chwilowo niedostępne';const locked=['loading','waiting','starting','error'].includes(s.phase);$('seek').disabled=locked;$('track').disabled=['loading','starting','error'].includes(s.phase);$('rate').disabled=locked;$('play').disabled=operatorBusy||['loading','starting','error'].includes(s.phase);$('pitch-down').disabled=locked||pitchFailed||pitch.key<=-6;$('pitch-up').disabled=locked||pitchFailed||pitch.key>=6;$('pitch-reset').disabled=locked||pitchFailed||pitch.key===0;renderPending(s);const a=KaraQueue.announcement(current&&{...current,phase:s.phase,remaining:s.remaining});const key=JSON.stringify(a);if(key!==lastAnnouncement){lastAnnouncement=key;showAnnouncement(a);window.kara.announcement?.(a);}if(active!==lastActive){lastActive=active;window.dispatchEvent(new Event('kara-busy'));}}
 performanceQueue=KaraQueue.create({prefs:()=>queuePrefs,change:renderQueue,pause:()=>audio.pause(),load:async p=>{const ok=await openOperator(()=>window.kara.playLibrary(p.songId),p.format!=='KJ',false,true);if(!ok)throw Error($('status').textContent||'Nie udało się otworzyć utworu. Odśwież bibliotekę.');setTempo(p.rate/100);setPitch(p.key);window.dispatchEvent(new CustomEvent('kara-queue-track',{detail:p.songId}));},play:async p=>{const ok=await pitch.prepare();if(p.key!==0&&(!ok||pitchFailed))throw Error('Zmiana tonacji niedostępna. Zatrzymaj kolejkę i zmień tonację występu.');setTempo(p.rate/100);setPitch(p.key);await audio.play();}});
 queueTransport={locked:()=>['loading','waiting','starting','error'].includes(performanceQueue.phase()),active:()=>performanceQueue.phase()!=='idle',label:()=>({loading:'Wczytywanie…',waiting:'▶ Rozpocznij występ',starting:'Uruchamianie…',error:'Występ wstrzymany'})[performanceQueue.phase()],handlePlay:()=>{const phase=performanceQueue.phase();if(phase==='waiting'){performanceQueue.start();return true;}return ['loading','starting','error'].includes(phase);},audioError:message=>{if(['waiting','playing'].includes(performanceQueue.phase()))performanceQueue.fail(message);}};
 $('queue-start').onclick=()=>{if(operatorBusy)return;document.activeElement?.blur();pitch.prepare().catch(()=>{});if(performanceQueue.phase()==='error')performanceQueue.retry();else performanceQueue.next();};$('transport-defer').onclick=deferCurrent;$('queue-next').onclick=()=>{if(operatorBusy)return;if(!['playing','error'].includes(performanceQueue.phase()))return;document.activeElement?.blur();performanceQueue.next();};$('queue-stop').onclick=()=>{document.activeElement?.blur();performanceQueue.stop();};
 audio.addEventListener('ended',()=>{if(performanceQueue.phase()==='playing')performanceQueue.next();});
 window.addEventListener('keydown',e=>{if(e.code!=='Space'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||!$('settings-page').hidden||e.target.closest?.('input,textarea,select,button,[contenteditable=true]'))return;e.preventDefault();if(!$('play').disabled)$('play').click();});
 window.addEventListener('kara-busy',()=>renderQueue(performanceQueue.snapshot()));setInterval(()=>performanceQueue.tick(),200);
 for(const id of ['queue-mode','queue-seconds'])$(id).onchange=async()=>{applyQueuePrefs({mode:$('queue-mode').value,seconds:$('queue-seconds').value});const seq=++settingsSeq;$('queue-settings-status').textContent='Zapisywanie…';try{await window.kara.saveQueue(queuePrefs);if(seq===settingsSeq)$('queue-settings-status').textContent='Zapisano.';}catch(e){if(seq===settingsSeq)$('queue-settings-status').textContent='Nie zapisano: '+e.message;}};
 renderQueue(performanceQueue.snapshot());
}
