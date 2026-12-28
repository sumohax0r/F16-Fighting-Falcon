import {readFileSync,writeFileSync} from 'node:fs';
import {storyFrame} from '../dist/story-art.js';
import {dialogue} from '../dist/dialogue.js';
import {storyScript,evidenceLine} from '../dist/story-script.js';
import {missions} from '../dist/missions.js';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// The standalone brief carries the same WebPs and radio cues as the game.
if(!process.argv[2]?.endsWith('.html'))throw Error('Choose an output file ending in .html');
const target=resolve(process.argv[2]);
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
function storyArt(n,closing=false){
 const path=n==='cover'?'./story-frames/cover.webp':storyFrame(n,closing);
 const label=n==='cover'?'The Ninth Channel':n==='inquiry'?'Public inquiry at North Coast':
   storyScript[n-1].title+(closing?' · After the flight':' · Briefing');
 const data=readFileSync('dist/'+path).toString('base64');
 return '<img decoding="async" '+(n==='cover'?'fetchpriority="high"':'loading="lazy"')+
  ' src="data:image/webp;base64,'+data+'" alt="" width="2560" height="1440">'+
  '<button class="expand" aria-label="Enlarge '+txt(label).replaceAll('"','&quot;')+'">⛶</button>';
}
const read=f=>readFileSync(f,'utf8'), txt=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const source=read('docs/THE-NINTH-CHANNEL.md'),sorties=read('docs/SORTIES.md').split(/^## /m).slice(1);
const docs=source.split(/^### \d\d · /m);
const intro=docs.shift(),timing=intro.split('### Flight record and consequences')[1].split('### How to read')[0];
const marks=read('dist/mark.svg');
const stocks=dialogue.filter(x=>x.file!=='sorties');
const spoken=Object.fromEntries(stocks.flatMap(({file,cues})=>Object.entries(cues).map(([k,[o,t]])=>[k,[file,o,t]])));
const sound=Object.fromEntries(stocks.map(({file})=>[file,readFileSync('dist/radio/'+file+'.mp3').toString('base64')]));
const fonts=['barlow-condensed-latin-700-normal','barlow-latin-400-normal','ibm-plex-mono-latin-500-normal'];
let css=fonts.map((f,i)=>'@font-face{font-family:'+['Cond','Bar','Mono'][i]+';src:url(data:font/woff2;base64,'+readFileSync('dist/fonts/'+f+'.woff2').toString('base64')+')}').join('\n');
const pad=i=>String(i).padStart(2,'0'),acts=['The wrong frequency','The missing minute','An open record'];
const copy=md=>md.trim().split(/\n\n+/).map(p=>{
 if(p.startsWith('### '))return '<h3>'+txt(p.slice(4))+'</h3>';
 if(p.startsWith('|'))return '<table>'+p.split('\n').filter(x=>!x.includes('---')).map(r=>'<tr>'+r.split('|').filter(x=>x).map(c=>'<td>'+txt(c)+'</td>').join('')+'</tr>').join('')+'</table>';
 return p.split('\n').map(line=>'<p>'+txt(line.replace(/^- /,'')).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')+'</p>').join('');
}).join('');
const cues=[];
function call([speaker,s]){
 const key=speaker+' · '+s,k=cues.push(spoken[key])-1;
 if(!cues[k])throw Error(key);
 return '<button data-cue="'+k+'"><i>▶</i><b>'+speaker+'</b><span>'+txt(s)+'</span></button>';
}
let nav='<a href="#opening">Overview</a><a href="#cast">The people &amp; the stakes</a><a href="#route">Campaign outcomes</a>';
const pages=docs.map((d,i)=>{
 const c=storyScript[i],n=i+1,a=Math.floor(i/5),act='Act '+['I','II','III'][a]+' &nbsp; / &nbsp; '+acts[a];
 if(i%5===0)nav+='<small>'+act+'</small>';
 nav+='<a href="#ch'+n+'"><em>'+pad(n)+'</em>'+c.title+'</a>';
 const [name,stamp,...paras]=d.split('**In flight**')[0].trim().split(/\n\n+/);
 const flight=missions[i+26],stampText=stamp.replaceAll('*','');
 const calls=[c.order,...c.calls].map(call).join('');
 const scene=c.scene.map((line,k)=>(n===15&&k===2?
  '<div class="epilogue">'+storyArt('inquiry')+'</div><h3>Public inquiry</h3>':'')+call(line)).join('');
 return '<section id="ch'+n+'"><figure>'+storyArt(n)+'<figcaption>'+act+'</figcaption></figure>'+
 '<div class="headline"><em>'+pad(n)+'</em><h2>'+txt(c.title)+'</h2></div><small>'+txt(stampText)+'</small>'+
 '<div class="lead">'+txt(c.intro)+'</div><div class="objective">'+flight.steps.map((t,k)=>'<div><small>'+['Start','Objective','Finish'][k]+'</small>'+txt(t)+'</div>').join('')+'</div>'+
 '<div class="narrative">'+copy(paras.join('\n\n'))+'</div>'+
 '<div class="radio"><h3>In flight</h3>'+calls+'<div class="epilogue">'+storyArt(n,true)+'</div>'+
 '<h3>After the flight</h3>'+scene+(n===10?'<h3>If you saved the charts first</h3>'+call(evidenceLine):'')+'</div>'+
 '<div class="next"><a href="#opening">↑ Overview</a><a href="'+(n<15?'#ch'+(n+1):'#missions')+'">'+(n<15?storyScript[n].title:'Standalone missions')+' &nbsp; →</a></div></section>';
}).join('');
nav+='<small>Outside the campaign</small><a href="#missions">Seven single sorties</a>';
const first=intro.split('### The question')[1].split('### Who owns')[0].trim();
const nations=intro.split('### Who owns the sky')[1].split('### Act I')[0].trim();
const history='### What happened seven years ago'+intro.split('### What happened seven years ago')[1].split('### Flight record')[0];
const roles=sorties.map((md,i)=>{const [h,...lines]=md.split('\n');const spec=missions[[20,21,22,23,24,18,25][i]];return '<article><small>'+spec.duration+' &nbsp; / &nbsp; '+spec.mode+'</small><h3>'+h.split(' · ')[0]+'</h3>'+copy(lines.join('\n'))+'</article>'}).join('');
const licenses=['barlow-condensed','barlow','ibm-plex-mono'].map(x=>txt(read('dist/fonts/'+x+'-LICENSE.txt'))).join('\n');
const tpl=read('tools/story-reader.html');
const all={css,marks,nav,first:copy(first),nations:copy(nations),history:copy(history),timing:copy(timing),cover:storyArt('cover'),pages,roles,licenses,cues:JSON.stringify(cues),sound:JSON.stringify(sound)};
const html=tpl.replace(/\{\{(\w+)\}\}/g,(_,k)=>all[k]);
writeFileSync(target,html);
console.log('Chapter count',docs.length,'Sorties',sorties.length,'Recorded lines',cues.length,'Reader bytes',Buffer.byteLength(html));
