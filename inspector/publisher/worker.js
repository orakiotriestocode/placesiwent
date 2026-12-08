// Secure browser-to-GitHub org-chart publisher. Cloudflare Worker module.
// Automated GitHub Actions deployment enabled for independent LIVE and DEV publishing.
// Secrets: GITHUB_PRIVATE_KEY, GITHUB_CLIENT_SECRET, SESSION_SECRET.
// Vars: GITHUB_APP_ID, GITHUB_INSTALLATION_ID, GITHUB_CLIENT_ID.
const ORIGIN='https://placesiwent.eu', LOGIN='orakiotriestocode';
const REPO='orakiotriestocode/placesiwent', BRANCH='main';
const DATA_FILES={live:'inspector/data/team.json',dev:'inspector/data/team-dev.json',atlas:'inspect/data/transfo.secure.json'};
const ATLAS_MAX_BYTES=500000;
const encode=new TextEncoder(),decode=new TextDecoder();
const base64=b=>{let s='';for(const c of b)s+=String.fromCharCode(c);return btoa(s).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_')};
const unbase=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const cat=(...xs)=>{let n=0;for(const x of xs)n+=x.length;const b=new Uint8Array(n);let i=0;for(const x of xs){b.set(x,i);i+=x.length}return b};
function tlv(tag,value){let n=value.length,bytes=[];while(n){bytes.unshift(n&255);n=Math.floor(n/256)}const len=value.length<128?Uint8Array.of(value.length):Uint8Array.of(0x80|bytes.length,...bytes);return cat(Uint8Array.of(tag),len,value)}
// Cloudflare dashboard values can contain full PEM text, literal \n
// sequences, or only a base64 DER payload. Accept all three without logging
// the private key or any portion of its contents.
function keyBytes(pem){
 let raw=String(pem||'').trim().replace(/\\r\\n|\\n|\\r/g,'\n');
 raw=raw.replace(/^["']|["']$/g,'').trim();
 const match=raw.match(/-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]*?)-----END (?:RSA )?PRIVATE KEY-----/);
 const body=match?match[2]:raw;
 const compact=body.replace(/\s/g,'');
 if(!compact||!/^[a-zA-Z0-9+/=]+$/.test(compact))throw Error('Invalid GitHub private key format. Ensure Cloudflare contains the complete PEM file.');
 try{return Uint8Array.from(atob(compact),c=>c.charCodeAt(0))}
 catch(e){throw Error('Invalid GitHub private key base64 encoding')}
}
function wrapRsaPrivateKey(pkcs1){
 const oid=Uint8Array.of(0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00);
 return tlv(0x30,cat(Uint8Array.of(2,1,0),oid,tlv(4,pkcs1)));
}
async function signingKey(env){
 const data=keyBytes(env.GITHUB_PRIVATE_KEY);
 const algorithm={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
 // GitHub supplies RSA PKCS#1 private keys; other tools may export PKCS#8.
 // Try PKCS#8 first, then safely wrap PKCS#1.
 try{return await crypto.subtle.importKey('pkcs8',data,algorithm,false,['sign'])}
 catch(e){
  try{return await crypto.subtle.importKey('pkcs8',wrapRsaPrivateKey(data),algorithm,false,['sign'])}
  catch(inner){throw Error('Could not import GitHub App signing key. Confirm it is the .pem private key generated for this GitHub App.')}
 }
}
async function appJwt(env){
 const key=await signingKey(env);
 const time=Math.floor(Date.now()/1000),header=base64(encode.encode(JSON.stringify({alg:'RS256',typ:'JWT'}))),body=base64(encode.encode(JSON.stringify({iat:time-30,exp:time+540,iss:String(env.GITHUB_APP_ID)})));
 const msg=header+'.'+body,sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encode.encode(msg));
 return msg+'.'+base64(new Uint8Array(sig));
}
async function appToken(env){
 const r=await fetch('https://api.github.com/app/installations/'+env.GITHUB_INSTALLATION_ID+'/access_tokens',{method:'POST',headers:{Authorization:'Bearer '+await appJwt(env),Accept:'application/vnd.github+json','User-Agent':'orgchart-publisher','X-GitHub-Api-Version':'2022-11-28'},body:'{}'});
 if(!r.ok)throw Error('GitHub installation authentication failed: '+r.status);
 return (await r.json()).token;
}
async function github(env,method,body,environment='live'){
 const FILE=DATA_FILES[environment];if(!FILE)throw Error('Invalid publishing environment');
 const r=await fetch('https://api.github.com/repos/'+REPO+'/contents/'+FILE+(method==='GET'?'?ref='+BRANCH:''),{method,headers:{Authorization:'Bearer '+await appToken(env),Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'orgchart-publisher','X-GitHub-Api-Version':'2022-11-28'},...(body?{body:JSON.stringify(body)}:{})});
 return r;
}
async function head(env,environment='live'){const r=await github(env,'GET',null,environment);if(!r.ok)throw Error('GitHub data read failed: '+r.status);const j=await r.json();if(!j.sha)throw Error('GitHub did not return file SHA');return j.sha}
async function hmac(env){if(!env.SESSION_SECRET||env.SESSION_SECRET.length<32)throw Error('Invalid SESSION_SECRET');return crypto.subtle.importKey('raw',encode.encode(env.SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])}
async function sessionIssue(env,user){
 const exp=Math.floor(Date.now()/1000)+7200,body=base64(encode.encode(JSON.stringify({sub:String(user.id),login:user.login,exp,iss:'orgchart-publisher',aud:ORIGIN})));
 const sig=await crypto.subtle.sign('HMAC',await hmac(env),encode.encode(body));
 return {token:body+'.'+base64(new Uint8Array(sig)),expiresAt:exp,login:user.login};
}
async function sessionCheck(env,authorization){
 try{
  const token=String(authorization||'').replace(/^Bearer /,''),[body,sig,...extra]=token.split('.');
  if(!body||!sig||extra.length||body.length>4096)return null;
  if(!await crypto.subtle.verify('HMAC',await hmac(env),unbase(sig),encode.encode(body)))return null;
  const p=JSON.parse(decode.decode(unbase(body)));
  return p.iss==='orgchart-publisher'&&p.aud===ORIGIN&&p.login===LOGIN&&p.exp>Date.now()/1000?p:null;
 }catch(e){return null}
}
function cors(r){
 const h=new Headers(r.headers);h.set('Access-Control-Allow-Origin',ORIGIN);h.set('Access-Control-Allow-Headers','Authorization,Content-Type');h.set('Access-Control-Allow-Methods','GET,POST,OPTIONS');h.set('Vary','Origin');h.set('Cache-Control','no-store');
 return new Response(r.body,{status:r.status,headers:h})
}
function json(v,status=200){return cors(new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json;charset=utf-8'}}))}
function fail(message,status){return json({ok:false,error:message},status)}
function cookie(req,name){return (req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||''}
function html(text,status=200){
 return new Response(text,{status,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none';script-src 'unsafe-inline';base-uri 'none';frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'}})
}
function validate(doc,environment='live'){
 if(!doc||!Array.isArray(doc.people)||!Array.isArray(doc.types)||doc.people.length<1||doc.people.length>500||doc.types.length>80)throw Error('Invalid organization data');
 const ids=new Set(),names=new Set(),kinds=new Set();
 const str=(v,max=1024)=>{if(v===undefined||v===null)return '';if(typeof v!=='string'||v.length>max)throw Error('Invalid text field');return v};
 const columns=['id','name','role','pillar','region','country','legalEntityCode','sfId','product','productOwners','worksWith','groups','allGroups','manager','functionalManager','hierarchyLevel','type','startDate','endDate','hireStatus'];
 const rawGroups=Array.isArray(doc.groups)?doc.groups:['MESH','IT'];
 const groupNames=rawGroups.map(g=>str(g,60).trim());
 if(!groupNames.length||groupNames.length>30||groupNames.some(g=>!g||g.includes(','))||new Set(groupNames.map(g=>g.toLowerCase())).size!==groupNames.length)throw Error('Invalid group catalogue');
 const people=doc.people.map(p=>{
  if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Invalid person');
  const o={};for(const k of columns)o[k]=str(p[k]);
  const simon=String(p.id)==='p0'&&String(p.name||'').trim().toLowerCase()==='simon hopkins';
  if(p.groups===undefined)o.groups=simon?'MESH, IT':'MESH';
  if(p.allGroups===undefined)o.allGroups=simon?'true':'false';
  if(o.legalEntityCode.length>40||o.sfId.length>100)throw Error('Identifier too long for '+o.name);
  o.legalEntityCode=o.legalEntityCode.trim().toUpperCase();o.sfId=o.sfId.trim();
  if(!['','hired','planned'].includes(o.hireStatus))throw Error('Invalid hiring status for '+o.name);
  if(!['true','false'].includes(o.allGroups))throw Error('Invalid all-groups flag for '+o.name);
  const memberList=o.groups.split(',').map(g=>g.trim()).filter(Boolean);
  if(new Set(memberList).size!==memberList.length||memberList.some(g=>!groupNames.includes(g)))throw Error('Invalid group membership for '+o.name);
  if(o.allGroups==='false'&&!memberList.length)throw Error('At least one group required for '+o.name);
  o.groups=memberList.join(', ');
  if(!o.id||!o.name.trim()||ids.has(o.id)||names.has(o.name.trim().toLowerCase()))throw Error('Missing or duplicate name/ID: '+o.name);
  ids.add(o.id);names.add(o.name.trim().toLowerCase());
  for(const key of ['layoutOffsetDown','layoutOffsetRight'])if(p[key]!==undefined&&p[key]!==null&&p[key]!==''){const n=Number(p[key]);if(!Number.isFinite(n)||Math.abs(n)>100000)throw Error('Invalid position');o[key]=n}
  return o;
 });
 // Collaboration relationships reference stable person IDs, never display names.
 const knownIds=new Set(people.map(p=>p.id));
 for(const person of people){
  const links=String(person.worksWith||'').split(',').map(id=>id.trim()).filter(Boolean);
  if(links.length!==new Set(links).size||links.some(id=>id===person.id||!knownIds.has(id)))throw Error('Invalid Works with contacts for '+person.name);
 }
 const types=doc.types.map(t=>{
  if(!t||typeof t!=='object')throw Error('Invalid type');
  const id=str(t.id),name=str(t.name),color=str(t.color);
  if(!id||!name||kinds.has(id)||!/^#[a-f0-9]{6}$/i.test(color))throw Error('Invalid or duplicate type');
  kinds.add(id);return {id,name,color:color.toLowerCase()}
 });
 const rawProducts=Array.isArray(doc.products)?doc.products:[];
 const uniqueProducts=new Set();
 const products=rawProducts.map(v=>{
  const name=str(v,100).trim();
  if(!name||name.includes(',')||uniqueProducts.has(name.toLowerCase()))throw Error('Invalid or duplicate product name');
  uniqueProducts.add(name.toLowerCase());return name;
 });
 if(products.length>250)throw Error('Too many products');
 // Older clients and imported charts still use comma-separated product fields.
 // Retain catalog entries even if they are not currently assigned to anybody.
 for(const p of people){
  const assigned=String(p.product||'').split(',').map(x=>x.trim()).filter(Boolean);
  const owners=String(p.productOwners||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(owners.some(n=>!assigned.includes(n)))throw Error('Product owner must also be assigned: '+p.name);
 }
 const defaults=['Executive','Business Transformation','Engagement','Delivery','Assurance','Architecture','Data & AI','Product','Engineering'];
 const rawPillars=Array.isArray(doc.pillars)?doc.pillars:[...new Set([...defaults,...people.map(p=>p.pillar).filter(Boolean)])].map(name=>({name,groups:name==='Executive'?['MESH','IT'].filter(g=>groupNames.includes(g)):[groupNames.includes('MESH')?'MESH':groupNames[0]]}));
 if(rawPillars.length>100)throw Error('Too many pillars');
 const seenPillars=new Set();
 const pillars=rawPillars.map(entry=>{
  if(!entry||typeof entry!=='object')throw Error('Invalid pillar');
  const name=str(entry.name,90).trim(),associations=Array.isArray(entry.groups)?entry.groups.map(g=>str(g,60).trim()):[];
  if(!name||name.includes(',')||seenPillars.has(name.toLowerCase())||!associations.length||new Set(associations).size!==associations.length||associations.some(g=>!groupNames.includes(g)))throw Error('Invalid pillar/group association: '+name);
  seenPillars.add(name.toLowerCase());
  return {name,groups:associations};
 });
 for(const person of people){
  if(!person.pillar)continue;
  const entry=pillars.find(p=>p.name===person.pillar);
  if(!entry)throw Error('Unknown pillar for '+person.name);
  const memberships=person.allGroups==='true'?groupNames:person.groups.split(',').map(g=>g.trim()).filter(Boolean);
  if(!entry.groups.some(g=>memberships.includes(g)))throw Error('Pillar is not assigned to a group held by '+person.name);
 }
 return {format:'mesh-published-v4',environment,people,types,products,groups:groupNames,pillars};
}
function githubB64(text){const bytes=encode.encode(text);let output='';for(let i=0;i<bytes.length;i+=8192){output+=String.fromCharCode(...bytes.subarray(i,i+8192))}return btoa(output)}
function atlasEnvelope(value){
 if(value?.v!==1||typeof value.iv!=='string'||!/^([A-Za-z0-9+/]{16})$/.test(value.iv)
    ||typeof value.data!=='string'||value.data.length<24
    ||value.data.length>ATLAS_MAX_BYTES||!/^[A-Za-z0-9+/]+={0,2}$/.test(value.data)){
  throw Error('Invalid encrypted Atlas data');
 }
 if(atob(value.data).length<16)throw Error('Invalid encrypted Atlas data');
 return {v:1,iv:value.iv,data:value.data};
}
export default {
 async fetch(req,env){
  const u=new URL(req.url),path=u.pathname;
  try{
   if(path==='/health')return json({ok:true,service:'orgchart-publisher',configured:!!(env.GITHUB_APP_ID&&env.GITHUB_INSTALLATION_ID&&env.GITHUB_PRIVATE_KEY&&env.GITHUB_CLIENT_ID&&env.GITHUB_CLIENT_SECRET&&env.SESSION_SECRET)});
   if(path==='/auth/start'&&req.method==='GET'){
    const random=new Uint8Array(32);crypto.getRandomValues(random);const state=base64(random);
    const destination='https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:u.origin+'/auth/callback',state});
    const r=new Response(null,{status:302,headers:{Location:destination,'Cache-Control':'no-store'}});
    r.headers.set('Set-Cookie','orgchart_state='+state+'; Max-Age=600; Path=/auth; HttpOnly; Secure; SameSite=Lax');return r;
   }
   if(path==='/auth/callback'&&req.method==='GET'){
    const code=u.searchParams.get('code'),state=u.searchParams.get('state');
    if(!code||!state||state!==cookie(req,'orgchart_state'))return html('Authorization state does not match. Close this window and try again.',403);
    const exchange=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,code,redirect_uri:u.origin+'/auth/callback'})});
    if(!exchange.ok)throw Error('GitHub OAuth exchange failed');
    const access=(await exchange.json()).access_token;if(!access)throw Error('No OAuth access token');
    const identity=await fetch('https://api.github.com/user',{headers:{Authorization:'Bearer '+access,Accept:'application/vnd.github+json','User-Agent':'orgchart-publisher'}});
    if(!identity.ok)throw Error('GitHub user lookup failed');
    const user=await identity.json();
    if(user.login!==LOGIN)return html('You are not authorized to publish this chart.',403);
    const payload=JSON.stringify({type:'orgchart-auth',ok:true,...await sessionIssue(env,user)}).replace(/</g,'\\u003c');
    const page=html('<!doctype html><meta charset="utf-8"><title>Sign-in complete</title><p>Signed in. You can close this window.</p><script>if(window.opener){window.opener.postMessage('+payload+','+JSON.stringify(ORIGIN)+');window.close()}</script>');
    page.headers.set('Set-Cookie','orgchart_state=; Max-Age=0; Path=/auth; HttpOnly; Secure; SameSite=Lax');return page;
   }
   if(path.startsWith('/api/')){
    if(req.method==='OPTIONS')return cors(new Response(null,{status:204}));
    if(req.headers.get('Origin')!==ORIGIN)return fail('Origin not permitted',403);
    if((path==='/api/head'||path==='/api/dev/head')&&req.method==='GET'){const target=path.startsWith('/api/dev/')?'dev':'live';return json({ok:true,sha:await head(env,target),environment:target})}
    if(path==='/api/session'&&req.method==='GET'){
     const claim=await sessionCheck(env,req.headers.get('Authorization'));
     return claim?json({ok:true,login:claim.login,expiresAt:claim.exp}):fail('Not signed in',401);
    }
    if(path==='/api/atlas/head'&&req.method==='GET'){
     return json({ok:true,sha:await head(env,'atlas')});
    }
    if(path==='/api/atlas/document'&&req.method==='GET'){
     const claim=await sessionCheck(env,req.headers.get('Authorization'));
     if(!claim)return fail('Not authorized. Sign in with GitHub.',401);
     const result=await github(env,'GET',null,'atlas');
     if(!result.ok)return fail('GitHub Atlas read failed: HTTP '+result.status,502);
     const {sha,content,encoding}=await result.json();
     if(!sha||encoding!=='base64'||!content)return fail('GitHub did not return the Atlas revision',502);
     return json({ok:true,sha,envelope:atlasEnvelope(JSON.parse(decode.decode(unbase(content.replace(/\s/g,'')))))});
    }
    if(path==='/api/atlas/publish'&&req.method==='POST'){
     const claim=await sessionCheck(env,req.headers.get('Authorization'));
     if(!claim)return fail('Not authorized. Sign in with GitHub.',401);
     if(Number(req.headers.get('Content-Length')||0)>ATLAS_MAX_BYTES)return fail('Data exceeds maximum size',413);
     const body=await req.text();
     if(body.length>ATLAS_MAX_BYTES)return fail('Data exceeds maximum size',413);
     let baseSha,envelope;
     try{
      const input=JSON.parse(body);
      baseSha=input.baseSha;
      if(typeof baseSha!=='string'||!/^[a-f0-9]{40}$/.test(baseSha))throw Error('Invalid Atlas revision');
      envelope=atlasEnvelope(input.envelope);
     }catch(error){return fail(error.message,400)}
     // GitHub checks the expected file revision atomically.
     const result=await github(env,'PUT',{
      message:'Publish encrypted Transformation Atlas by '+claim.login,
      branch:BRANCH,sha:baseSha,content:githubB64(JSON.stringify(envelope)+'\n')
     },'atlas');
     if(result.status===409||result.status===422)return fail('The Atlas changed while you were saving. Try again.',409);
     if(!result.ok)return fail('GitHub rejected Atlas publication: HTTP '+result.status,502);
     const saved=await result.json();
     return json({ok:true,commit:saved.commit?.sha,sha:saved.content?.sha});
    }
    if((path==='/api/publish'||path==='/api/dev/publish')&&req.method==='POST'){
     const target=path.startsWith('/api/dev/')?'dev':'live';
     const claim=await sessionCheck(env,req.headers.get('Authorization'));
     if(!claim)return fail('Not authorized. Sign in with GitHub.',401);
     if(Number(req.headers.get('Content-Length')||0)>250000)return fail('Data exceeds maximum size',413);
     let input;try{input=await req.json()}catch(e){return fail('Invalid JSON',400)}
     // Intentional last-publisher-wins semantics: the authenticated user's complete
     // local draft replaces the shared document even when its baseSha is stale.
     // GitHub still needs the current blob SHA for its atomic contents update.
     let data;try{data=validate(input,target)}catch(e){return fail(e.message,400)}
     const content=JSON.stringify(data,null,2)+'\n';if(content.length>250000)return fail('Data exceeds maximum size',413);
     let saved=null;
     for(let attempt=0;attempt<4;attempt++){
      const currentSha=await head(env,target);
      const result=await github(env,'PUT',{message:'Publish '+target.toUpperCase()+' org chart (last writer wins) from browser by '+claim.login,branch:BRANCH,sha:currentSha,content:githubB64(content)},target);
      if(result.ok){saved=await result.json();break}
      if((result.status===409||result.status===422)&&attempt<3)continue;
      if(result.status===409||result.status===422)return fail('The shared chart changed repeatedly during publication. Try Publish again.',409);
      return fail('GitHub rejected publication: HTTP '+result.status,502);
     }
     return json({ok:true,environment:target,commit:saved.commit?.sha,sha:saved.content?.sha,message:'Saved '+target.toUpperCase()+' to GitHub. Your complete draft replaced the previous shared chart. GitHub Pages deployment is separate.'});
    }
    return fail('Unknown endpoint',404)
   }
   return json({ok:true,service:'orgchart-publisher'});
  }catch(e){console.error('Publisher failure:',e);return fail('Publisher failed: '+String(e?.message||'unexpected error').slice(0,140),500)}
 }
};
