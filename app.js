
const $=id=>document.getElementById(id),
config=window.SANTA_CONFIG||{},
invite=new URLSearchParams(location.search).get('invite');

let accessToken='',state=null;

function message(s){
  $('notice').textContent=s;
}

function ready(){
  return /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url)&&
    config.publishableKey.startsWith('sb_publishable_');
}

async function api(action,fields={},auth=false){
  if(!ready())throw Error('Website configuration is incomplete. Update config.js.');

  const res=await fetch(
    config.url.replace(/\/$/,'')+'/functions/v1/secret-santa-api',
    {
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'apikey':config.publishableKey,
        ...(auth?{'Authorization':'Bearer '+accessToken}:{})
      },
      body:JSON.stringify({action,...fields})
    }
  );

  let data;
  try{
    data=await res.json();
  }catch{
    throw Error('Server did not return a valid response');
  }

  if(!res.ok)throw Error(data.error||'Request failed ('+res.status+')');

  return data;
}

async function login(){
  if(!ready())throw Error('Please configure config.js first.');

  const r=await fetch(
    config.url.replace(/\/$/,'')+'/auth/v1/token?grant_type=password',
    {
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'apikey':config.publishableKey
      },
      body:JSON.stringify({
        email:$('email').value.trim(),
        password:$('password').value
      })
    }
  );

  const d=await r.json();

  if(!r.ok||!d.access_token)
    throw Error(d.error_description||d.msg||'Sign in failed');

  accessToken=d.access_token;
  $('password').value='';

  await refresh();

  $('login').classList.add('hidden');
  $('admin').classList.remove('hidden');
}

// FORGOT PASSWORD FUNCTION
$('forgotPassword').onclick=async()=>{
  try{
    if(!ready())
      throw Error('Please configure config.js first.');

    const email=$('email').value.trim();

    if(!email){
      message('Please enter your organiser email address first.');
      $('email').focus();
      return;
    }

    if(!window.supabase)
      throw Error('Password recovery service could not load. Please refresh the page.');

    const client=window.supabase.createClient(
      config.url,
      config.publishableKey,
      {
        auth:{
          flowType:'pkce'
        }
      }
    );

    $('forgotPassword').disabled=true;
    message('Sending password recovery email...');

    const {error}=await client.auth.resetPasswordForEmail(
      email,
      {
        redirectTo:location.origin+'/reset.html'
      }
    );

    if(error)throw error;

    message('If an account exists for this email, a password recovery email has been sent. Please check your inbox and spam folder. Open the recovery link in this same browser.');

  }catch(e){
    message('Password recovery error: '+e.message);
  }finally{
    $('forgotPassword').disabled=false;
  }
};

if(invite){
  $('guest').classList.remove('hidden');

  let opened=false;

  async function reveal(){
    if(opened)return;

    try{
      const d=await api('reveal',{token:invite});

      $('welcome').textContent='Merry Christmas, '+d.name+'!';
      $('recipient').textContent=d.recipient;
      $('envelope').classList.add('open');

      opened=true;
      message('✨ Surprise! Your Christmas mission is revealed! ✨');

    }catch(e){
      message(e.message);
    }
  }

  $('envelope').addEventListener('click',reveal);

  $('envelope').addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      reveal();
    }
  });

}else{
  $('organiser').classList.remove('hidden');
}

$('signIn').onclick=async()=>{
  try{
    await login();
    message('Signed in as organiser');
  }catch(e){
    message(e.message);
  }
};

$('signOut').onclick=()=>{
  accessToken='';
  state=null;

  $('admin').classList.add('hidden');
  $('login').classList.remove('hidden');
  $('results').replaceChildren();
  $('links').replaceChildren();

  message('Signed out');
};

async function refresh(){
  state=await api('state',{},true);

  const sel=$('person');
  const old=sel.value;

  sel.replaceChildren();

  for(const p of state.people){
    let o=document.createElement('option');
    o.value=p.id;
    o.textContent=p.employee_name;
    sel.append(o);
  }

  if(state.people.some(p=>p.id===old))
    sel.value=old;

  checks();

  $('names').disabled=state.people.length>0;
  $('addPeople').disabled=state.people.length>0;

  const results=$('results');
  results.replaceChildren();

  if(!state.matches.length){
    results.textContent='No matches generated yet.';
  }else{
    for(const m of state.matches){
      const p=state.people.find(p=>p.id===m.employee_id);
      const r=state.people.find(p=>p.id===m.assigned_employee_id);
      const line=document.createElement('p');

      line.textContent=
        (p?.employee_name||'?')+' → '+(r?.employee_name||'?');

      results.append(line);
    }
  }
}

function checks(){
  const box=$('checks');
  box.replaceChildren();

  if(!state)return;

  const id=$('person').value;

  for(const p of state.people.filter(p=>p.id!==id)){
    const label=document.createElement('label');
    const check=document.createElement('input');

    check.type='checkbox';
    check.value=p.id;

    check.checked=state.restrictions.some(
      r=>r.employee_id===id&&r.excluded_employee_id===p.id
    );

    label.append(check,document.createTextNode(' '+p.employee_name));
    box.append(label);
  }
}

