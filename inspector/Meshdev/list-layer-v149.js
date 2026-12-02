export function applyListLayer(html){
 const anchor='function render(animate=true){renderGroupsToolbar();renderHiringFilter();';
 if(html.split(anchor).length!==2)throw Error('MESH List render anchor unavailable');
 html=html.replace(anchor,anchor+'if(window.__meshRefreshList)queueMicrotask(window.__meshRefreshList);');
 // The Add Person action must remain available even when Compact is the
 // underlying chart mode. Compact cards remain read-only.
 const compactAdd="addPerson.disabled=readOnly;addPerson.title=readOnly?'Switch to Build to add people':'Add a person'";
 if(html.split(compactAdd).length!==2)throw Error('Add Person control anchor missing');
 html=html.replace(compactAdd,"addPerson.disabled=false;addPerson.title='Add a person'");
 const compactEdit="if(view==='classic'&&classicDisplayMode==='compact')return;editing=id;";
 if(html.split(compactEdit).length!==2)throw Error('Person editor guard anchor missing');
 html=html.replace(compactEdit,"if(view==='classic'&&classicDisplayMode==='compact'&&!window.__meshListActive&&id!=='new')return;editing=id;");
 const boot=function meshListBoot(){
  let active=false,sortField='name',direction=1,query='',overlay,grid,summary,search,publishDock,toolbarPlaceholder,originalToolbar;
  const labels={id:'ID',name:'Name',role:'Role',pillar:'Pillar',region:'Region',country:'Country',legalEntityCode:'Legal entity',sfId:'SuccessFactors ID',product:'Products',productOwners:'Product owners',worksWith:'Works with',groups:'Groups',allGroups:'All groups',manager:'Manager',functionalManager:'Functional manager',hierarchyLevel:'Hierarchy',type:'Functional type',startDate:'Start date',endDate:'End date',hireStatus:'Hiring status'};
  const style=document.createElement('style');
  style.textContent=[
   '#mesh-list-launch{background:#1c7562!important;color:#fff!important;border:1px solid #4aa991!important}',
   '#mesh-list-overlay{position:fixed;inset:0;z-index:5000;background:#0a1c26;color:#e5f4f6;display:flex;flex-direction:column;font-family:Inter,system-ui,Arial,sans-serif}',
   '#mesh-list-overlay[hidden]{display:none!important}',
   '.mesh-list-top{padding:11px 16px;display:flex;gap:9px;align-items:center;flex-wrap:wrap;background:#14303b;border-bottom:1px solid #3e626d}',
   '.mesh-list-top h2{font-size:17px;margin:0 14px 0 0}.mesh-list-top input{padding:8px;border:1px solid #587984;background:#102631;color:white;border-radius:7px;width:245px}',
   '.mesh-list-top button{padding:8px 11px;background:#20515a;color:#e4f5f4;border:1px solid #57828a;border-radius:7px;cursor:pointer}.mesh-list-top button.primary{background:#177d64}',
   '.mesh-list-spacer{flex:1}.mesh-list-status{padding:7px 16px;font-size:12px;color:#bcd6dc}',
   '.mesh-list-scroll{flex:1;overflow:auto;min-height:0}.mesh-list-table{border-collapse:separate;border-spacing:0;min-width:max-content;width:100%;font-size:12px}',
   '.mesh-list-table th,.mesh-list-table td{border-bottom:1px solid #304954;border-right:1px solid #304954;padding:0;height:35px;white-space:nowrap;min-width:135px}',
   '.mesh-list-table th{position:sticky;top:0;background:#1a3b47;z-index:3;text-align:left}',
   '.mesh-list-table td:first-child,.mesh-list-table th:first-child{position:sticky;left:0;z-index:2;background:#17333f;min-width:75px;width:75px;max-width:75px}',
   '.mesh-list-table td:nth-child(2),.mesh-list-table th:nth-child(2){position:sticky;left:75px;z-index:2;background:#17333f;min-width:220px;width:220px;max-width:220px;box-shadow:3px 0 6px #07182066}',
   '.mesh-list-table th:nth-child(2){z-index:4;background:#1a3b47}',
   '.mesh-list-table th:first-child{z-index:4;background:#1a3b47}',
   '.mesh-list-table th button{width:100%;display:flex;justify-content:space-between;gap:10px;text-align:left;padding:9px;border:0;background:transparent;color:#e4f5f4;font-weight:700;cursor:pointer}',
   '.mesh-list-table th button:hover{background:#275562}',
   '.mesh-list-table td input,.mesh-list-table td select{display:block;width:100%;min-width:135px;height:34px;padding:5px 8px;background:transparent;border:1px solid transparent;color:#ebf6f7;font:inherit}',
   '.mesh-list-table td input:focus,.mesh-list-table td select:focus{outline:none;background:#285361;border-color:#78d9bd}',
   '.mesh-list-table td select option{background:#1b3b46;color:white}',
   '.mesh-list-table td input[readonly]{color:#8fadb3}.mesh-list-table td.name input{font-weight:700}',
   '.mesh-list-table td.action{text-align:center;min-width:75px;padding:3px}.mesh-list-table td.action button{background:#225460;color:#e5faf8;border:1px solid #598b91;border-radius:5px;padding:5px 9px;cursor:pointer}',
   '.mesh-list-table tr:hover td{background:#1b3946}.mesh-list-table tr:hover td:first-child,.mesh-list-table tr:hover td:nth-child(2){background:#244754}',
   '.mesh-list-publish{flex:0 0 auto;min-height:0;background:#14303b;border-bottom:1px solid #41616b;padding:4px 14px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
   '.mesh-list-publish .publish-toolbar{position:static!important;inset:auto!important;bottom:auto!important;top:auto!important;right:auto!important;left:auto!important;transform:none!important;width:auto!important;max-width:100%!important;display:flex!important;flex-wrap:wrap;align-items:center;gap:8px;margin:0!important;z-index:auto!important;box-shadow:none!important}',
   '.mesh-list-note{font-size:11px;color:#adc7cb;background:#102832;padding:7px 16px}'
  ].join('\n');
  document.head.append(style);
  function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
  function fields(){return [...new Set(['name',...DATA_COLUMNS.filter(f=>f!=='name'),...people.flatMap(p=>Object.keys(p).filter(f=>!f.startsWith('_')))])]}
  function str(v){return v==null?'':String(v)}
  function shown(){return typeof visiblePeople==='function'?visiblePeople():people}
  function setValue(p,f,v,node){
   if(f==='id')return;
   const before=str(p[f]),next=str(v).trim();
   if(before===next)return;
   if(f==='name'&&(!next||people.some(x=>x!==p&&str(x.name).toLowerCase()===next.toLowerCase())))return fail('Name is required and must be unique.');
   if(['startDate','endDate'].includes(f)&&next&&!/^\d{4}-\d{2}-\d{2}$/.test(next))return fail('Use YYYY-MM-DD.');
   if(f==='groups'&&(!splitGroups(next).length||splitGroups(next).some(g=>!groupCatalog.includes(g))))return fail('Enter one or more valid groups, separated by commas.');
   if(f==='pillar'&&next&&!pillarMatches(next,p.groups,p.allGroups))return fail('This pillar is not assigned to the selected group.');
   if(['manager','functionalManager'].includes(f)&&next.toLowerCase()===str(p.name).toLowerCase())return fail('A person cannot report to themselves.');
   function fail(message){alert(message);node.value=before}
   let value=next;
   if(f==='country'&&next&&typeof countryCode==='function')value=countryCode(next)||next;
   if(f==='legalEntityCode')value=next.toUpperCase();
   if(f==='groups')value=splitGroups(next).join(', ');
   p[f]=value;
   if(f==='name')for(const other of people)for(const rel of ['manager','functionalManager'])if(str(other[rel]).toLowerCase()===before.toLowerCase())other[rel]=value;
   if(['groups','allGroups'].includes(f)&&p.pillar&&!pillarMatches(p.pillar,p.groups,p.allGroups))p.pillar='';
   try{persist();render(false)}catch(e){p[f]=before;fail('Save failed: '+e.message);return}
   if(document.activeElement!==node)draw();
  }
  function choices(f){
   if(f==='hireStatus')return [['','Automatic'],['hired','Hired'],['planned','To be hired']];
   if(f==='allGroups')return [['false','No'],['true','Yes']];
   if(f==='pillar')return [['','Unassigned'],...pillarCatalog.map(p=>[p.name,p.name])];
   if(f==='type')return [['','Unassigned'],...typeDefinitions.map(t=>[t.id,t.name])];
   return null;
  }
  function editor(p,f){
   const options=choices(f),n=el(options?'select':'input'),v=str(p[f]);
   if(options){for(const [value,label] of options){const opt=el('option',label);opt.value=value;n.append(opt)}if(!options.some(a=>a[0]===v)){const opt=el('option',v+' (legacy)');opt.value=v;n.append(opt)}n.value=v}
   else{n.type='text';n.value=v;if(['startDate','endDate'].includes(f))n.placeholder='YYYY-MM-DD';if(f==='groups')n.title='Groups: '+groupCatalog.join(', ')}
   if(f==='id'){n.readOnly=true;return n}
   n.addEventListener('change',()=>setValue(p,f,n.value,n));
   n.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();n.blur()}else if(e.key==='Escape'){n.value=str(p[f]);n.blur()}});
   return n;
  }
  function draw(){
   if(!active||!Array.isArray(people))return;
   const cols=fields(),records=shown().filter(p=>!query||cols.some(f=>str(p[f]).toLowerCase().includes(query))).slice();
   records.sort((a,b)=>{const x=str(a[sortField]),y=str(b[sortField]),numeric=x&&y&&!isNaN(Number(x))&&!isNaN(Number(y));const r=numeric?Number(x)-Number(y):x.localeCompare(y,undefined,{numeric:true,sensitivity:'base'});return r*direction||str(a.name).localeCompare(str(b.name))});
   summary.textContent=records.length+' of '+people.length+' people · '+cols.length+' columns · '+(labels[sortField]||sortField)+' '+(direction===1?'A–Z':'Z–A')+' · Changes stay in the local draft until published.';
   grid.replaceChildren();
   const header=el('thead'),row=el('tr');row.append(el('th','Actions'));
   for(const f of cols){const th=el('th'),btn=el('button');btn.type='button';btn.append(el('span',labels[f]||f),el('span',f===sortField?(direction===1?'▲':'▼'):'↕'));btn.title='Sort '+f;btn.onclick=()=>{direction=sortField===f?-direction:1;sortField=f;draw()};th.append(btn);row.append(th)}
   header.append(row);grid.append(header);
   const body=el('tbody');
   for(const p of records){const tr=el('tr'),actions=el('td',undefined,'action'),b=el('button','Edit');b.type='button';b.title='Open full person editor';b.onclick=()=>edit(p.id);actions.append(b);tr.append(actions);
    for(const f of cols){const td=el('td',undefined,f==='name'?'name':'');td.append(editor(p,f));tr.append(td)}
    body.append(tr)
   }
   grid.append(body);
  }
  function mountPublishToolbar(){
   if(!publishDock)return;
   const toolbar=originalToolbar||document.querySelector('.publish-toolbar');
   if(!toolbar)return;
   if(!originalToolbar){originalToolbar=toolbar;toolbarPlaceholder=document.createComment('MESH publish toolbar original position');toolbar.parentNode.insertBefore(toolbarPlaceholder,toolbar)}
   if(toolbar.parentNode!==publishDock)publishDock.append(toolbar);
  }
  function restorePublishToolbar(){
   if(originalToolbar&&toolbarPlaceholder?.parentNode)toolbarPlaceholder.parentNode.insertBefore(originalToolbar,toolbarPlaceholder);
   toolbarPlaceholder?.remove();toolbarPlaceholder=null;originalToolbar=null;
  }
  function init(){
   if(overlay)return;
   overlay=el('section');overlay.id='mesh-list-overlay';overlay.hidden=true;overlay.setAttribute('aria-label','Editable list view');
   const top=el('div',undefined,'mesh-list-top');top.append(el('h2','MESH · List view'));
   search=el('input');search.type='search';search.placeholder='Search all fields';search.setAttribute('aria-label','Search list');search.oninput=()=>{query=search.value.trim().toLowerCase();draw()};
   const spacer=el('span',undefined,'mesh-list-spacer');
   const add=el('button','+ Add person','primary');add.type='button';add.onclick=()=>edit('new');
   const reset=el('button','Name A–Z');reset.onclick=()=>{sortField='name';direction=1;draw()};
   const close=el('button','← Org chart');close.type='button';close.onclick=()=>{active=false;window.__meshListActive=false;restorePublishToolbar();overlay.hidden=true;render(false)};
   top.append(search,spacer,add,reset,close);
   publishDock=el('div',undefined,'mesh-list-publish');publishDock.setAttribute('aria-label','Publishing and data controls');
   summary=el('div',undefined,'mesh-list-status');
   const scroll=el('div',undefined,'mesh-list-scroll');grid=el('table',undefined,'mesh-list-table');scroll.append(grid);
   overlay.append(top,publishDock,summary,scroll,el('div','Edit cells directly, press Tab to move across fields, or use Edit for the full editor. Person IDs are read-only. The publishing controls use the existing MESH workflow.','mesh-list-note'));document.body.append(overlay);
  }
  function launch(){
   init();active=true;window.__meshListActive=true;overlay.hidden=false;mountPublishToolbar();draw();
  }
  function mount(){
   if(document.getElementById('mesh-list-launch'))return;
   const nav=document.querySelector('nav.top')||document.querySelector('nav');
   if(!nav)return;
   const btn=el('button','☷ List view');btn.type='button';btn.id='mesh-list-launch';btn.onclick=launch;nav.append(btn);
  }
  window.__meshRefreshList=()=>{if(!active)return;mountPublishToolbar();if(document.activeElement?.closest('.mesh-list-table'))return;draw()};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
 };
 const injection='<script>('+boot.toString()+')();<\/script>';
 if(!html.includes('</body></html>'))throw Error('MESH List HTML closing anchor unavailable');
 html=html.replace('</body></html>',injection+'</body></html>');
 if(!html.includes('data-version="1.48.1"'))throw Error('Unexpected MESH source version');
 return html.replace('data-version="1.48.1"','data-version="1.49.3"');
}