// The instructor view shares the editor's theme, session and course address.
function initConsole(base) {
  const main = $('#start');
  main.hidden = false;
  main.className = 'management stack';
  $('#consoleLink').hidden = true;
  $('#bMenu').hidden = true;
  const tabs = {assignments:'Assignments',students:'Students',grading:'Grading queue',settings:'Settings',feedback:'Feedback'};
  const nav = tab => Object.entries(tabs).map(([id,label]) =>
    `<a class="btn ${tab===id?'pri':''}" href="#/${id}">${label}</a>`).join('');
  const table = (heads,rows,empty) => rows.length ? `<div class="scroll"><table><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p>${empty}</p>`;
  const gradeLink = (r,text) => `<a href="${base}#/g/${r.id}">${esc(text)}</a>`;
  const options = (pairs,val) => pairs.map(([v,l])=>`<option value="${esc(v)}" ${val===v?'selected':''}>${esc(l)}</option>`).join('');
  const field = (label,name,value,type='text',attrs='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
  const select = (label,name,pairs,val)=>`<label>${label}<select name="${name}">${options(pairs,val)}</select></label>`;
  const area = (label,name,v)=>`<label>${label}<textarea name="${name}" rows="4">${esc(v)}</textarea></label>`;
  const form = (body,label) => `<form class="stack">${body}<div><button class="btn pri">${label}</button></div></form>`;
  const date = t => t ? new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16) : '';
  const stamp = t => t ? new Date(t).getTime() : 0;
  let data, tab, id, version=0;

  function assignments() {
    const rows = data.assignments.map(a=>{
      const work = data.work.filter(w=>w.assignment_id===a.id), pending = work.filter(w=>w.pending).length;
      return [a.ready ? `<a href="${base}#/a/${a.id}">${esc(a.title)}</a>` : esc(a.title),
        day(a.settings.opensAt)||'Any time',day(a.settings.closesAt)||'No deadline',work.length,work.length-pending,pending,
        a.waiting.length ? `${esc(a.waiting.join(', '))} <button class="btn sm" data-retry>Retry</button>` : a.linked?'Linked':'No grade column',
        `<a href="#/setup/${a.id}">${a.ready?'Edit':'Set up'}</a>`];
    });
    for (const title of data.extra||[]) rows.push([esc(title),'','','','','','Open in Nexus to set up','']);
    return table(['Assignment','Opens','Closes','Handed in','Graded','To grade','Nexus',''],rows,'Add an activity in Nexus, then open it to set it up.') +
      (data.extra===null?'<p class="note">Nexus did not provide the gradebook list. Only activities already opened here are shown.</p>':'');
  }
  function students() {
    const all = data.students.concat(data.missing.map(name=>({name}))).sort((a,b)=>a.name.localeCompare(b.name));
    return `<p class="note">${esc(data.namesError)}</p>` + table(['Student',...data.assignments.map(a=>a.title)],all.map(u=>[esc(u.name),...data.assignments.map(a=>{
      const w=data.work.find(r=>r.user_id===u.id && r.assignment_id===a.id);
      if (!w) return !u.id ? 'Never opened' : !a.ready?'Awaiting setup':a.started.includes(u.id)?'Started':'Not started';
      return gradeLink(w,w.pending?(w.graded_at?'Handed in again':'Handed in'):a.settings.grading==='complete'?(w.score?'Complete':'Incomplete'):w.score+' / '+w.max);
    })]),'No students yet.');
  }
  function grading() {
    return table(['Student','Assignment','Handed in'],data.work.filter(w=>w.pending).map(w=>[
      gradeLink(w,w.name),esc(data.assignments.find(a=>a.id===w.assignment_id)?.title),day(w.handed_at)
    ]),'Everything handed in has been graded.');
  }
  function feedback() {
    return data.feedback.map(f=>`<article><b>${esc(f.name)}</b> · ${day(f.created_at)} · ${esc(f.page)}
      <p>${esc(f.text)}</p>${f.status==='done'?'Done':`<button class="btn sm" data-done="${f.id}">Mark done</button>`}</article>`).join('') || 'No messages yet.';
  }
  const themeNames = LOOKS.map(l=>[l.id,l.name]);
  function settings(s=data.settings,preset='') {
    const checks = (label,name,choices)=>`<fieldset><legend>${label}</legend>${choices.map(([key,l])=>
      `<label><input type="checkbox" name="${name}" value="${key}" ${s[name].includes(key)?'checked':''}> ${l}</label>`).join('')}</fieldset>`;
    return form(select('Preset','preset',[['','Current settings'],...Object.keys(data.presets).map(k=>[k,k])],preset)+
      field('Course title','title',data.title,'text','required')+select('Default theme','theme',themeNames,s.theme)+
      checks('Available themes','themes',themeNames)+checks('Vocabulary','vocab',['Letters','Song form','Classical form','Phrase and theme','Production'].map(k=>[k,k]))+
      field('Marker suggestions, separated by commas','markerChips',s.markerChips.join(', '))+
      field('Level names, separated by commas','levelNames',s.levelNames.join(', '))+
      select('First example','example',[['demo','Demo track'],['k545','Mozart K. 545']],s.example)+area('Welcome message','welcome',s.welcome),'Save settings');
  }
  function setup(source='',kind) {
    const a=data.assignments.find(a=>a.id===id);
    if (!a) throw Error('Activity unavailable.');
    const copy=data.copy.find(v=>v.id===source), s=copy ? {...copy.settings,opensAt:0,closesAt:0} : a.settings;
    const type = a.kind || kind || 'assignment';
    const choose = a.kind?'':select('Activity','kind',[['assignment','Listening assignment'],['maps','Listening maps']],type);
    if (type==='maps') return form(choose,'Open maps');
    return form(choose+(!a.ready && data.copy.length?select('Start from an assignment in another course you teach','source',
      [['','New assignment'],...data.copy.map(x=>[x.id,x.course+' · '+x.title])],source):'')+
      field('Title','title',copy?.title || a.title,'text','required')+area('Instructions','intro',s.intro)+
      field('Recording link (optional)','link',s.link,'url','placeholder="https://"')+
      '<div class="asgrow">'+field('Opens','opensAt',date(s.opensAt),'datetime-local')+field('Closes','closesAt',date(s.closesAt),'datetime-local')+'</div>'+
      '<div class="asgrow">'+select('Grading','grading',[['points','Points'],['complete','Complete or incomplete']],s.grading)+
      field('Points','points',s.points||10,'number','min="0.01" max="1000" step="0.01" required')+'</div>'+
      select('Class map','classMap',[['none','Private submissions'],['each','Share after handing in'],['published','Comment on an instructor map']],s.classMap),'Save assignment');
  }
  const screens={assignments,students,grading,feedback,settings,setup};
  async function render(message='') {
    const v=++version;
    try {
      const result=await api('dashboard');
      if (version!==v) return;
      data=result;
      [tab,id]=route();
      if (!Object.hasOwn(screens,tab)) tab='assignments';
      main.innerHTML=`<h2>${esc(data.title)}</h2><nav class="asgrow">${nav(tab)}</nav><section class="card stack">
        <h2>${tabs[tab]||'Assignment setup'}</h2><p role="status">${esc(message)}</p><div id="panel">${screens[tab]()}</div></section>`;
    } catch(e) { main.textContent=e.message; }
  }
  const report = e => { main.querySelector('[role=status]').textContent=e.message; };
  main.onchange=e=>{
    const f=e.target.form, key=e.target.name;
    if (key==='preset') $('#panel').innerHTML=settings(data.presets[e.target.value],e.target.value);
    if (key==='source'||key==='kind') $('#panel').innerHTML=setup(f.elements.source?.value,f.elements.kind?.value);
  };
  main.onsubmit=async e=>{
    e.preventDefault();
    const f=new FormData(e.target), x=Object.fromEntries(f);
    const button=e.target.querySelector('button');
    button.disabled=true;
    try {
      if (tab==='settings') {
        await api('saveSettings',{...x,themes:f.getAll('themes'),vocab:f.getAll('vocab'),markerChips:x.markerChips.split(','),levelNames:x.levelNames.split(',')});
        await render('Course settings saved.');
      } else {
        const r=await api('saveActivity',{id,title:x.title,kind:x.kind,source:x.source,settings:{...x,opensAt:stamp(x.opensAt),closesAt:stamp(x.closesAt)}});
        location.assign(base+'#/'+r);
      }
    } catch(err){report(err);} finally {button.disabled=false;}
  };
  main.onclick=async e=>{
    try {
      if (e.target.hasAttribute('data-retry')) await render('Grades delivered: '+await api('retry'));
      if (e.target.dataset.done) { await api('done',e.target.dataset.done); await render(); }
    } catch(err){report(err);}
  };
  addEventListener('hashchange',()=>render());
  render();
}
