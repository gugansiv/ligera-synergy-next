export function infrastructurePage({panel,api,esc}) {
  const root = document.createElement('section');
  root.className = 'hosting-page';
  panel.replaceChildren(root);
  const bytes = n => n == null ? '—' : (n/1073741824).toFixed(1)+' GiB';
  const stamp = s => s ? new Date(s).toLocaleString('en-GB') : 'Never';
  let busy = false, timer;
  const heading = '<div class="sectionhead"><div><h2>Infrastructure monitoring</h2><p>Independent Windows gateway heartbeat · refreshes every 30 seconds</p></div><button data-refresh>Refresh</button></div>';
  const registration = '<div class="box"><h3>Register a Windows gateway</h3><form data-register><label>Gateway name<input name="name" required maxlength="80" placeholder="Windows Storage 01"></label><button type="submit">Create gateway credential</button></form><p>Credentials are displayed once. Keep them private.</p><div data-credential></div></div>';
  root.innerHTML=heading+registration+'<div data-status role="status"></div><div data-list></div>';
  const status=root.querySelector('[data-status]'), list=root.querySelector('[data-list]');
  async function load() {
    if (!root.isConnected || busy) return;
    busy=true;
    try {
      const data=await api('infrastructure');
      if(!root.isConnected)return;
      status.textContent='Last checked: '+stamp(data.checkedAt);
      list.innerHTML='<div class="metrics">'+['Online','Warning','Offline','Unpaired'].map(key=>'<div class="box"><span>'+key+'</span><strong>'+data.gateways.filter(g=>g.status===key).length+'</strong></div>').join('')+'</div>'+
        '<p>Online: ≤2 min · Warning: 2–5 min · Offline: >5 min. Connectivity is separate from component health.</p>'+
        (data.gateways.length?data.gateways.map(g=>{
          const m=g.metrics||{};
          return '<div class="box"><div class="sectionhead"><h3>'+esc(g.name)+'</h3><strong>'+esc(g.status)+'</strong></div><p>'+esc(m.hostname||'Not connected')+' · Last heartbeat: '+esc(stamp(g.lastSeen))+'</p><p>CPU: '+esc(m.cpuPercent==null?'—':m.cpuPercent+'%')+' · RAM free: '+esc(bytes(m.memoryFree))+' / '+esc(bytes(m.memoryTotal))+' · Storage free: '+esc(bytes(m.diskFree))+' / '+esc(bytes(m.diskTotal))+'</p><p>Uptime: '+esc(m.uptimeSeconds==null?'—':(m.uptimeSeconds/3600).toFixed(1)+' hours')+'</p><div class="box">'+Object.entries(m.checks||{}).map(([k,v])=>'<p>'+esc(k)+': <strong>'+esc(v)+'</strong></p>').join('')+'</div><button data-revoke="'+esc(g.id)+'">Revoke gateway</button></div>';
        }).join(''):'<div class="box">No gateways registered. Create a credential and install the Windows monitoring agent.</div>');
    } catch(e) {status.textContent=e.message;}
    finally{busy=false;}
  }
  root.querySelector('[data-refresh]').onclick=load;
  root.querySelector('[data-register]').onsubmit=async e=>{
    e.preventDefault();
    const form=e.currentTarget, button=form.querySelector('button');
    button.disabled=true;
    try {
      const result=await api('infrastructure',{action:'register',name:new FormData(form).get('name')});
      const output=root.querySelector('[data-credential]');
      output.replaceChildren();
      const p=document.createElement('p');p.textContent='Copy these credentials to your Windows installer. The token will not be shown again.';
      const code=document.createElement('textarea');code.readOnly=true;code.rows=5;code.value=JSON.stringify({origin:location.origin,id:result.gateway.id,token:result.token},null,2);
      output.append(p,code);
      form.reset();await load();
    }catch(e){status.textContent=e.message;}
    finally{button.disabled=false;}
  };
  list.onclick=async e=>{
    const button=e.target.closest('[data-revoke]');
    if(!button||!confirm('Revoke this gateway credential? It will no longer be able to report.'))return;
    try{await api('infrastructure',{action:'revoke',id:button.dataset.revoke});await load();}
    catch(e){status.textContent=e.message;}
  };
  load();timer=setInterval(()=>{if(!root.isConnected){clearInterval(timer);return;}if(!document.hidden)load();},30000);
}
