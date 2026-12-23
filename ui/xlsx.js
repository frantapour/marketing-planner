// Reads an .xlsx in the browser, no libraries: { names, rows(name) }. Dates come back as Excel day numbers.
// The server puts this into each page that has the XLSX_READ marker.
async function xlsxRead(file){const buf=new Uint8Array(await file.arrayBuffer()),dv=new DataView(buf.buffer);let e=-1;for(let i=buf.length-22;i>=Math.max(0,buf.length-70000);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
 if(e<0)throw new Error('This is not an Excel (.xlsx) file.');const cnt=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const ents={},td=new TextDecoder();
 for(let i=0;i<cnt;i++){const meth=dv.getUint16(p+10,true),cs=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);ents[td.decode(buf.subarray(p+46,p+46+nl))]={meth,cs,lo};p+=46+nl+xl+cl}
 const get=async n=>{const z=ents[n];if(!z)return null;const s=z.lo+30+dv.getUint16(z.lo+26,true)+dv.getUint16(z.lo+28,true),raw=buf.subarray(s,s+z.cs);if(z.meth===0)return td.decode(raw);
  const ds=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));return await new Response(ds).text()};
 const ent=s=>s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi,(m,c)=>c==='lt'?'<':c==='gt'?'>':c==='amp'?'&':c==='quot'?'"':c==='apos'?"'":String.fromCodePoint(c[1]==='x'||c[1]==='X'?parseInt(c.slice(2),16):+c.slice(1)));
 const ss=[],sx=await get('xl/sharedStrings.xml');if(sx)for(const m of sx.matchAll(/<si>([\s\S]*?)<\/si>/g))ss.push(ent([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t=>t[1]).join('')));
 const wb=await get('xl/workbook.xml')||'',rels=await get('xl/_rels/workbook.xml.rels')||'',rid={};for(const m of rels.matchAll(/<Relationship\b[^>]*>/g)){const id=/Id="([^"]+)"/.exec(m[0])?.[1],t=/Target="([^"]+)"/.exec(m[0])?.[1];if(id&&t)rid[id]=t.replace(/^\/?xl\//,'').replace(/^\//,'')}
 const sheets=[...wb.matchAll(/<sheet\b[^>]*>/g)].map(m=>({name:ent(/name="([^"]*)"/.exec(m[0])?.[1]||''),path:'xl/'+(rid[/r:id="([^"]+)"/.exec(m[0])?.[1]]||'')}));
 const col=s=>{let n=0;for(const ch of s)n=n*26+ch.charCodeAt(0)-64;return n-1};
 return{names:sheets.map(s=>s.name),async rows(name){const sh=sheets.find(s=>s.name===name);if(!sh)return[];const x=await get(sh.path);if(!x)return[];const out=[];
  for(const r of x.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){const row=[];for(const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){const a=c[1],ref=/r="([A-Z]+)\d+"/.exec(a)?.[1],t=/t="([^"]+)"/.exec(a)?.[1],inner=c[2]||'';if(!ref)continue;
   let v=/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];if(t==='s')v=ss[+v];else if(t==='inlineStr')v=ent([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(z=>z[1]).join(''));else if(t==='str'||t==='e')v=v!=null?ent(v):'';else if(t==='b')v=v==='1';else if(v!=null)v=+v;row[col(ref)]=v}out.push(row)}return out}}}
