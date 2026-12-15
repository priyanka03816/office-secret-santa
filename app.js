
const $ = id => document.getElementById(id);

const config = window.SANTA_CONFIG || {};

const organiserMode =
  new URLSearchParams(location.search).get('organiser') === '1';

const GUEST_TOKEN_KEY = 'santa_guest_token';

let accessToken = '';
let state = null;
let guestMatch = null;

function message(s) {
  $('notice').textContent = s;
}

function ready() {
  return (
    typeof config.url === 'string' &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url) &&
    typeof config.publishableKey === 'string' &&
    config.publishableKey.startsWith('sb_publishable_')
  );
}

async function api(action, fields = {}, auth = false) {
  if (!ready()) {
    throw Error('Website configuration is incomplete. Update config.js.');
  }

  const res = await fetch(
    config.url.replace(/\/$/, '') +
      '/functions/v1/secret-santa-api',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': config.publishableKey,
        ...(auth ? {
          'Authorization': 'Bearer ' + accessToken
        } : {})
      },
      body: JSON.stringify({ action, ...fields })
    }
  );

  let data;

  try {
    data = await res.json();
  } catch {
    throw Error('Server did not return a valid response');
  }

  if (!res.ok) {
    throw Error(data.error || 'Request failed (' + res.status + ')');
  }

  return data;
}

// --------------------------------------------------
// EMPLOYEE LOGIN AND PRIVATE ENVELOPE
// WITH BROWSER KEY VERIFICATION
// --------------------------------------------------

const BROWSER_KEY_DB = 'santa_browser_security';
const BROWSER_KEY_STORE = 'keys';
const BROWSER_KEY_ID = 'employee-browser-key';

function openBrowserKeyDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(BROWSER_KEY_DB, 1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(BROWSER_KEY_STORE)) {
        db.createObjectStore(BROWSER_KEY_STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getBrowserKeyPair() {
  const db = await openBrowserKeyDB();

  try {
    const existing = await new Promise((resolve, reject) => {
      const tx = db.transaction(BROWSER_KEY_STORE, 'readonly');
      const request = tx.objectStore(BROWSER_KEY_STORE)
        .get(BROWSER_KEY_ID);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });

    if (existing?.privateKey && existing?.publicKey) {
      return existing;
    }

    const pair = await crypto.subtle.generateKey(
      {
        name: 'ECDSA',
        namedCurve: 'P-256'
      },
      false,
      ['sign', 'verify']
    );

    await new Promise((resolve, reject) => {
      const tx = db.transaction(BROWSER_KEY_STORE, 'readwrite');

      tx.objectStore(BROWSER_KEY_STORE).put(
        pair,
        BROWSER_KEY_ID
      );

      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    return pair;
  } finally {
    db.close();
  }
}

function bytesToHex(bytes) {
  return Array.from(new Uint8Array(bytes), b =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

async function getBrowserPublicKey(pair) {
  return await crypto.subtle.exportKey('jwk', pair.publicKey);
}

async function verifyEmployeeBrowser(token) {
  const pair = await getBrowserKeyPair();
  const publicKey = await getBrowserPublicKey(pair);

  const challengeData = await api('guest_challenge', {
    token,
    publicKey
  });

  if (!challengeData.challenge) {
    throw Error('Could not start browser verification.');
  }

  const signature = await crypto.subtle.sign(
    {
      name: 'ECDSA',
      hash: 'SHA-256'
    },
    pair.privateKey,
    new TextEncoder().encode(challengeData.challenge)
  );

  return await api('guest_reveal', {
    token,
    signature: bytesToHex(signature)
  });
}

function showGuestLogin() {
  $('guestLogin').classList.remove('hidden');
  $('guestEnvelope').classList.add('hidden');
}

function showGuestEnvelope(name) {
  $('guestLogin').classList.add('hidden');
  $('guestEnvelope').classList.remove('hidden');

  $('welcome').textContent =
    'Merry Christmas, ' + name + '! Your surprise is ready.';

  $('envelope').classList.remove('open');
  $('recipient').textContent = '?';
}

async function revealGuestEnvelope() {
  if (guestMatch) {
    $('recipient').textContent = guestMatch.recipient;
    $('envelope').classList.add('open');
    message('✨ Surprise! Your Christmas mission is revealed! ✨');
    return;
  }

  try {
    const token = localStorage.getItem(GUEST_TOKEN_KEY);

    if (!token) {
      showGuestLogin();
      return;
    }

    message('Verifying your browser and opening your envelope...');

    const data = await verifyEmployeeBrowser(token);

    guestMatch = data;

    $('welcome').textContent =
      'Merry Christmas, ' + data.name + '!';

    $('recipient').textContent = data.recipient;
    $('envelope').classList.add('open');

    message('✨ Surprise! Your Christmas mission is revealed! ✨');

  } catch (e) {
    message(e.message);
  }
}

$('guestLoginButton').onclick = async () => {
  const name = $('guestName').value.trim();
  const email = $('guestEmail').value.trim();

  if (!name || !email) {
    message('Please enter your name and personal email address.');
    return;
  }

  try {
    $('guestLoginButton').disabled = true;
    message('Setting up browser security and checking your details...');

    const pair = await getBrowserKeyPair();
    const publicKey = await getBrowserPublicKey(pair);

    const data = await api('guest_login', {
      name,
      email,
      publicKey
    });

    localStorage.setItem(GUEST_TOKEN_KEY, data.token);

    guestMatch = null;

    showGuestEnvelope(data.name);

    message('Your details are registered! Click the envelope to reveal your recipient.');

  } catch (e) {
    message(e.message);
  } finally {
    $('guestLoginButton').disabled = false;
  }
};

$('envelope').addEventListener('click', revealGuestEnvelope);

$('envelope').addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    revealGuestEnvelope();
  }
});

// --------------------------------------------------
// EMPLOYEE COMMON LINK / ORGANISER PAGE
// --------------------------------------------------

if (organiserMode) {
  $('organiser').classList.remove('hidden');
} else {
  $('guest').classList.remove('hidden');

  // Returning employee: use the saved browser token and browser key.
  try {
    const savedToken = localStorage.getItem(GUEST_TOKEN_KEY);

    if (savedToken) {
      showGuestEnvelope('Welcome back');

      // Verify browser access without exposing the recipient yet.
      verifyEmployeeBrowser(savedToken)
        .then(data => {
          guestMatch = data;
          $('welcome').textContent =
            'Welcome back, ' + data.name + '! Click your envelope to reveal your recipient.';
        })
        .catch(e => {
          if (
            e.message.toLowerCase().includes('saved access has expired') ||
            e.message.toLowerCase().includes('invalid access')
          ) {
            localStorage.removeItem(GUEST_TOKEN_KEY);
            guestMatch = null;
            showGuestLogin();
            message('Please enter your name and email address again.');
          } else {
            // Keep the token if browser verification fails or the draw is not ready.
            // Do not make the employee register again automatically.
            message(e.message);
          }
        });
    } else {
      showGuestLogin();
    }
  } catch {
    showGuestLogin();
    message('Browser storage is unavailable. Please enable browser storage to remember your login.');
  }
}

// --------------------------------------------------
// ORGANISER LOGIN
// --------------------------------------------------

async function login() {
  if (!ready()) {
    throw Error('Please configure config.js first.');
  }

  const r = await fetch(
    config.url.replace(/\/$/, '') +
      '/auth/v1/token?grant_type=password',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': config.publishableKey
      },
      body: JSON.stringify({
        email: $('email').value.trim(),
        password: $('password').value
      })
    }
  );

  const d = await r.json();

  if (!r.ok || !d.access_token) {
    throw Error(
      d.error_description ||
      d.msg ||
      'Sign in failed'
    );
  }

  accessToken = d.access_token;
  $('password').value = '';

  await refresh();

  $('login').classList.add('hidden');
  $('admin').classList.remove('hidden');
}

// --------------------------------------------------
// FORGOT ORGANISER PASSWORD
// --------------------------------------------------

$('forgotPassword').onclick = async () => {
  try {
    if (!ready()) {
      throw Error('Please configure config.js first.');
    }

    const email = $('email').value.trim();

    if (!email) {
      message('Please enter your organiser email address first.');
      $('email').focus();
      return;
    }

    if (!window.supabase) {
      throw Error('Password recovery service could not load. Please refresh the page.');
    }

    const client = window.supabase.createClient(
      config.url,
      config.publishableKey,
      {
        auth: {
          flowType: 'pkce'
        }
      }
    );

    $('forgotPassword').disabled = true;
    message('Sending password recovery email...');

    const { error } =
      await client.auth.resetPasswordForEmail(
        email,
        {
          redirectTo: location.origin + '/reset.html'
        }
      );

    if (error) throw error;

    message(
      'If an account exists for this email, a password recovery email has been sent. Please check your inbox and spam folder. Open the recovery link in this same browser.'
    );

  } catch (e) {
    message('Password recovery error: ' + e.message);
  } finally {
    $('forgotPassword').disabled = false;
  }
};

// --------------------------------------------------
// ORGANISER SIGN IN / SIGN OUT
// --------------------------------------------------

$('signIn').onclick = async () => {
  try {
    await login();
    message('Signed in as organiser');
  } catch (e) {
    message(e.message);
  }
};

$('signOut').onclick = () => {
  accessToken = '';
  state = null;

  $('admin').classList.add('hidden');
  $('login').classList.remove('hidden');
  $('results').replaceChildren();
  $('links').replaceChildren();

  message('Signed out');
};

// --------------------------------------------------
// REFRESH ORGANISER DASHBOARD
// --------------------------------------------------

async function refresh() {
  state = await api('state', {}, true);

  const sel = $('person');
  const old = sel.value;

  sel.replaceChildren();

  for (const p of state.people) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = p.employee_name;
    sel.append(o);
  }

  if (state.people.some(p => p.id === old)) {
    sel.value = old;
  }

  checks();

  $('names').disabled = state.people.length > 0;
  $('addPeople').disabled = state.people.length > 0;

  // --------------------------------------------------
  // EMPLOYEE LINK ACTIVITY
  // --------------------------------------------------

  let activityPanel = $('employeeActivity');

  if (!activityPanel) {
    activityPanel = document.createElement('section');
    activityPanel.id = 'employeeActivity';
    activityPanel.style.marginTop = '25px';
    activityPanel.style.padding = '15px';
    activityPanel.style.border = '1px solid #ccc';
    activityPanel.style.borderRadius = '10px';

    $('admin').appendChild(activityPanel);
  }

  activityPanel.replaceChildren();

  const heading = document.createElement('h2');
  heading.textContent = 'Employee Link Activity';
  activityPanel.appendChild(heading);

  const registeredCount = state.people.filter(
    p => p.registered_at
  ).length;

  const summary = document.createElement('p');
  summary.textContent =
    'Registered: ' + registeredCount +
    ' / ' + state.people.length +
    ' employees';

  activityPanel.appendChild(summary);

  const table = document.createElement('table');
  table.style.width = '100%';
  table.style.borderCollapse = 'collapse';

  const headers = [
    'Employee',
    'Email',
    'Registration',
    'Last Seen'
  ];

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');

  headers.forEach(label => {
    const th = document.createElement('th');
    th.textContent = label;
    th.style.padding = '8px';
    th.style.textAlign = 'left';
    th.style.borderBottom = '1px solid #ccc';
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');

  function formatActivityDate(value) {
    if (!value) return '—';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '—';

    return date.toLocaleString();
  }

  for (const p of state.people) {
    const row = document.createElement('tr');

    const values = [
      p.employee_name || '—',
      p.employee_email || '—',
      p.registered_at
        ? 'Registered'
        : 'Not registered',
      formatActivityDate(p.last_seen_at)
    ];

    values.forEach(value => {
      const td = document.createElement('td');
      td.textContent = value;
      td.style.padding = '8px';
      td.style.borderBottom = '1px solid #eee';
      row.appendChild(td);
    });

    tbody.appendChild(row);
  }

  table.appendChild(tbody);
  activityPanel.appendChild(table);

  // --------------------------------------------------
  // SECRET SANTA DRAW RESULTS
  // --------------------------------------------------

  const results = $('results');
  results.replaceChildren();

  if (!state.matches.length) {
    results.textContent = 'No matches generated yet.';
  } else {
    for (const m of state.matches) {
      const p = state.people.find(
        p => p.id === m.employee_id
      );

      const r = state.people.find(
        p => p.id === m.assigned_employee_id
      );

      const line = document.createElement('p');

      line.textContent =
        (p?.employee_name || '?') +
        ' → ' +
        (r?.employee_name || '?');

      results.append(line);
    }
  }
}

// --------------------------------------------------
// EMPLOYEE RESTRICTIONS
// --------------------------------------------------

function checks() {
  const box = $('checks');
  box.replaceChildren();

  if (!state) return;

  const id = $('person').value;

  const savedRestrictions = state.restrictions.filter(
    r => r.employee_id === id
  );

  const savedIds = new Set(
    savedRestrictions.map(r => r.excluded_employee_id)
  );

  for (const p of state.people.filter(p => p.id !== id)) {
    const label = document.createElement('label');
    const check = document.createElement('input');

    check.type = 'checkbox';
    check.value = p.id;
    check.checked = savedIds.has(p.id);

    label.append(
      check,
      document.createTextNode(' ' + p.employee_name)
    );

    box.append(label);
  }

  const count = document.createElement('p');
  count.id = 'restrictionCount';
  count.textContent =
    'Saved restrictions: ' + savedIds.size +
    ' | Total loaded: ' + state.restrictions.length +
    ' | Selected employee ID: ' + id;
  box.append(count);
}

$('person').onchange = checks;

// --------------------------------------------------
// ADD EMPLOYEE NAMES ONLY
// --------------------------------------------------

$('addPeople').onclick = async () => {
  try {
    const names = $('names').value
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);

    if (names.length < 2) {
      message('Please enter at least two employee names.');
      return;
    }

    if (!confirm(
      'Add ' + names.length +
      ' employee names? Employees will enter their own email addresses using the common link.'
    )) {
      return;
    }

    const data = await api(
      'add_people',
      { names },
      true
    );

    await refresh();

    $('links').textContent =
      'Employee names saved. Share the same website link with everyone. No individual invitation links are required.';

    message(
      data.message || 'Employee names added successfully.'
    );

  } catch (e) {
    message(e.message);
  }
};

// --------------------------------------------------
// SAVE RESTRICTIONS
// --------------------------------------------------

$('saveRestrictions').onclick = async () => {
  try {
    const employeeId = $('person').value;

    const selectedIds = [
      ...$('checks').querySelectorAll('input:checked')
    ].map(c => c.value);

    message('Saving ' + selectedIds.length + ' restrictions...');

    const data = await api(
      'set_restrictions',
      {
        employee_id: employeeId,
        excluded_ids: selectedIds
      },
      true
    );

    await refresh();

    const selected = data.selected ?? selectedIds.length;
    const saved = data.saved ?? selected;

    if (selected !== saved) {
      message(
        'Warning: selected ' + selected +
        ' restrictions, but only ' + saved + ' were saved.'
      );
      return;
    }

    message(
      'Successfully saved and verified ' +
      saved + ' restrictions.'
    );

  } catch (e) {
    message(e.message);
  }
};

// --------------------------------------------------
// GENERATE DRAW
// --------------------------------------------------

$('draw').onclick = async () => {
  try {
    if (!confirm('Generate the Secret Santa matches now?')) {
      return;
    }

    await api('draw', {}, true);
    await refresh();

    message('Draw created successfully!');

  } catch (e) {
    message(e.message);
  }
};

// --------------------------------------------------
// RESET MATCHES ONLY
// --------------------------------------------------

$('reset').onclick = async () => {
  if (!confirm(
    'Clear all matches? Employees will keep their registered details, but their recipient may change after a new draw.'
  )) {
    return;
  }

  try {
    await api('reset_draw', {}, true);
    await refresh();

    message('Matches cleared');

  } catch (e) {
    message(e.message);
  }
};

// --------------------------------------------------
// ORGANISER-ONLY DELETE ENTIRE EVENT
// --------------------------------------------------

const resetEventButton = document.createElement('button');

resetEventButton.type = 'button';
resetEventButton.textContent = '🗑️ Delete Entire Test Event';
resetEventButton.style.backgroundColor = '#8B0000';

resetEventButton.onclick = async () => {
  const confirmation = prompt(
    'WARNING: This permanently deletes all employees, registered emails, restrictions, matches and access tokens.\n\nType DELETE MY ENTIRE SECRET SANTA EVENT to confirm:'
  );

  if (confirmation !== 'DELETE MY ENTIRE SECRET SANTA EVENT') {
    message('Event deletion cancelled.');
    return;
  }

  try {
    await api(
      'reset_event',
      { confirm: confirmation },
      true
    );

    $('links').replaceChildren();
    $('names').value = '';

    await refresh();

    message('Event deleted successfully!');

  } catch (error) {
    message('Error: ' + error.message);
  }
};

$('admin').appendChild(resetEventButton);

const $ = id => document.getElementById(id);

const config = window.SANTA_CONFIG || {};

const organiserMode =
  new URLSearchParams(location.search).get('organiser') === '1';

const GUEST_TOKEN_KEY = 'santa_guest_token';

let accessToken = '';
let state = null;
let guestMatch = null;

function message(s) {
  $('notice').textContent = s;
}

function ready() {
  return (
    typeof config.url === 'string' &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url) &&
    typeof config.publishableKey === 'string' &&
    config.publishableKey.startsWith('sb_publishable_')
  );
}

