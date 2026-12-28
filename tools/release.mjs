// Prepare the next patch in the source checkout. Deployment and rollback
// only switch staged releases, so a retry cannot spend another patch number.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {embedHistory} from './release-history.mjs';
import {validBuildId} from '../server/updates.mjs';

const source=fileURLToPath(new URL('../',import.meta.url));
const badge=/<span class="version">([\d.]+)\s+<b>Alpha<\/b><\/span>/g;
const stamp=/<meta name="falcon-build" content="([^"]+)">/g;
const heading=/^## ([\d.]+) · Alpha\r?$/gm;

function single(text,pattern,label){
  const matches=[...text.matchAll(pattern)];
  if(matches.length!==1)throw Error('Expected one '+label+'.');
  return matches[0][1];
}

function nextPatch(version){
  if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw Error('Invalid live patch version.');
  const [major,minor,patch]=version.split('.');
  return [major,minor,BigInt(patch)+1n].join('.');
}

async function liveVersion(homepage,request){
  const site=new URL(homepage);
  if(site.protocol!=='https:'||site.username||site.password)throw Error('Set a public HTTPS homepage in package.json.');
  async function get(path){
    const response=await request(new URL(path,site),{
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
    });
    if(!response.ok)throw Error('Unable to check '+path+' (HTTP '+response.status+').');
    return response;
  }
  const {current,phase,next}=await (await get('/multiplayer/update')).json();
  if(phase!=='ready'||next!==''||!validBuildId(current)||current==='dev')
    throw Error('A ready, stamped live release is required.');
  const page=await (await get('/')).text();
  if(single(page,stamp,'live build stamp')!==current)
    throw Error('The live homepage and multiplayer build IDs differ.');
  return {build:current,version:single(page,badge,'visible Alpha version')};
}

function withNotes(text,version,target,notes){
  const sections=[...text.matchAll(heading)];
  if(sections[0]?.[1]!==version||sections.filter(m=>m[1]===target).length!==Number(version===target))
    throw Error('Check the release headings in CHANGELOG.md.');
  const eol=text.includes('\r\n')?'\r\n':'\n';
  const start=sections[0].index;
  if(version!==target){
    const block=['## '+target+' · Alpha','',...notes,'',''].join(eol);
    return text.slice(0,start)+block+text.slice(start);
  }
  const end=sections[1]?.index??text.length;
  const existing=text.slice(start,end).split(/\r?\n/);
  const additions=notes.filter(note=>!existing.includes(note));
  if(!additions.length)return text;
  return text.slice(0,end).trimEnd()+eol+additions.join(eol)+eol+eol+text.slice(end);
}

export async function prepareRelease(args,{root=source,request=fetch}={}){
  const dryRun=args.includes('--dry-run');
  const targets=args.filter(arg=>arg.startsWith('--target='));
  if(targets.length>1)throw Error('Specify only one target version.');
  const requested=targets[0]?.slice('--target='.length);
  const items=args.filter(arg=>arg!=='--dry-run'&&!arg.startsWith('--target=')).map(arg=>arg.trim());
  if(!items.length||items.some(s=>!s||s.startsWith('--')||s.length>200||/[\p{Cc}\p{Zl}\p{Zp}]/u.test(s)))
    throw Error('Provide a brief changelog. Use one quoted line per change, up to 200 characters each.');
  const notes=[...new Set(items.map(s=>'- '+s))];
  const read=file=>readFileSync(join(root,file),'utf8');
  const manifest=read('package.json'),pkg=JSON.parse(manifest);
  const {build,version:live}=await liveVersion(pkg.homepage,request);
  const next=nextPatch(live),local=pkg.version;
  // An explicitly numbered Alpha may skip an unpublished patch. Keep
  // automatic increments and the same live-build/retry guards otherwise.
  const target=requested??next;
  const series=live.slice(0,live.lastIndexOf('.')+1);
  if(!target.startsWith(series)||!/^(0|[1-9]\d*)$/.test(target.slice(series.length))||
      BigInt(target.slice(series.length))<BigInt(next.slice(series.length)))
    throw Error('The target must be a higher patch in the live release series.');
  if(local!==live&&local!==target)throw Error('Checkout version must match '+live+' or its pending patch '+target+'.');
  const html=read('dist/index.html'),readme=read('README.md'),log=read('CHANGELOG.md');
  const label=/\[Alpha ([\d.]+)\]\(CHANGELOG\.md\)/g;
  const field=/"version"\s*:\s*"([\d.]+)"/g;
  if(single(html,stamp,'local build stamp')!=='dev'||single(html,badge,'homepage badge')!==local||
     single(readme,label,'README version')!==local||single(manifest,field,'package version')!==local)
    throw Error('Expected a dev checkout with matching package, homepage and README versions.');

  const change=part=>part.replace(local,target);
  const updatedLog=withNotes(log,local,target,notes);
  const edits=[
    ['package.json',manifest,manifest.replace(field,change)],
    ['dist/index.html',html,embedHistory(html.replace(badge,change),updatedLog)],
    ['README.md',readme,readme.replace(label,change)],
    ['CHANGELOG.md',log,updatedLog]
  ].filter(([,before,after])=>before!==after);
  if(!dryRun){
    const written=[];
    try{
      for(const edit of edits){
        const [file,before,after]=edit;
        if(read(file)!==before)throw Error('File changed while preparing release: '+file);
        writeFileSync(join(root,file),after);
        written.push(edit);
      }
    }catch(error){
      for(const [file,before,after] of written.reverse())
        if(read(file)===after)writeFileSync(join(root,file),before);
      throw error;
    }
  }
  return {build,live,target,notes,dryRun,changes:edits.map(([file])=>file)};
}

if(import.meta.main){
  try{
    const {build,live,target,notes,dryRun,changes}=await prepareRelease(process.argv.slice(2));
    console.log('Live '+build+' · Alpha '+live);
    console.log((dryRun?'Preview':changes.length?'Prepared':'Already prepared')+' · Alpha '+target);
    console.log(notes.join('\n'));
  }catch(error){
    console.error(error.message);
    process.exitCode=1;
  }
}
