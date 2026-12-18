const {test}=require('node:test'),assert=require('node:assert/strict');
const s=require('../js/search-engine.js'),r=require('../js/runtime-policy.js');
const rows=[{kind:'fac',id:1,name:'Equinix',hay:'equinix miami',weight:10},{kind:'fac',id:2,name:'Miami Equinix',hay:'miami equinix',weight:100},{kind:'cable',id:'x',name:'Equinix Cable',hay:'equinix cable',weight:0}];
test('ranking and visibility',()=>{
 assert.deepEqual(s.rank(rows,'equinix').map(x=>x.r.id),[1,'x',2]);
 assert.deepEqual(s.rank(rows,'miami equinix',null,[2]).map(x=>x.r.id),[2]);
 assert.equal(s.rank(rows,'equinix',[],[]).length,0);
});
test('network name and ASN search',()=>{
 const n=[['asn','7195','AS7195 · EdgeUno','edgeuno','edgeuno'],['org','1','EdgeUno · Organization','edgeuno','edgeuno']];
 assert.equal(s.network(n,'AS7195')[0].key,'7195');assert.equal(s.network(n,'AS0007195')[0].key,'7195');assert.equal(s.network(n,'edgeuno')[0].kind,'org');
});
test('compact network index expands to search rows',()=>{
 const n=s.expand({asn:[[3,'Massachusetts Institute of Technology','MIT'],[7195,'EdgeUno']],org:[['1','EdgeUno']]});
 assert.deepEqual(n[0],['asn','3','AS3 · Massachusetts Institute of Technology','massachusetts institute of technology mit','massachusetts institute of technology']);
 assert.equal(s.network(n,'mit')[0].key,'3');assert.equal(s.network(n,'edgeuno')[0].kind,'org');assert.equal(s.network(n,'AS7195')[0].key,'7195');
});
test('mobile cache and pixel ratio',()=>{
 assert.equal(r.policy({mobile:true,ratio:3}).pixelRatio,1.5);assert.equal(r.policy({mobile:true}).detailCache,8);
 assert.equal(r.policy({ratio:3}).pixelRatio,2);assert.equal(r.policy({reduced:true}).fadeDuration,0);
});
test('viewport handles wrapped longitude',()=>{
 const b={getWest:()=>170,getEast:()=>190,getSouth:()=>-10,getNorth:()=>10};
 assert.equal(r.contains(b,[-175,0]),true);assert.equal(r.contains(b,[0,0]),false);assert.equal(r.contains(b,[175,20]),false);
});

test('route bounds preserve dateline crossings and full-world coverage',()=>{
 assert.deepEqual(r.routeBounds({type:'MultiLineString',coordinates:[[[170,10],[180,12]],[[-180,12],[-165,14]]]}),[[170,10],[195,14]]);
 assert.deepEqual(r.routeBounds({type:'LineString',coordinates:[[-180,0],[-90,0],[0,0],[90,0],[180,0]]}),[[-180,0],[180,0]]);
 assert.deepEqual(r.routeBounds({type:'LineString',coordinates:[[170,0],[-170,0]]}),[[170,0],[190,0]]);
});
test('provider count fields reject strings, nonfinite values and negatives',()=>{
 for(const v of ['<img src=x>',null,undefined,NaN,Infinity,-1,{},true])assert.equal(r.count(v),null);
 assert.equal(r.count(0),0);assert.equal(r.count(42),42);
});
test('accents do not matter in infrastructure search',()=>{
 const rows=[['Equinix Düsseldorf',1],['DE-CIX Dusseldorf',2],['Køge, Denmark',3],['Iğdır',4]].map(([name,id])=>({kind:'landing',id,name,hay:s.norm(name),weight:0}));
 for(const q of ['dusseldorf','Düsseldorf'])assert.deepEqual(s.rank(rows,q).map(x=>x.r.id),[1,2],q);
 assert.deepEqual(s.rank(rows,'koge').map(x=>x.r.id),[3]);assert.deepEqual(s.rank(rows,'igdir').map(x=>x.r.id),[4]);
});