async function api(action, fields = {}, auth = false) {
  if (!ready()) {
    throw Error('Website configuration is incomplete. Update config.js.');
  }

  const res = await fetch(
    config.url.replace(/\/$/, '') +
      '/functions/v1/secret-santa-api',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': config.publishableKey,
        ...(auth ? {
          'Authorization': 'Bearer ' + accessToken
        } : {})
      },
      body: JSON.stringify({ action, ...fields })
    }
  );

  let data;

  try {
    data = await res.json();
  } catch {
    throw Error('Server did not return a valid response');
  }

  if (!res.ok) {
    throw Error(data.error || 'Request failed (' + res.status + ')');
  }

  return data;
}

// --------------------------------------------------
// EMPLOYEE LOGIN AND PRIVATE ENVELOPE
// --------------------------------------------------

function showGuestLogin() {
  $('guestLogin').classList.remove('hidden');
  $('guestEnvelope').classList.add('hidden');
}

function showGuestEnvelope(name) {
  $('guestLogin').classList.add('hidden');
  $('guestEnvelope').classList.remove('hidden');

  $('welcome').textContent =
    'Merry Christmas, ' + name + '! Your surprise is ready.';

  $('envelope').classList.remove('open');
  $('recipient').textContent = '?';
}

async function revealGuestEnvelope() {
  if (guestMatch) {
    $('recipient').textContent = guestMatch.recipient;
    $('envelope').classList.add('open');
    message('✨ Surprise! Your Christmas mission is revealed! ✨');
    return;
  }

  try {
    const token = localStorage.getItem(GUEST_TOKEN_KEY);

    if (!token) {
      showGuestLogin();
      return;
    }

    message('Opening your Secret Santa envelope...');

    const data = await api('guest_reveal', { token });

    guestMatch = data;

    $('welcome').textContent =
      'Merry Christmas, ' + data.name + '!';

    $('recipient').textContent = data.recipient;
    $('envelope').classList.add('open');

    message('✨ Surprise! Your Christmas mission is revealed! ✨');

  } catch (e) {
    if (
      e.message.toLowerCase().includes('saved access has expired') ||
      e.message.toLowerCase().includes('invalid access')
    ) {
      localStorage.removeItem(GUEST_TOKEN_KEY);
      guestMatch = null;
      showGuestLogin();

      message('Your saved access has expired. Please enter your name and email again.');
      return;
    }

    message(e.message);
  }
}