$('person').onchange=checks;

$('addPeople').onclick=async()=>{
  try{
    const names=$('names').value.split(/\r?\n/)
      .map(s=>s.trim())
      .filter(Boolean);

    if(!confirm(
      'Create '+names.length+
      ' employees? Invitation links are shown ONLY ONCE. Save them immediately.'
    ))return;

    const d=await api('add_people',{names},true);

    const links=$('links');
    links.replaceChildren();

    for(const item of d.invitations){
      const row=document.createElement('p');
      const label=document.createElement('strong');
      const a=document.createElement('a');
      const copy=document.createElement('button');

      const link=location.href.split('?')[0]+'?invite='+
        encodeURIComponent(item.token);

      label.textContent=item.name+': ';
      a.href=link;
      a.textContent='Open invitation';
      a.target='_blank';
      a.rel='noreferrer';

      copy.textContent='Copy link';

      copy.onclick=async()=>{
        try{
          await navigator.clipboard.writeText(link);
          message('Copied '+item.name+' invitation');
        }catch{
          message('Please copy the link manually');
        }
      };

      row.append(label,a,copy);
      links.append(row);
    }

    await refresh();

    message('Employees added successfully. Invitation links are saved and can be retrieved by the organiser.');

  }catch(e){
    message(e.message);
  }
};

$('saveRestrictions').onclick=async()=>{
  try{
    await api(
      'set_restrictions',
      {
        employee_id:$('person').value,
        excluded_ids:[
          ...$('checks').querySelectorAll('input:checked')
        ].map(c=>c.value)
      },
      true
    );

    await refresh();
    message('Restrictions saved');

  }catch(e){
    message(e.message);
  }
};

$('draw').onclick=async()=>{
  try{
    await api('draw',{},true);
    await refresh();
    message('Draw created!');

  }catch(e){
    message(e.message);
  }
};

$('reset').onclick=async()=>{
  if(!confirm(
    'Clear all matches? Existing invitation links remain valid but recipients may change after a new draw.'
  ))return;

  try{
    await api('reset_draw',{},true);
    await refresh();
    message('Matches cleared');

  }catch(e){
    message(e.message);
  }
};
// ORGANISER-ONLY TEST EVENT RESET BUTTON

const resetEventButton = document.createElement('button');

resetEventButton.type = 'button';
resetEventButton.textContent = '🗑️ Delete Entire Test Event';
resetEventButton.style.backgroundColor = '#8B0000';

resetEventButton.onclick = async () => {
  const confirmation = prompt(
    'WARNING: This permanently deletes all employees, restrictions, matches and invitation links.\n\nType DELETE MY ENTIRE SECRET SANTA EVENT to confirm:'
  );

  if (confirmation !== 'DELETE MY ENTIRE SECRET SANTA EVENT') {
    message('Event deletion cancelled.');
    return;
  }

  try {
    await api('reset_event', {
      confirm: confirmation
    }, true);

    $('links').replaceChildren();
    $('names').value = '';

    await refresh();

    message('✅ Test event deleted successfully!');

  } catch (error) {
    message('Error: ' + error.message);
  }
};

$('admin').appendChild(resetEventButton);

// VIEW SAVED INVITATION LINKS BUTTON

const savedLinksButton = document.createElement('button');

savedLinksButton.type = 'button';
savedLinksButton.textContent = '🎟️ View Saved Invitation Links';

savedLinksButton.onclick = async () => {
  try {
    savedLinksButton.disabled = true;
    message('Loading saved invitation links...');

    const data = await api('get_invitations', {}, true);

    const links = $('links');
    links.replaceChildren();

    for (const item of data.invitations) {
      const row = document.createElement('p');
      const label = document.createElement('strong');
      const copy = document.createElement('button');

      label.textContent = item.name + ': ';

      if (!item.token) {
        row.append(label, document.createTextNode(
          'Invitation link unavailable'
        ));
        links.append(row);
        continue;
      }

      const link = location.href.split('?')[0] +
        '?invite=' + encodeURIComponent(item.token);

      const a = document.createElement('a');
      a.href = link;
      a.textContent = 'Open invitation';
      a.target = '_blank';
      a.rel = 'noreferrer';

      copy.textContent = 'Copy link';

      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(link);
          message('Copied ' + item.name + ' invitation link');
        } catch {
          message('Please copy the invitation link manually');
        }
      };

      row.append(label, a, copy);
      links.append(row);
    }

    message('Saved invitation links loaded successfully.');

  } catch (e) {
    message('Could not load saved links: ' + e.message);
  } finally {
    savedLinksButton.disabled = false;
  }
};

$('admin').appendChild(savedLinksButton);
