const {test}=require('node:test'),assert=require('node:assert/strict'),{season}=require('../src/holiday-announcement.js');
test('seasonal announcements respect local date boundaries and movable Easter',()=>{
 const s=(y,m,d,h=12)=>season(new Date(y,m-1,d,h));
 assert.equal(s(2026,12,14),null);assert.equal(s(2026,12,15),'christmas');assert.equal(s(2026,12,26),'christmas');assert.equal(s(2026,12,27),null);
 assert.equal(s(2026,12,31,17),null);assert.equal(s(2026,12,31,18),'newyear');assert.equal(s(2027,1,1,5),'newyear');assert.equal(s(2027,1,1,6),null);
 assert.equal(s(2026,4,5),'easter');assert.equal(s(2026,4,6),'easter');assert.equal(s(2026,4,7),null);assert.equal(s(2027,3,28),'easter');assert.equal(s(2027,3,29),'easter');
});