$('guestLoginButton').onclick = async () => {
  const name = $('guestName').value.trim();
  const email = $('guestEmail').value.trim();

  if (!name || !email) {
    message('Please enter your name and personal email address.');
    return;
  }

  try {
    $('guestLoginButton').disabled = true;
    message('Checking your employee details...');

    const data = await api('guest_login', {
      name,
      email
    });

    // Save the private access token in this browser.
    localStorage.setItem(GUEST_TOKEN_KEY, data.token);

    guestMatch = null;

    showGuestEnvelope(data.name);

    message('Your details are registered! Click the envelope to reveal your recipient.');

  } catch (e) {
    message(e.message);
  } finally {
    $('guestLoginButton').disabled = false;
  }
};

$('envelope').addEventListener('click', revealGuestEnvelope);

$('envelope').addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    revealGuestEnvelope();
  }
});

// --------------------------------------------------
// EMPLOYEE COMMON LINK / ORGANISER PAGE
// --------------------------------------------------

if (organiserMode) {
  $('organiser').classList.remove('hidden');
} else {
  $('guest').classList.remove('hidden');

  // Returning employee: use the saved browser token.
  try {
    const savedToken = localStorage.getItem(GUEST_TOKEN_KEY);

    if (savedToken) {
      showGuestEnvelope('Welcome back');

      // Verify the saved token without exposing the recipient yet.
      api('guest_reveal', { token: savedToken })
        .then(data => {
          guestMatch = data;
          $('welcome').textContent =
            'Welcome back, ' + data.name + '! Click your envelope to reveal your recipient.';
        })
        .catch(e => {
          if (
            e.message.toLowerCase().includes('saved access has expired') ||
            e.message.toLowerCase().includes('invalid access')
          ) {
            localStorage.removeItem(GUEST_TOKEN_KEY);
            guestMatch = null;
            showGuestLogin();
            message('Please enter your name and email address again.');
          } else {
            // A draw may not have been generated yet.
            // Keep the saved token so the employee can try again later.
            message(e.message);
          }
        });
    } else {
      showGuestLogin();
    }
  } catch {
    showGuestLogin();
    message('Browser storage is unavailable. Please enable local storage to remember your login.');
  }
}

