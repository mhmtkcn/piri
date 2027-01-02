const test=require('node:test'),assert=require('node:assert/strict'),I=require('../js/incidents.js');
const now=Date.parse('2027-01-02T12:00:00Z'),x=(o={})=>({id:'a',state:'planned',cables:['c1'],since:'2026-12-23T00:00:00Z',at:[1,2],located:true,url:'https://submarinecablestatus.com/incidents/a',...o});
test('snapshot check refuses unknown states and foreign links',()=>{
 assert.ok(I.valid({schema:1,incidents:[x()]}));assert.ok(!I.valid({schema:1,incidents:[x({state:'boom'})]}));
 assert.ok(!I.valid({schema:1,incidents:[x({url:'https://evil.example/incidents/a'})]}));assert.ok(!I.valid({schema:2,incidents:[]}));assert.ok(!I.valid(null));
});
test('dates read plainly',()=>{
 assert.equal(I.age(x(),now),'Open 10 days');assert.equal(I.age(x({state:'fixed',fixed:'2026-12-14T00:00:00Z'}),now),'Fixed 14 Dec 2026');
 assert.equal(I.due(x({etr_to:'2027-02-28'}),now),'repair expected by 28 Feb 2027');assert.equal(I.due(x({etr_to:'2026-12-31'}),now),'repair was due 31 Dec 2026');
 assert.equal(I.due(x({etr_to:'2027-01-02'}),now),'repair expected by 2 Jan 2027');assert.equal(I.due(x(),now),'no repair date yet');
 assert.equal(I.brief(x({state:'damaged'}),now),'Fault, no repair date yet · 10 days');
});
test('likely fixed and fixed are not counted as open faults',()=>{assert.ok(I.isActive(x()));assert.ok(!I.isActive(x({state:'likely_fixed'})));assert.ok(!I.isActive(x({state:'fixed'})))});
test('a cable takes its most serious state and sorts by it',()=>{
 const r=I.byCable([x(),x({state:'damaged'}),x({cables:['c2'],state:'repairing'})]);assert.deepEqual(r.map(a=>[a.cable,a.state,a.list.length]),[['c1','damaged',2],['c2','repairing',1]]);
});
test('close markers share a badge',()=>assert.deepEqual(I.cluster([{x:0,y:0,item:1},{x:10,y:0,item:2},{x:100,y:0,item:3}]).map(g=>g.items),[[1,2],[3]]));
test('bounds take the short way over the date line',()=>{const b=I.bounds([[170,0],[-170,10]]);assert.equal(b[1][0]-b[0][0],20)});
test('an unpublished position is said to be so',()=>{
 assert.match(I.where(x({located:false,near:'Madang, Papua New Guinea'})),/not published.*Madang landing station/);assert.match(I.where(x({place:'65 km out',radius_m:20000})),/^65 km out\. The marker is approximate \(within about 20 km\)\.$/);
});
