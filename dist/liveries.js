// Cosmetic preference only. Keep it out of weapon presets and network loadouts.
export const liveries=[
  {id:'stock',name:'Gunship',colors:['#8894a0','#bac4ce','#555f68']},
  {id:'glacier',name:'Glacier',colors:['#f6fbff','#88bad8','#34465f']},
  {id:'ember',name:'Ember',colors:['#242833','#ff510a','#ffca48']},
  {id:'tiger',name:'Sand Tiger',colors:['#f2cb8c','#bc7540','#46332b']},
  {id:'tide',name:'Riptide',colors:['#193363','#167dc4','#79f4eb']},
  {id:'comet',name:'Comet',colors:['#fff9ed','#ed2337','#182851']}
];
const key='f16-livery-v1';
export let livery=liveries[0];
try{const id=localStorage.getItem(key);livery=liveries.find(p=>p.id===id)??livery}catch{}

export function selectLivery(id){
  const next=liveries.find(p=>p.id===id);
  if(!next||next===livery)return false;
  livery=next;
  try{localStorage.setItem(key,id)}catch{}
  return true;
}

export function mountLiveries(controls,refresh){
  const picker=document.createElement('div');
  picker.className='liveryPicker';
  picker.setAttribute('role','group');
  picker.setAttribute('aria-label','Aircraft livery');
  picker.innerHTML='<div>Livery <strong aria-live="polite"></strong></div>'+
    liveries.map(({id,name,colors:[base,mid,tip]})=>
      '<button type="button" data-livery="'+id+'" aria-label="'+name+'" title="'+name+'">'+
      '<span style="background:linear-gradient(122deg,'+base+' 42%,'+mid+' 43% 67%,'+tip+' 68%)"></span></button>'
    ).join('')+
    '<select aria-label="Aircraft livery">'+liveries.map(({id,name})=>'<option value="'+id+'">'+name+'</option>').join('')+'</select>';
  const select=picker.querySelector('select');
  function sync(){
    picker.querySelector('strong').textContent=livery.name;
    select.value=livery.id;
    for(const button of picker.querySelectorAll('button')){
      button.setAttribute('aria-pressed',String(button.dataset.livery===livery.id));
    }
  }
  function choose(id){
    if(selectLivery(id)){sync();refresh()}
  }
  picker.onclick=e=>choose(e.target.closest('button')?.dataset.livery);
  select.onchange=()=>choose(select.value);
  sync();
  controls.querySelector('.baySpec').append(picker);
}