// --------------------------------------------------
// ORGANISER LOGIN
// --------------------------------------------------

async function login() {
  if (!ready()) {
    throw Error('Please configure config.js first.');
  }

  const r = await fetch(
    config.url.replace(/\/$/, '') +
      '/auth/v1/token?grant_type=password',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': config.publishableKey
      },
      body: JSON.stringify({
        email: $('email').value.trim(),
        password: $('password').value
      })
    }
  );

  const d = await r.json();

  if (!r.ok || !d.access_token) {
    throw Error(
      d.error_description ||
      d.msg ||
      'Sign in failed'
    );
  }

  accessToken = d.access_token;
  $('password').value = '';

  await refresh();

  $('login').classList.add('hidden');
  $('admin').classList.remove('hidden');
}

// --------------------------------------------------
// FORGOT ORGANISER PASSWORD
// --------------------------------------------------

$('forgotPassword').onclick = async () => {
  try {
    if (!ready()) {
      throw Error('Please configure config.js first.');
    }

    const email = $('email').value.trim();

    if (!email) {
      message('Please enter your organiser email address first.');
      $('email').focus();
      return;
    }

    if (!window.supabase) {
      throw Error('Password recovery service could not load. Please refresh the page.');
    }

    const client = window.supabase.createClient(
      config.url,
      config.publishableKey,
      {
        auth: {
          flowType: 'pkce'
        }
      }
    );

    $('forgotPassword').disabled = true;
    message('Sending password recovery email...');

    const { error } =
      await client.auth.resetPasswordForEmail(
        email,
        {
          redirectTo: location.origin + '/reset.html'
        }
      );

    if (error) throw error;

    message(
      'If an account exists for this email, a password recovery email has been sent. Please check your inbox and spam folder. Open the recovery link in this same browser.'
    );

  } catch (e) {
    message('Password recovery error: ' + e.message);
  } finally {
    $('forgotPassword').disabled = false;
  }
};

