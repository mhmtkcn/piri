const test=require('node:test'),assert=require('node:assert/strict'),s=require('../js/satellite-filters.js');
test('filters hardware and operator without guessing',()=>{const fs=s.enrich([{properties:{event_id:'1',name:'STARLINK-1',altitude_km:500}},{properties:{event_id:'2',name:'ONEWEB-2',altitude_km:1200}}],{'1':{operator:'SpaceX',model:'V2 Mini',catalog_name:'Starlink 1'}});assert.equal(fs[1].properties.model,'Unknown');assert.equal(s.match(fs[0].properties,{category:'starlink',operator:'SpaceX',model:'V2 Mini',altitude:'low'}),true);assert.equal(s.match(fs[1].properties,{category:'all',model:'V2 Mini'}),false);assert.equal(s.match(fs[0].properties,{category:'all',search:'1'}),true)});
test('classifies known names and leaves unknowns',()=>{assert.equal(s.constellation({name:'O3B FM1'}),'ses');assert.equal(s.constellation({name:'UNKNOWN'}),'other')});

test('navigation constellations are independently filterable',()=>{for(const [name,key] of [['GPS BIIR-2','gps'],['GALILEO 5','galileo'],['BEIDOU 3','beidou'],['GLONASS 1','glonass'],['INMARSAT 4-F1','inmarsat']])assert.equal(s.constellation({name}),key)});

test('retains newer and broader satellite snapshots during failed refresh',()=>{const snap=(t,g)=>({generated_at:t,catalog_group:g,data:{features:[]}});const a=snap('2026-12-13T10:00:00Z','active');assert.equal(s.acceptsSnapshot(a,null,true),false);assert.equal(s.acceptsSnapshot(a,snap('2026-12-13T11:00:00Z','starlink'),true),false);assert.equal(s.acceptsSnapshot(a,snap('2026-12-13T09:00:00Z','active'),true),false);assert.equal(s.acceptsSnapshot(a,snap('2026-12-13T11:00:00Z','active'),true),true);assert.equal(s.acceptsSnapshot(null,snap('2026-12-13T11:00:00Z','legacy'),true),true)});

test('constellations are found whatever form the catalogue name takes',()=>{for(const [name,key] of [['GSAT0101 (GALILEO-PFM)','galileo'],['COSMOS 2433 [GLONASS-M]','glonass'],['NVS-01 (IRNSS-1J)','navic'],['PELICAN-1','planet'],['ROBUSTA-3A (MEDITERRANEE)','other']])assert.equal(s.constellation({name}),key,name)});

test('positions at viewing time agree with SGP4',()=>{
 // Real records: the positions were computed with SGP4 by the collector at "at".
 const {at,records}=require('./fixtures/satellite-elements.json'),R=Math.PI/180;
 assert.ok(records.length>=6);
 for(const {geometry:{coordinates:[lon,lat]},properties:p} of records){
  const x=s.subpoint(p,Date.parse(at)),c=Math.sin(x.lat*R)*Math.sin(lat*R)+Math.cos(x.lat*R)*Math.cos(lat*R)*Math.cos((x.lon-lon)*R);
  assert.ok(Math.acos(Math.min(1,c))/R<1,p.name+' is off by a degree or more');
  assert.ok(Math.abs(x.altitude-p.altitude_km)<40,p.name+' altitude');
 }
});

test('satellites move, and records without usable elements are left out',()=>{
 const {at,records}=require('./fixtures/satellite-elements.json'),t=Date.parse(at),leo=records.find(f=>f.properties.altitude_km<1000);
 const [a]=s.locate([leo],t),[b]=s.locate([leo],t+10*60000);
 assert.notDeepEqual(a.geometry.coordinates,b.geometry.coordinates);
 assert.equal(b.properties.observed_at,new Date(t+600000).toISOString());
 assert.deepEqual(s.locate([{properties:{name:'old format',epoch:'2026-12-16T00:00:00'}},{properties:{epoch:'bad',gp:leo.properties.gp}}],t),[]);
});
