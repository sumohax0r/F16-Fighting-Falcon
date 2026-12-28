// Build a self-contained, offline menu from the same release notes as GitHub.
// Only headings, lists and paragraphs generate tags. All input is text.
function text(source){
  return source.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replaceAll('**','')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}

function body(notes){
  let html='',list=false;
  for(const row of notes.trim().split(/\r?\n/)){
    const line=row.trim(),bullet=line.startsWith('- ');
    if(list!==bullet)html+=bullet?'<ul>':'</ul>';
    list=bullet;
    if(bullet)html+='<li>'+text(line.slice(2))+'</li>';
    else if(line.startsWith('### '))html+='<h3>'+text(line.slice(4))+'</h3>';
    else if(line)html+='<p>'+text(line)+'</p>';
  }
  return html+(list?'</ul>':'');
}

export function historyMarkup(log){
  const entries=[...log.matchAll(/^## (\d+\.\d+\.\d+) · Alpha\r?$/gm)];
  if(!entries.length||new Set(entries.map(e=>e[1])).size!==entries.length)
    throw Error('Missing or duplicate Alpha version in CHANGELOG.md.');
  const tabs=[],panels=[];
  for(const [i,match] of entries.entries()){
    const version=match[1],id=version.replaceAll('.','-');
    const content=body(log.slice(match.index+match[0].length,entries[i+1]?.index));
    if(!content)throw Error('Missing notes for '+version);
    tabs.push('<button type="button" role="tab" id="release-'+id+'" aria-controls="notes-'+id+
      '" aria-selected="'+(i===0)+'" tabindex="'+(i?-1:0)+'">'+version+'</button>');
    panels.push('<div role="tabpanel" id="notes-'+id+'" aria-labelledby="release-'+id+
      '" tabindex="0"'+(i?' hidden':'')+'>'+content+'</div>');
  }
  return ['<div role="tablist" aria-label="Alpha versions">'+tabs.join('')+'</div>',...panels].join('\n');
}

export function embedHistory(html,log){
  const block=/<!-- release-history -->[\s\S]*?<!-- end-release-history -->/g;
  if([...html.matchAll(block)].length!==1)throw Error('Expected one release history in the menu.');
  const eol=html.includes('\r\n')?'\r\n':'\n';
  return html.replace(block,()=>['<!-- release-history -->',historyMarkup(log),'<!-- end-release-history -->'].join('\n').replaceAll('\n',eol));
}