// --------------------------------------------------
// ORGANISER SIGN IN / SIGN OUT
// --------------------------------------------------

$('signIn').onclick = async () => {
  try {
    await login();
    message('Signed in as organiser');
  } catch (e) {
    message(e.message);
  }
};

$('signOut').onclick = () => {
  accessToken = '';
  state = null;

  $('admin').classList.add('hidden');
  $('login').classList.remove('hidden');
  $('results').replaceChildren();
  $('links').replaceChildren();

  message('Signed out');
};


// --------------------------------------------------
// REFRESH ORGANISER DASHBOARD
// --------------------------------------------------

async function refresh() {
  state = await api('state', {}, true);

  const sel = $('person');
  const old = sel.value;

  sel.replaceChildren();

  for (const p of state.people) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = p.employee_name;
    sel.append(o);
  }

  if (state.people.some(p => p.id === old)) {
    sel.value = old;
  }

  checks();

  $('names').disabled = state.people.length > 0;
  $('addPeople').disabled = state.people.length > 0;

  // --------------------------------------------------
  // EMPLOYEE LINK ACTIVITY
  // --------------------------------------------------

  let activityPanel = $('employeeActivity');

  if (!activityPanel) {
    activityPanel = document.createElement('section');
    activityPanel.id = 'employeeActivity';
    activityPanel.style.marginTop = '25px';
    activityPanel.style.padding = '15px';
    activityPanel.style.border = '1px solid #ccc';
    activityPanel.style.borderRadius = '10px';

    $('admin').appendChild(activityPanel);
  }

  activityPanel.replaceChildren();

  const heading = document.createElement('h2');
  heading.textContent = 'Employee Link Activity';
  activityPanel.appendChild(heading);

  const registeredCount = state.people.filter(
    p => p.registered_at
  ).length;

  const summary = document.createElement('p');
  summary.textContent =
    'Registered: ' + registeredCount +
    ' / ' + state.people.length +
    ' employees';

  activityPanel.appendChild(summary);

  const table = document.createElement('table');
  table.style.width = '100%';
  table.style.borderCollapse = 'collapse';

  const headers = [
    'Employee',
    'Email',
    'Registration',
    'Last Seen'
  ];

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');

  headers.forEach(label => {
    const th = document.createElement('th');
    th.textContent = label;
    th.style.padding = '8px';
    th.style.textAlign = 'left';
    th.style.borderBottom = '1px solid #ccc';
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');

  function formatActivityDate(value) {
    if (!value) return '—';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '—';

    return date.toLocaleString();
  }

  for (const p of state.people) {
    const row = document.createElement('tr');

    const values = [
      p.employee_name || '—',
      p.employee_email || '—',
      p.registered_at
        ? 'Registered'
        : 'Not registered',
      formatActivityDate(p.last_seen_at)
    ];

    values.forEach(value => {
      const td = document.createElement('td');
      td.textContent = value;
      td.style.padding = '8px';
      td.style.borderBottom = '1px solid #eee';
      row.appendChild(td);
    });

    tbody.appendChild(row);
  }

  table.appendChild(tbody);
  activityPanel.appendChild(table);

  // --------------------------------------------------
  // SECRET SANTA DRAW RESULTS
  // --------------------------------------------------

  const results = $('results');
  results.replaceChildren();

  if (!state.matches.length) {
    results.textContent = 'No matches generated yet.';
  } else {
    for (const m of state.matches) {
      const p = state.people.find(
        p => p.id === m.employee_id
      );

      const r = state.people.find(
        p => p.id === m.assigned_employee_id
      );

      const line = document.createElement('p');

      line.textContent =
        (p?.employee_name || '?') +
        ' → ' +
        (r?.employee_name || '?');

      results.append(line);
    }
  }
}


// --------------------------------------------------
// EMPLOYEE RESTRICTIONS
// --------------------------------------------------

function checks() {
  const box = $('checks');
  box.replaceChildren();

  if (!state) return;

  const id = $('person').value;

  const savedRestrictions = state.restrictions.filter(
    r => r.employee_id === id
  );

  const savedIds = new Set(
    savedRestrictions.map(r => r.excluded_employee_id)
  );

  for (const p of state.people.filter(p => p.id !== id)) {
    const label = document.createElement('label');
    const check = document.createElement('input');

    check.type = 'checkbox';
    check.value = p.id;
    check.checked = savedIds.has(p.id);

    label.append(
      check,
      document.createTextNode(' ' + p.employee_name)
    );

    box.append(label);
  }

  const count = document.createElement('p');
  count.id = 'restrictionCount';
 count.textContent =
  'Saved restrictions: ' + savedIds.size +
  ' | Total loaded: ' + state.restrictions.length +
  ' | Selected employee ID: ' + id;
  box.append(count);
}

$('person').onchange = checks;

// --------------------------------------------------
// ADD EMPLOYEE NAMES ONLY
// --------------------------------------------------

$('addPeople').onclick = async () => {
  try {
    const names = $('names').value
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);

    if (names.length < 2) {
      message('Please enter at least two employee names.');
      return;
    }

    if (!confirm(
      'Add ' + names.length +
      ' employee names? Employees will enter their own email addresses using the common link.'
    )) {
      return;
    }

    const data = await api(
      'add_people',
      { names },
      true
    );

    await refresh();

    $('links').textContent =
      'Employee names saved. Share the same website link with everyone. No individual invitation links are required.';

    message(
      data.message || 'Employee names added successfully.'
    );

  } catch (e) {
    message(e.message);
  }
};

