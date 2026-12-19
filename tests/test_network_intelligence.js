const test=require('node:test'),assert=require('node:assert/strict'),{model,countrySummary}=require('../js/network-intelligence.js');
const d=model({schema:1,networks:[[7195,'Example',9,'Alias','NSP',[10,10],[20]],[42,'Other',8,'','',[10],[20]]],organizations:{9:{name:'Example Corp'},8:{name:'Other Org'}},facilities:{10:['Facility',9,'SP','BR']},exchanges:{20:['IX',8,'SP','BR']}});
test('exact ASN, member deduplication and country joins',()=>{assert.equal(d.search('AS7195')[0].key,'7195');assert.equal(d.byIx.get('20').length,2);assert.equal(d.byCountry.get('BR').length,2);assert.deepEqual(d.footprint('asn','7195').fac,['10']);assert.equal(d.footprint('asn','7195').ownedFac.length,0);assert.deepEqual(d.footprint('org','9').ownedFac,['10']);assert.equal(d.search('Example Corp')[0].kind,'org')});
test('country cable matches are explicit, never inferred',()=>{const fc=features=>({features:features.map(properties=>({properties}))});const p=countrySummary({facilities:fc([{country:'BR'},{country:'US'}]),ixps:fc([]),cables:fc([{countries:['Brazil']},{name:'Brazil cable without evidence'}]),fibre:fc([])},'BR','Brazil');assert.equal(p.fac.length,1);assert.equal(p.cable.length,1)});
test('cables match a country through their landing stations',()=>{const fc=features=>({features:features.map(properties=>({properties}))});const p=countrySummary({facilities:fc([]),ixps:fc([]),landing:fc([{id:'mombasa-kenya',name:'Mombasa, Kenya'},{id:'muscat-oman',name:'Muscat, Oman'}]),cables:fc([{name:'A',landing_ids:'muscat-oman,mombasa-kenya'},{name:'B',landing_ids:'muscat-oman'}]),fibre:fc([])},'KE','Kenya');assert.deepEqual(p.cable.map(f=>f.properties.name),['A'])});

const {focusFeatures,footprintBounds,dimOpacity}=require('../js/network-intelligence.js');
test('focus includes all mapped IDs once and prioritizes organization-listed role',()=>{const find=(kind,key)=>key==='missing'?null:{geometry:{type:'Point',coordinates:key==='10'?[170,10]:[-170,20]},properties:{name:kind+' '+key}};const f=focusFeatures(find,['10','10','missing'],['20'],['10']);assert.equal(f.features.length,2);assert.equal(f.features[0].properties.role,'owned');assert.deepEqual(footprintBounds(f.features),[[170,10],[190,20]]);assert.equal(footprintBounds([]),null)});
test('dimming preserves expression and numeric paint bases',()=>{assert.equal(dimOpacity(.8,.25),.2);assert.deepEqual(dimOpacity(['get','opacity'],.2),['*',['get','opacity'],.2]);assert.equal(dimOpacity(undefined,.2),.2)});

test('normalized country fields handle compound source labels and exact linked landing evidence',()=>{const fc=features=>({features:features.map(properties=>({properties}))});const p=countrySummary({facilities:fc([]),ixps:fc([]),landing:fc([{id:'a',name:'Muanda, Congo, Dem. Rep.',country_code:'CD'}]),cables:fc([{name:'A',landing_country_codes:['CD'],landing_ids:'a'},{name:'B',landing_country_codes:[]}]),fibre:fc([{country:'DRC',country_code:'CD'}])},'CD','Congo - Kinshasa');assert.deepEqual(p.cable.map(f=>f.properties.name),['A']);assert.equal(p.fibre.length,1)});

test('dimming keeps zoom expressions top-level',()=>{
  assert.deepEqual(dimOpacity(['interpolate',['linear'],['zoom'],1.5,.1,3.6,.9],.5),['interpolate',['linear'],['zoom'],1.5,.05,3.6,.45]);
  assert.deepEqual(dimOpacity(['step',['zoom'],.2,4,.8],.5),['step',['zoom'],.1,4,.4]);
  assert.deepEqual(dimOpacity(['interpolate',['linear'],['get','n'],0,.2,9,1],.5),['*',['interpolate',['linear'],['get','n'],0,.2,9,1],.5]);
});

test('network lookup agrees before and after loading the full catalog',()=>{
 const search=require('../js/search-engine.js');
 const index=search.expand({asn:[[7195,'Køge Networks','']],org:[[9,'Iğdır']]});
 const full=model({schema:1,networks:[[7195,'Køge Networks',9,'','',[],[]]],organizations:{9:{name:'Iğdır'}},facilities:{},exchanges:{}});
 for(const term of ['koge','igdir','AS007195']){
  assert.equal(search.network(index,term).length,1);
  assert.deepEqual(full.search(term),search.network(index,term));
 }
});
