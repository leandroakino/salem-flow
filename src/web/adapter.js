<script>
/* Salém Flow — adaptador Supabase: oferece ao sistema a mesma interface (db/assets/dl) usada na versão de teste. */
(function(){
/* v1.20: acesso DIRETO ao Supabase por padrão (não gasta o limite diário do Cloudflare).
   O túnel do próprio site (functions/sb) fica só como reserva: se a rede bloquear o supabase.co, a página troca sozinha para o túnel (e volta a tentar o direto depois de 12 h). */
const DIRECT_URL='https://ckdxemisvchffwkmqvyv.supabase.co', TUNNEL_URL=location.origin+'/sb';
let ROUTE='direct'; try{ const r=JSON.parse(localStorage.getItem('sf_route')||'null'); if(r&&r.route==='tunnel'&&Date.now()-r.at<12*3600e3) ROUTE='tunnel'; }catch(e){}
const SUPABASE_URL=ROUTE==='tunnel'?TUNNEL_URL:DIRECT_URL;
const SUPABASE_KEY='sb_publishable_WcBIbNv6K8p07Yn3hn0PzQ__Rqns3bP'; // chave pública (feita para ficar no navegador); a segurança está nas regras (RLS) do banco
if(!window.supabase){ window.SALEM_WEB={failed:true}; return; }
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'sb-'+location.hostname.split('.')[0]+'-auth-token'}});
if(ROUTE==='direct'){ (async()=>{ try{ const c=new AbortController(), to=setTimeout(()=>c.abort(),7000); const r=await fetch(DIRECT_URL+'/auth/v1/settings',{headers:{apikey:SUPABASE_KEY},signal:c.signal,cache:'no-store'}); clearTimeout(to); if(r.status>=500) throw new Error('indisponivel'); }catch(e){ if(navigator.onLine===false) return; try{ if(!sessionStorage.getItem('sf_route_try')){ sessionStorage.setItem('sf_route_try','1'); localStorage.setItem('sf_route',JSON.stringify({route:'tunnel',at:Date.now()})); location.reload(); } }catch(e2){} } })(); }
const must=r=>{ if(r.error) throw r.error; return r; };
const clone=x=>JSON.parse(JSON.stringify(x));

/* v1.21: a conferência de segurança ficou LEVE. Em vez de baixar a tabela inteira a cada 20 s, a tela pergunta só "quantos registros e qual foi a última alteração?" (resposta de poucos bytes).
   Se nada mudou, não baixa nada. Se mudou, baixa só os registros alterados (e a tabela inteira só quando algo foi apagado ou a cada 30 min, por garantia).
   A atualização imediata continua vindo do canal em tempo real; esta conferência é só a rede de segurança. */
const POLL_MS=20000;  // conferência leve a cada 20 s em todas as tabelas (como antes)
const FULL_RESYNC_MS=30*60e3, OVERLAP_MS=120000;
const live={}; // cache por coleção, para emitir "snapshots" completos
function row2doc(r){ return {id:r.id,exists:true,data:()=>clone(r.data),metadata:{hasPendingWrites:false,fromCache:false}}; }