// --------------------------------------------------
// SAVE RESTRICTIONS
// --------------------------------------------------

$('saveRestrictions').onclick = async () => {
  try {
    const employeeId = $('person').value;

    const selectedIds = [
      ...$('checks').querySelectorAll('input:checked')
    ].map(c => c.value);

    message('Saving ' + selectedIds.length + ' restrictions...');

    const data = await api(
      'set_restrictions',
      {
        employee_id: employeeId,
        excluded_ids: selectedIds
      },
      true
    );

    await refresh();

    const selected = data.selected ?? selectedIds.length;
    const saved = data.saved ?? selected;

    if (selected !== saved) {
      message(
        'Warning: selected ' + selected +
        ' restrictions, but only ' + saved + ' were saved.'
      );
      return;
    }

    message(
      'Successfully saved and verified ' +
      saved + ' restrictions.'
    );

  } catch (e) {
    message(e.message);
  }
};
// --------------------------------------------------
// GENERATE DRAW
// --------------------------------------------------

$('draw').onclick = async () => {
  try {
    if (!confirm('Generate the Secret Santa matches now?')) {
      return;
    }

    await api('draw', {}, true);
    await refresh();

    message('Draw created successfully!');

  } catch (e) {
    message(e.message);
  }
};

// --------------------------------------------------
// RESET MATCHES ONLY
// --------------------------------------------------

