const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const runtime=require('../js/runtime-policy.js'),markers=require('../js/markers.js');
const css=fs.readFileSync(path.join(__dirname,'..','css','style.css'),'utf8');
const root=css.slice(css.indexOf(':root {'),css.indexOf('}',css.indexOf(':root {')));
test('JS fallback palette matches the CSS colour tokens',()=>{
 for(const [name,value] of Object.entries(runtime.PALETTE)){
  const m=new RegExp('--'+name+':\\s*(#[0-9a-fA-F]{6})').exec(root);
  assert.ok(m,'--'+name+' is missing from :root in css/style.css');
  assert.equal(m[1].toLowerCase(),value.toLowerCase(),'--'+name+' differs between CSS and runtime-policy.js');
 }
});
test('markers draw with the palette colours',()=>{
 assert.equal(markers.colorOf('facility'),runtime.PALETTE.fac);
 assert.equal(markers.colorOf('exchange'),runtime.PALETTE.ix);
 assert.equal(markers.colorOf('earthquake'),runtime.PALETTE.quake);
});
