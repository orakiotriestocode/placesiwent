export function applyIdentifiersLayer(html){
 let s=html;
 const patch=(before,after)=>{const count=s.split(before).length-1;if(count!==1)throw Error('Identifier patch mismatch ('+count+'): '+before.slice(0,100));s=s.replace(before,after)};
 patch("const fields=['name','groups','allGroups','role','pillar','region','country','product'",
       "const fields=['name','groups','allGroups','role','pillar','region','country','legalEntityCode','sfId','product'");
 patch("const DATA_COLUMNS=['id','name','role','pillar','region','country','product'",
       "const DATA_COLUMNS=['id','name','role','pillar','region','country','legalEntityCode','sfId','product'");
 patch("f==='startDate'?'Start date (optional)'",
       "f==='legalEntityCode'?'Legal entity code (F code)':f==='sfId'?'SuccessFactors ID (SF ID)':f==='startDate'?'Start date (optional)'");
 patch("if(f!=='country')el.value=p[f]||'';form.append(l,el);",
       "if(f!=='country')el.value=p[f]||'';if(f==='legalEntityCode'){el.placeholder='e.g. F001';el.maxLength=40;el.autocapitalize='characters'}if(f==='sfId'){el.placeholder='SuccessFactors employee ID';el.maxLength=100}form.append(l,el);");
 patch("worksWith:'Works with',groups:'Groups'",
       "worksWith:'Works with',legalEntityCode:'Legal entity code',sfId:'SuccessFactors ID',groups:'Groups'");
 patch("p.product,p.productOwners,p.worksWith,worksWithPeople(p)",
       "p.product,p.productOwners,p.legalEntityCode,p.sfId,p.worksWith,worksWithPeople(p)");
 patch("if(v.country){const code=countryCode(v.country);if(code)v.country=code}if(!v.name)return;",
       "if(v.country){const code=countryCode(v.country);if(code)v.country=code}if(v.legalEntityCode)v.legalEntityCode=v.legalEntityCode.toUpperCase();if(!v.name)return;");
 patch("let dataLoadState='loading';","let dataLoadState='loading';\nlet syncedHrFields=0;\nfunction fillPublishedHrFields(localRows,publishedRows){\n // Preserve all local personnel edits; only fill empty HR identifiers from published records.\n const publishedById=new Map(publishedRows.map(p=>[String(p.id),p]));\n const publishedByName=new Map(publishedRows.map(p=>[String(p.name||'').trim().toLocaleLowerCase(),p]));\n let filled=0;\n for(const person of localRows){\n  const normalizedName=String(person.name||'').trim().toLocaleLowerCase();\n  const candidate=publishedById.get(String(person.id));\n  const published=candidate&&String(candidate.name||'').trim().toLocaleLowerCase()===normalizedName?candidate:publishedByName.get(normalizedName);\n  if(!published)continue;\n  for(const field of ['country','legalEntityCode','sfId']){\n   if(String(person[field]||'').trim()||!String(published[field]||'').trim())continue;\n   person[field]=published[field];\n   filled++;\n  }\n }\n syncedHrFields=filled;\n return filled;\n}");
 patch("people=normalizeImport(local);\n    const savedTypes=","people=normalizeImport(local);\n    if(fillPublishedHrFields(people,publishedPeople))localStorage.setItem(storage,JSON.stringify(people));\n    const savedTypes=");
 patch("box.append(text);\n if(dataLoadState==='ready'&&unpublishedDraft){","if(syncedHrFields)text.textContent+=' · Filled '+syncedHrFields+' missing country/entity/SF values from published data.';\n box.append(text);\n if(dataLoadState==='ready'&&unpublishedDraft){");
 patch("const res=await fetch(SHARED_DATA_URL+'?v=1.26.2',{cache:'no-store'});","const res=await fetch(SHARED_DATA_URL+'?release='+encodeURIComponent(document.getElementById('release-meta')?.dataset.version||'dev')+'&refresh='+Date.now(),{cache:'no-store'});");
 patch('data-version="1.46.5"','data-version="1.47.3"');
 return s;
}
