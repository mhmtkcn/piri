/* 3D city context, using existing OpenFreeMap vector tiles; no additional data feed. */
(() => {
'use strict';
const ID='piri-city-buildings', MIN_ZOOM=15;
const metros=[
 ['Amsterdam',4.9041,52.3676],['Bogotá',-74.0721,4.711],['Buenos Aires',-58.3816,-34.6037],['Chicago',-87.6298,41.8781],['Dubai',55.2708,25.2048],['Frankfurt',8.6821,50.1109],['Hong Kong',114.1694,22.3193],['Istanbul',28.9784,41.0082],['Johannesburg',28.0473,-26.2041],['London',-0.1276,51.5072],['Los Angeles',-118.2437,34.0522],['Madrid',-3.7038,40.4168],['Mexico City',-99.1332,19.4326],['Miami',-80.1918,25.7617],['New York',-74.006,40.7128],['Paris',2.3522,48.8566],['São Paulo',-46.6333,-23.5505],['Santiago',-70.6693,-33.4489],['Singapore',103.8519,1.2903],['Sydney',151.2093,-33.8688],['Tokyo',139.7671,35.6812],['Toronto',-79.3832,43.6532],['Washington, DC',-77.0369,38.9072]
];
let popup=null;
function source(style){
 const vector=id=>style.sources?.[id]?.type==='vector';
 const existing=style.layers?.find(l=>l['source-layer']==='building'&&vector(l.source));
 if(existing)return existing.source;
 if(vector('openmaptiles'))return 'openmaptiles';
 if(vector('openfreemap'))return 'openfreemap';
 return null;
}
function layer(sourceId,theme){
 const color=theme==='day'?['interpolate',['linear'],['number',['get','render_height'],0],0,'#aab8c4',100,'#7896ae',250,'#426983']:['interpolate',['linear'],['number',['get','render_height'],0],0,'#44586c',100,'#637f99',250,'#9fb7cc'];
 return {id:ID,type:'fill-extrusion',source:sourceId,'source-layer':'building',minzoom:MIN_ZOOM,
 filter:['all',['has','render_height'],['>', ['number',['get','render_height'],0],0],['!=',['get','hide_3d'],true]],
 paint:{'fill-extrusion-color':color,'fill-extrusion-height':['interpolate',['linear'],['zoom'],15,0,16,['number',['get','render_height'],0]],'fill-extrusion-base':['interpolate',['linear'],['zoom'],15,0,16,['max',0,['min',['number',['get','render_min_height'],0],['number',['get','render_height'],0]]]],'fill-extrusion-opacity':0.86}};
}
function apply(map,active,theme){
 if(!active){if(map.getLayer(ID))map.setLayoutProperty(ID,'visibility','none');popup?.remove();return true;}
 const style=map.getStyle(), id=source(style);
 if(!id)return false;
 if(map.getLayer(ID)){if(map.getLayoutProperty(ID,'visibility')==='none')map.setLayoutProperty(ID,'visibility','visible');return true;}
 // Do not duplicate a basemap's already-visible 3D building geometry.
 if(style.layers.some(l=>l.type==='fill-extrusion'&&l['source-layer']==='building'&&l.source===id&&l.layout?.visibility!=='none'))return true;
 const before=style.layers.find(l=>l.type==='symbol'&&l.layout?.['text-field'])?.id;
 map.addLayer(layer(id,theme),before);
 return true;
}
function inspect(map,e){
 if(map.getZoom()<MIN_ZOOM)return false;
 const ids=map.getStyle().layers.filter(l=>l.type==='fill-extrusion'&&l['source-layer']==='building'&&l.layout?.visibility!=='none').map(l=>l.id);
 if(!ids.length)return false;
 const feature=map.queryRenderedFeatures(e.point,{layers:ids})[0];
 if(!feature)return false;
 const p=feature.properties||{},height=Number(p.render_height);
 const el=document.createElement('div');el.className='world-popup';
 const title=document.createElement('strong');title.textContent='Mapped building';el.append(title);
 const note=document.createElement('small');note.textContent=Number.isFinite(height)&&height>0?'Rendered height: approximately '+Math.round(height)+' m':'Height not available';el.append(note);
 const caution=document.createElement('small');caution.textContent='Height comes from the base map and may be estimated. It does not identify the building or what it is used for.';el.append(caution);
 popup?.remove();popup=new maplibregl.Popup().setLngLat(e.lngLat).setDOMContent(el).addTo(map);return true;
}
const api={source,layer,apply,inspect,metros,MIN_ZOOM};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.PiriCity=api;
})();
