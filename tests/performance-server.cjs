const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'..'),requests=[];
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.geojson':'application/geo+json','.pmtiles':'application/octet-stream','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname,rel=pathname==='/'?'index.html':pathname.slice(1);
 const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 const size=fs.statSync(file).size,headers={'Content-Type':types[path.extname(file)]||'application/octet-stream','Accept-Ranges':'bytes'};
 requests.push({pathname,range:req.headers.range||''});
 const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
 if(match){const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),size-1):size-1;
  if(start>=size||end<start){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  res.writeHead(206,{...headers,'Content-Range':'bytes '+start+'-'+end+'/'+size,'Content-Length':end-start+1});
  return fs.createReadStream(file,{start,end}).pipe(res)
 }
 const immutable=/^\/data\/tiled\/[a-f0-9]{20}\//.test(pathname)||/\?v=/.test(req.url);
 const cache=immutable?'public, max-age=31536000, immutable':'no-cache';
 if(size>1024&&/\bgzip\b/.test(req.headers['accept-encoding']||'')&&!pathname.endsWith('.pmtiles')){
  const packed=zlib.gzipSync(fs.readFileSync(file));res.writeHead(200,{...headers,'Cache-Control':cache,'Vary':'Accept-Encoding','Content-Encoding':'gzip','Content-Length':packed.length});return res.end(packed);
 }
 res.writeHead(200,{...headers,'Cache-Control':cache,'Content-Length':size});fs.createReadStream(file).pipe(res);
});

module.exports={server,requests};
