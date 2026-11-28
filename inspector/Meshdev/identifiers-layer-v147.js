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
 patch('data-version="1.46.5"','data-version="1.47.0"');
 return s;
}