function collection(name,ord,lim){
  const q={
    orderBy:(f,d)=>collection(name,[f,d||'asc'],lim), limit:n=>collection(name,ord,n),
    doc:id=>docRef(name,id),
    onSnapshot(next,err){
      let rows=new Map(), first=true, closed=false, chan=null, stamp=null, lastFull=0, busy=false, again=false;
      const sorted=()=>{ let L=[...rows.values()]; if(ord){ L.sort((a,b)=>((b.at||0)-(a.at||0))); } if(lim) L=L.slice(0,lim); return L; };
      const emit=(changes)=>{ if(closed) return; const L=sorted(); const docs=L.map(row2doc);
        next({docs,size:docs.length,empty:!docs.length,metadata:{hasPendingWrites:false,fromCache:false},docChanges:()=>changes.filter(c=>docs.some(d=>d.id===c.id)||c.type==='removed').map(c=>({type:c.type,doc:c.type==='removed'?{id:c.id,data:()=>({}),metadata:{hasPendingWrites:false}}:docs.find(d=>d.id===c.id)}))}); };
      /* "carimbo" da tabela: total de registros + data da última alteração (1 registro só) */
      const getStamp=async()=>{ const r=await sb.from(name).select('id,updated_at',{count:'exact'}).order('updated_at',{ascending:false,nullsFirst:false}).limit(1); if(r.error){ if(err) err(r.error); return null; } return {count:r.count,max:r.data&&r.data[0]?r.data[0].updated_at:null}; };
      const fullLoad=async(s)=>{
        let b=sb.from(name).select('id,data,at'); if(ord) b=b.order('at',{ascending:false,nullsFirst:false}); if(lim) b=b.limit(lim);
        const r=await b; if(r.error){ if(err) err(r.error); return; }
        const next_=new Map(r.data.map(x=>[x.id,x])); const ch=[];
        next_.forEach((v,id)=>{ if(!rows.has(id)) ch.push({type:'added',id}); else if(JSON.stringify(rows.get(id).data)!==JSON.stringify(v.data)) ch.push({type:'modified',id}); });
        rows.forEach((v,id)=>{ if(!next_.has(id)) ch.push({type:'removed',id}); });
        rows=next_; stamp=s; lastFull=Date.now(); if(first||ch.length){ emit(ch); } first=false;
      };
      const syncOnce=async()=>{
        const s=await getStamp(); if(!s) return;
        const same=stamp&&s.count===stamp.count&&s.max===stamp.max;
        const due=!stamp||Date.now()-lastFull>FULL_RESYNC_MS;
        if(same&&!due) return;                                        // nada mudou: não baixa nada
        if(due||lim||!s.max||!stamp.max||s.count<stamp.count){ await fullLoad(s); return; }   // 1ª vez, garantia a cada 30 min, tabela limitada ou algo apagado
        const since=new Date(Date.parse(stamp.max)-OVERLAP_MS).toISOString();
        const r=await sb.from(name).select('id,data,at').gt('updated_at',since); if(r.error){ if(err) err(r.error); return; }
        const ch=[], merged=new Map(rows); r.data.forEach(v=>{ const old=rows.get(v.id); if(!old) ch.push({type:'added',id:v.id}); else if(JSON.stringify(old.data)!==JSON.stringify(v.data)) ch.push({type:'modified',id:v.id}); merged.set(v.id,v); });
        if(merged.size!==s.count){ await fullLoad(s); return; }        // contagem não bate: baixa tudo para garantir (rows ainda intacto, então as mudanças saem certas)
        rows=merged; stamp=s; if(ch.length) emit(ch);
      };
      const load=async()=>{ if(busy){ again=true; return; } busy=true; try{ do{ again=false; await syncOnce(); }while(again&&!closed); } catch(e){ if(err) err(e); } finally{ busy=false; } };
      load();
      chan=sb.channel('rt-'+name+'-'+Math.random().toString(36).slice(2)).on('postgres_changes',{event:'*',schema:'public',table:name},p=>{
        if(p.eventType==='DELETE'){ const id=p.old&&p.old.id; if(rows.delete(id)) emit([{type:'removed',id}]); return; }
        const n=p.new; const had=rows.has(n.id); rows.set(n.id,{id:n.id,data:n.data,at:n.data&&n.data.at!=null?Number(n.data.at):null}); emit([{type:had?'modified':'added',id:n.id}]);
      }).subscribe(st=>{ if(st==='SUBSCRIBED'&&!first) load(); });
      const poll=setInterval(load,POLL_MS); const vis=()=>{ if(!document.hidden) load(); }; document.addEventListener('visibilitychange',vis); window.addEventListener('online',vis);
      (live[name]=live[name]||[]).push(load);
      return ()=>{ closed=true; clearInterval(poll); document.removeEventListener('visibilitychange',vis); window.removeEventListener('online',vis); sb.removeChannel(chan); };
    }
  };
  return q;
}
const refresh=name=>(live[name]||[]).forEach(f=>f());
function docRef(c,id){
  return {id,path:c+'/'+id,
    async get(){ const r=must(await sb.from(c).select('id,data').eq('id',id).maybeSingle()); return r.data?{...row2doc(r.data)}:{id,exists:false,data:()=>undefined}; },
    async set(d){ must(await sb.from(c).upsert({id,data:clone(d),updated_at:new Date().toISOString()})); refresh(c); },
    async update(d){ must(await sb.rpc('doc_update',{p_coll:c,p_id:id,p:clone(d)})); refresh(c); },
    async delete(){ must(await sb.from(c).delete().eq('id',id)); refresh(c); }
  };
}
const db={ doc:p=>{ const [c,id]=p.split('/'); return docRef(c,id); }, collection:n=>collection(n,null,null) };

// fotos: enviadas para a pasta "fotos"; o "id" guardado no pedido é o caminho do arquivo
const assets={ async upload(file){
  const ext=(file.type==='image/png'?'png':file.type==='image/webp'?'webp':file.type==='image/gif'?'gif':'jpg');
  const id=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2))+'.'+ext;
  must(await sb.storage.from('fotos').upload(id,file,{contentType:file.type||'image/jpeg',cacheControl:'31536000',upsert:false}));
  return {id};
} };
const dl={ async save({filename,data}){
  const blob=new Blob([data],{type:/\.html$/.test(filename)?'text/html;charset=utf-8':'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500); return {status:'saved'};
} };
const photoURL=id=>SUPABASE_URL+'/storage/v1/object/public/fotos/'+encodeURIComponent(id);
window.SALEM_WEB={sb,db,assets,dl,photoURL,url:SUPABASE_URL,key:SUPABASE_KEY,createClient:window.supabase.createClient};
})();
</script>