$('reset').onclick = async () => {
  if (!confirm(
    'Clear all matches? Employees will keep their registered details, but their recipient may change after a new draw.'
  )) {
    return;
  }

  try {
    await api('reset_draw', {}, true);
    await refresh();

    message('Matches cleared');

  } catch (e) {
    message(e.message);
  }
};

// --------------------------------------------------
// ORGANISER-ONLY DELETE ENTIRE EVENT
// --------------------------------------------------

const resetEventButton = document.createElement('button');

resetEventButton.type = 'button';
resetEventButton.textContent = '🗑️ Delete Entire Test Event';
resetEventButton.style.backgroundColor = '#8B0000';

resetEventButton.onclick = async () => {
  const confirmation = prompt(
    'WARNING: This permanently deletes all employees, registered emails, restrictions, matches and access tokens.\n\nType DELETE MY ENTIRE SECRET SANTA EVENT to confirm:'
  );

  if (confirmation !== 'DELETE MY ENTIRE SECRET SANTA EVENT') {
    message('Event deletion cancelled.');
    return;
  }

  try {
    await api(
      'reset_event',
      { confirm: confirmation },
      true
    );

    $('links').replaceChildren();
    $('names').value = '';

    await refresh();

    message('Event deleted successfully!');

  } catch (error) {
    message('Error: ' + error.message);
  }
};

$('admin').appendChild(resetEventButton);
