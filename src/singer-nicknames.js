(function(root){
const DEFAULTS=[
 'Czesław Fałszuje','Zenon Mikrofon','Pavarotti z Biedronki','Głos Rozpaczy','Król Fałszu','Fałsz Gordon','Śpiewosław','Wokalny Wandal','Tonie Daleko','Janusz Oktawy','Głoszilla','MikroFonia','Adele z Radomia','Dźwiękoszłamacz','Nutoria','Wyjec Pospolity','Fałszywy Alarm','Wokalna Katastrofa','Disco Marek','Gardłomir','Sopran z Piwnicy','Śpiewający Schabowy','Basia Bez Basu','Krzysztof Krawczyknięty','Nutella Bez Nut','Refrenek','Nieczysty Ton','Operowy Seba','Muzyczny Dzban','Wysokie TONY Haliny','Głos z Zaświatów','Fałszomierz','Rozstrojony Stefan','Wyjoncé','Michał Wiśniefałsz','Królowa Gardła','Beznutny','Wokalny Kebab','Głos jak Tarka','Fałszywka','Akordowy Andrzej','Edyta Górniakord','Tenor Teoretyczny','Śpiewam Bo Mogę','Nutny Patryk','Sanah bez Skali','Gardełko Zagłady','Wujek Refren','O Matko Jak Wyje','Ciszej Nie Umiem','Freddie Murky','Ariana Off-Key','Britney Squeals','Justin Be-Loud','Elvis Pretzel','Pitch Please','Mic Tyson','Post Melon','Scream Shady','Billie Eyelash','Lady Haha','Bruno Bars','Taylor Screech','Ed Screamran','Shakiraoke','Notorious B.A.D.','Snoop Mic','The Weekoff','Katy Scary','Adele-ish','Vocal Disaster','Tone Deaf Tony','Sir Singsalot','Mic Dropout','Captain Karaoke','The Singing Potato','Scream Queen','DJ Bad Notes','Sofa Sinatra','Nacho Average Singer','Vocal Volcano','Pitch Happens','Microwave Diva','Lord of the Strings','No Note November','Singing Nugget','Shower Superstar','Wrong Direction','Awkward Minaj','Rock Bottom Star','The Rolling Tones','Panic! At The Karaoke','Beyoncé-ish','Bass Invader','Harry Stylophone','The Unmuted','ABBA-solute Chaos','Dua Screama','The Last Brain Cell'
];
function normalize(value){
 const source=Array.isArray(value)?value:DEFAULTS;
 return [...new Set(source.filter(x=>typeof x==='string').map(x=>x.trim()).filter(Boolean))].slice(0,500);
}
const api={DEFAULTS:Object.freeze([...DEFAULTS]),normalize};
if(typeof module!=='undefined')module.exports=api;else root.KaraSingerNicknames=api;
})(globalThis);
