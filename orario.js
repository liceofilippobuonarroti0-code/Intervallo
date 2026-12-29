'use strict';
(() => {
  const SOURCE = 'https://orario.p8zqv9a.pp.ua';
  const API_DEFAULT = 'https://orario-api.p8zqv9a.pp.ua';
  const cfg = window.INTERVALLO_CONFIG || {};
  const DAYS = ['lun','mar','mer','gio','ven','sab'];
  const DAY_NAMES = {lun:'Lunedì',mar:'Martedì',mer:'Mercoledì',gio:'Giovedì',ven:'Venerdì',sab:'Sabato',dom:'Domenica'};
  const LABELS = {classe:'Classi',prof:'Docenti',aula:'Aule',materia:'Materie'};
  // Sigle presenti nell'elenco pubblico delle materie del servizio sorgente.
  const SUBJECTS = ['CONVFR','CONVING','CONVSPA','DIS','DISLAB','FIL','FIS','FISLAB','FRA','INF','ING','IRC','ITA','LAT','MAT','SCI','SCILAB','SMS','SPA','STA','STG','STO'];
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const arrow = '<svg class="arrow-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';
  const clock = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>';
  const searchIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg>';
  const cache = new Map();
  let controller;
  let generation = 0;
  let root;
  let state;
  const owns = (object,key) => Object.prototype.hasOwnProperty.call(object,key);
  const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = value => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const keyOf = value => String(value || '').toLocaleLowerCase('it').trim();
  const dayKey = value => keyOf(value).slice(0,3);
  const slotNumbers = slots => Object.keys(plainObject(slots) ? slots : {}).filter(n=>/^\d+$/.test(n)).sort((a,b)=>Number(a)-Number(b));
  const hasVariation = slot => plainObject(slot) && (owns(slot,'SOSTITUZIONE') || owns(slot,'prof_mancante') || owns(slot,'Variazione'));
  function apiBase() {
    if (['localhost','127.0.0.1','::1'].includes(location.hostname)) return '/orario-api';
    const value = typeof cfg.orarioApiBaseUrl === 'string' ? cfg.orarioApiBaseUrl.trim() : '';
    try { const url = new URL(value); return url.protocol === 'https:' ? url.href.replace(/\/$/,'') : API_DEFAULT; } catch { return API_DEFAULT; }
  }
  function sourceUrl(tipo = state?.tipo, id = state?.id) {
    if (!id) return SOURCE + '/';
    return `${SOURCE}/orario/${tipo}/${encodeURIComponent(id)}`;
  }
  function route(tipo,id) { return '#orario?' + new URLSearchParams({tipo,id}).toString(); }
  function listFor(tipo) {
    if (tipo === 'materia') return SUBJECTS.map(nome=>({nome,key:nome.toLowerCase(),tipo:'materia'}));
    return state.index?.[{classe:'classi',prof:'prof',aula:'aule'}[tipo]] || [];
  }
  function checkIndex(data) {
    if (!plainObject(data) || !['classi','prof','aule'].every(k=>Array.isArray(data[k]))) throw new Error('Il servizio ha restituito un elenco non riconosciuto.');
    return Object.fromEntries(['classi','prof','aule'].map(k=>[k,data[k].filter(item=>plainObject(item) && typeof item.nome === 'string' && typeof item.key === 'string')]));
  }
  async function get(path, signal, refresh = false) {
    const url = apiBase() + path;
    const saved = cache.get(url);
    if (!refresh && saved && Date.now() - saved.at < 60000) return saved.data;
    const response = await fetch(url,{signal,credentials:'omit',headers:{Accept:'application/json'},cache:'no-store'});
    if (!response.ok) {
      if (response.status === 404) throw new Error('Questo elemento non è presente nell’orario della fonte. Prova un altro nome.');
      throw new Error('Il servizio degli orari non risponde correttamente. Riprova tra poco.');
    }
    let data;
    try { data = await response.json(); } catch { throw new Error('La risposta del servizio non è in un formato leggibile.'); }
    if (!plainObject(data) || data.error) throw new Error('Il servizio ha restituito dati non riconosciuti.');
    cache.set(url,{at:Date.now(),data});
    return data;
  }
  function describeError(error) {
    if (error?.name === 'AbortError') return '';
    if (error instanceof TypeError) return 'Non riusciamo a collegarci al servizio degli orari. Puoi riprovare oppure consultare il sito sorgente.';
    return error?.message || 'Non siamo riusciti a caricare l’orario.';
  }
  function render() {
    return `<section class="page-hero timetable-hero"><div class="container"><div class="breadcrumb"><a href="#home">Home</a><span aria-hidden="true">/</span><span>Variazioni orario</span></div><div class="timetable-hero-inner"><div><p class="eyebrow">LA TUA GIORNATA, A COLPO D’OCCHIO</p><h1>Cambia l’ora.<br>Resti aggiornato<span class="accent">.</span></h1><p class="lead">Orari, sostituzioni e cambi d’aula.<br>Trova la tua classe e scopri cosa cambia.</p></div><div class="timetable-symbol" aria-hidden="true">${clock}<span>LA SCUOLA<br>SI ORGANIZZA QUI.</span></div></div></div></section><div id="timetable-app" class="container timetable-page"><section class="timetable-browser" aria-labelledby="timetable-search-title"><div class="timetable-heading"><div><p class="eyebrow">01 / TROVA IL TUO ORARIO</p><h2 id="timetable-search-title">Da dove partiamo?</h2></div><span class="timetable-source-tag"><span></span>Dati dal servizio orari</span></div><div class="timetable-categories" aria-label="Tipo di orario">${Object.entries(LABELS).map(([tipo,label])=>`<button type="button" data-kind="${tipo}" aria-pressed="false">${label}</button>`).join('')}</div><form id="timetable-search" role="search"><label class="timetable-search-field">${searchIcon}<span class="sr-only">Cerca classe, docente, aula o materia</span><input id="timetable-query" type="search" placeholder="Cerca la tua classe, es. 5BSA…" autocomplete="off" maxlength="100"></label><button class="button" type="submit">Cerca ${arrow}</button></form><div class="timetable-filter-row"><label id="timetable-year-label">Anno<select id="timetable-year"><option value="">Tutti gli anni</option>${[1,2,3,4,5].map(n=>`<option value="${n}">${n}° anno</option>`).join('')}</select></label><p id="timetable-result-count" role="status" aria-live="polite">Caricamento dell’elenco…</p><button id="timetable-reload" class="timetable-reload" type="button">Aggiorna dati</button></div><div id="timetable-index" aria-busy="true"><p class="timetable-loading">Caricamento di classi, docenti e aule…</p></div></section><section id="timetable-detail" class="timetable-detail" aria-labelledby="timetable-detail-title"></section><aside class="timetable-note"><span class="icon">${clock}</span><div><h2>Un punto di riferimento. La fonte resta importante.</h2><p>Orari e variazioni provengono dal <a href="${SOURCE}" target="_blank" rel="noopener noreferrer">servizio orari ${arrow}</a>. Le date mostrate sono quelle restituite dal servizio. Per conferme e comunicazioni ufficiali fai riferimento alla scuola.</p><p id="timetable-updated" class="muted"></p></div></aside></div>`;
  }
  function setCategory(tipo) {
    state.tipo = owns(LABELS,tipo) ? tipo : 'classe';
    root.querySelectorAll('[data-kind]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.kind === state.tipo)));
    root.querySelector('#timetable-year-label').hidden = state.tipo !== 'classe';
    root.querySelector('#timetable-query').placeholder = {classe:'Cerca la tua classe, es. 5BSA…',prof:'Cerca un docente…',aula:'Cerca un’aula o un laboratorio…',materia:'Cerca la sigla di una materia, es. MAT…'}[state.tipo];
  }
  function filterIndex() {
    const query = keyOf(root.querySelector('#timetable-query').value);
    const year = root.querySelector('#timetable-year').value;
    let items = listFor(state.tipo).filter(item=>keyOf(item.nome).includes(query) && (state.tipo !== 'classe' || !year || item.nome.startsWith(year)));
    items.sort((a,b)=>a.nome.localeCompare(b.nome,'it',{numeric:true}));
    const container = root.querySelector('#timetable-index');
    container.setAttribute('aria-busy','false');
    root.querySelector('#timetable-result-count').textContent = `${items.length} ${items.length === 1 ? 'risultato' : 'risultati'}`;
    if (!items.length) { container.innerHTML = `<div class="timetable-empty"><h3>Nessun risultato.</h3><p>Prova un’altra ricerca o scegli un’altra categoria.</p></div>`; return; }
    const groups = state.tipo === 'classe' && !query ? [...new Set(items.map(item=>item.nome[0]))] : [''];
    container.innerHTML = groups.map(group=>`<div class="timetable-index-group">${group ? `<h3>${['','Prime','Seconde','Terze','Quarte','Quinte'][Number(group)] || escape(group)}</h3>` : ''}<div class="timetable-directory ${state.tipo === 'prof' ? 'is-teachers' : ''}">${items.filter(item=>!group || item.nome.startsWith(group)).map(item=>`<a href="${escape(route(state.tipo,item.key))}" class="timetable-item ${keyOf(item.key) === keyOf(state.id) ? 'is-selected' : ''}"><span>${escape(item.nome)}</span>${arrow}</a>`).join('')}</div></div>`).join('');
  }
  function errorBox(message, retry = false) {
    return `<div class="timetable-error" role="alert"><h3>Collegamento non disponibile.</h3><p>${escape(message)}</p><div class="actions">${retry ? '<button class="button secondary" data-timetable-retry type="button">Riprova</button>' : ''}<a class="text-link" href="${escape(sourceUrl())}" target="_blank" rel="noopener noreferrer">Apri il sito sorgente ${arrow}</a></div></div>`;
  }
  function normalizeWeek(data,tipo) {
    const values = tipo === 'classe' ? data : data.Giorni;
    if (!plainObject(values)) throw new Error('L’orario settimanale ricevuto non è riconosciuto.');
    return Object.fromEntries(Object.entries(values).filter(([day,slots])=>DAYS.includes(dayKey(day)) && plainObject(slots)).map(([day,slots])=>[dayKey(day),slots]));
  }
  function normalizeUpcoming(data) {
    if (!Array.isArray(data.Giorni)) throw new Error('L’elenco dei giorni ricevuto non è riconosciuto.');
    const seen = new Set();
    return data.Giorni.filter(day=>plainObject(day) && typeof day.data === 'string' && plainObject(day.orario)).filter(day=>{const key=day.data+'|'+dayKey(day.giorno);if(seen.has(key)) return false; seen.add(key);return true;});
  }
  function slotHtml(value, hour, compact = false) {
    const slots = Array.isArray(value) ? value : [value];
    const entries = slots.filter(plainObject);
    if (!entries.length) return '<span class="timetable-slot-empty">—</span>';
    return entries.map(slot=>{
      const changed = hasVariation(slot);
      const note = owns(slot,'SOSTITUZIONE') ? text(slot.SOSTITUZIONE) : '';
      const original = plainObject(slot.Variazione) ? slot.Variazione : {};
      return `<div class="timetable-lesson ${changed ? 'is-changed' : ''}">${changed ? '<span class="timetable-change-label">Variazione</span>' : ''}${slot.materia ? `<strong>${escape(text(slot.materia))}</strong>` : ''}${note ? `<p class="timetable-substitution">${escape(note)}</p>` : ''}<div class="timetable-lesson-meta">${slot.classe ? `<span>Classe ${escape(text(slot.classe))}</span>` : ''}${slot.prof && text(slot.prof) !== note ? `<span>${escape(text(slot.prof))}</span>` : ''}${slot.aula ? `<span>Aula ${escape(text(slot.aula))}</span>` : ''}</div>${changed && (slot.prof_mancante || original.prof) ? `<small>Docente previsto: ${escape(text(slot.prof_mancante || original.prof))}</small>` : ''}${!compact && changed && original.aula && original.aula !== slot.aula ? `<small>Aula prevista: ${escape(text(original.aula))}</small>` : ''}${!Object.keys(slot).some(k=>['materia','prof','aula','classe','SOSTITUZIONE'].includes(k)) ? `<p>${escape(JSON.stringify(slot))}</p>` : ''}</div>`;
    }).join('');
  }
  function weekHtml(week) {
    const allHours = [...new Set(DAYS.flatMap(day=>slotNumbers(week[day])))].sort((a,b)=>Number(a)-Number(b));
    if (!allHours.length) return '<div class="timetable-empty"><h3>Nessuna lezione disponibile.</h3><p>Il servizio non restituisce lezioni per questa selezione.</p></div>';
    return `<p class="timetable-view-note">Orario settimanale di base, senza sostituzioni. Su telefono puoi scorrere la tabella in orizzontale.</p><div class="timetable-table-wrap" tabindex="0" role="region" aria-label="Orario settimanale, scorribile in orizzontale"><table class="timetable-table"><caption class="sr-only">Orario di base di ${escape(state.name)}</caption><thead><tr><th scope="col">Ora</th>${DAYS.map(day=>`<th scope="col">${DAY_NAMES[day]}</th>`).join('')}</tr></thead><tbody>${allHours.map(hour=>`<tr><th scope="row">${escape(hour)}ª</th>${DAYS.map(day=>`<td>${slotHtml(week[day]?.[hour],hour,true)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function dayHtml(day) {
    const hours = slotNumbers(day.orario);
    if (!hours.length) return '<div class="timetable-empty"><h3>Nessuna lezione in elenco.</h3><p>Per questa data il servizio non restituisce lezioni.</p></div>';
    return `<div class="timetable-day-list">${hours.map(hour=>`<article class="timetable-hour ${[].concat(day.orario[hour]).some(hasVariation) ? 'has-change' : ''}"><div class="timetable-hour-number">${escape(hour)}<span>ORA</span></div>${slotHtml(day.orario[hour],hour)}</article>`).join('')}</div>`;
  }
  function variationHtml() {
    if (state.tipo !== 'classe') return '';
    const data = state.variations;
    if (!data) return errorBox('Le variazioni non sono state caricate. L’orario di base non garantisce che non ci siano sostituzioni.',true);
    const dates = Object.entries(plainObject(data.Variazioni) ? data.Variazioni : {}).filter(([,value])=>plainObject(value));
    dates.sort(([a],[b])=>{const x=a.split('/').map(Number),y=b.split('/').map(Number);return x[1]-y[1] || x[0]-y[0];});
    if (!dates.length) return `<div class="timetable-empty"><h3>Nessuna variazione restituita.</h3><p>La fonte non segnala variazioni per questa classe nei giorni controllati. Questo non costituisce una conferma per date non ancora pubblicate.</p></div>`;
    return `<p class="timetable-view-note">Archivio restituito dalla fonte, ordinato per mese e giorno. Le date non contengono l’anno: possono includere comunicazioni passate. Le indicazioni originali, comprese le sigle, sono riportate senza reinterpretarle.</p><div class="timetable-variations">${dates.map(([date,details])=>`<details class="timetable-variation"><summary><span>${escape(date)}</span><span>${slotNumbers(details).length} ${slotNumbers(details).length === 1 ? 'indicazione' : 'indicazioni'}</span><span class="timetable-plus" aria-hidden="true">+</span></summary><div>${details.Prof ? `<p class="timetable-variation-context">Indicazione della fonte: ${escape(text(details.Prof))}</p>` : ''}${slotNumbers(details).map(hour=>`<div class="timetable-variation-row"><strong>${escape(hour)}ª ora</strong><p>${escape(text(details[hour]))}</p></div>`).join('')}${Object.entries(details).filter(([key])=>key !== 'Prof' && !/^\d+$/.test(key)).map(([key,value])=>`<p>${escape(key)}: ${escape(text(value))}</p>`).join('')}</div></details>`).join('')}</div>`;
  }
  function setView(view) {
    state.view = view;
    root.querySelectorAll('[data-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.view === view)));
    const content = root.querySelector('#timetable-view');
    if (!content) return;
    if (view === 'settimana') content.innerHTML = state.week ? weekHtml(state.week) : errorBox(state.weekError || 'L’orario di base non è disponibile.',true);
    else if (view === 'variazioni') content.innerHTML = variationHtml();
    else {
      const days = state.upcoming || [];
      content.innerHTML = `<div class="timetable-date-label"><label for="timetable-date">Scegli una data della fonte</label><select id="timetable-date">${days.map((day,index)=>`<option value="${index}">${escape(DAY_NAMES[dayKey(day.giorno)] || day.giorno)} ${escape(day.data)}</option>`).join('')}</select></div><div id="timetable-day-content">${days.length ? dayHtml(days[0]) : errorBox(state.daysError || 'Non ci sono giorni disponibili.',true)}</div>`;
      content.querySelector('#timetable-date')?.addEventListener('change',event=>{content.querySelector('#timetable-day-content').innerHTML = dayHtml(days[Number(event.target.value)]);});
    }
  }
  async function loadDetail(signal,token,refresh = false) {
    if (!state.id) return;
    const detail = root.querySelector('#timetable-detail');
    const match = listFor(state.tipo).find(item=>keyOf(item.key) === keyOf(state.id));
    if (!match && state.tipo !== 'materia') {
      detail.innerHTML = '<h2 id="timetable-detail-title">Elemento non trovato</h2>' + errorBox('Questo elemento non compare nell’elenco della fonte. Scegli una voce dall’elenco aggiornato.');
      return;
    }
    state.name = match?.nome || state.id.toUpperCase();
    detail.innerHTML = `<div class="timetable-heading"><div><p class="eyebrow">02 / ${LABELS[state.tipo].toUpperCase()}</p><h2 id="timetable-detail-title">${escape(state.name)}</h2></div><a class="text-link" href="${escape(sourceUrl())}" target="_blank" rel="noopener noreferrer">Consulta la fonte ${arrow}</a></div><div class="timetable-loading" role="status">Caricamento dell’orario e delle variazioni…</div>`;
    const base = `/j/orario/${state.tipo}/${encodeURIComponent(state.id)}`;
    const calls = [get(base,signal,refresh)];
    if (state.tipo !== 'materia') calls.push(get(base+'/tutti/15',signal,refresh));
    if (state.tipo === 'classe') calls.push(get('/j/variazioni/classe/'+encodeURIComponent(state.id),signal,refresh));
    const responses = await Promise.allSettled(calls);
    if (signal.aborted || token !== generation) return;
    state.week = null; state.upcoming = null; state.variations = null;
    state.weekError = ''; state.daysError = '';
    if (responses[0].status === 'fulfilled') {
      try { state.week = normalizeWeek(responses[0].value,state.tipo); } catch(error) { state.weekError = describeError(error); }
    } else state.weekError = describeError(responses[0].reason);
    if (responses[1]?.status === 'fulfilled') {
      try { state.upcoming = normalizeUpcoming(responses[1].value); } catch(error) { state.daysError = describeError(error); }
    } else if (responses[1]) state.daysError = describeError(responses[1].reason);
    if (responses[2]?.status === 'fulfilled') {
      const data = responses[2].value;
      if (plainObject(data.Variazioni) && Array.isArray(data.Controllati)) state.variations = data;
    }
    if (!state.week && !state.upcoming && !state.variations) {detail.innerHTML += errorBox(state.weekError || state.daysError,true);detail.querySelector('.timetable-loading')?.remove();return;}
    detail.querySelector('.timetable-loading')?.remove();
    detail.insertAdjacentHTML('beforeend',`<div class="timetable-views" aria-label="Vista dell’orario">${state.tipo !== 'materia' ? '<button type="button" data-view="giorni" aria-pressed="false">Prossimi giorni</button>' : ''}<button type="button" data-view="settimana" aria-pressed="false">Settimana di base</button>${state.tipo === 'classe' ? '<button type="button" data-view="variazioni" aria-pressed="false">Variazioni pubblicate</button>' : ''}</div><div id="timetable-view"></div>`);
    setView(state.tipo === 'materia' ? 'settimana' : 'giorni');
    updateFetchedAt();
    detail.scrollIntoView({block:'start',behavior:'auto'});
  }
  function updateFetchedAt() {
    root.querySelector('#timetable-updated').textContent = `Ultima consultazione: ${new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit'}).format(new Date())}. Non è la data di pubblicazione della fonte.`;
  }
  async function load(refresh = false) {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    const token = ++generation;
    const timeout = setTimeout(()=>controller?.signal === signal && controller.abort(),20000);
    const reload = root.querySelector('#timetable-reload');
    reload.disabled = true;
    root.querySelector('#timetable-index').setAttribute('aria-busy','true');
    try {
      state.index = checkIndex(await get('/j/cerca',signal,refresh));
      if (token !== generation) return;
      filterIndex();
      updateFetchedAt();
      await loadDetail(signal,token,refresh);
      if (signal.aborted && token === generation) throw new Error('Il servizio ha impiegato troppo tempo a rispondere. Puoi riprovare.');
    } catch(error) {
      if (token !== generation) return;
      const message = signal.aborted ? 'Il servizio ha impiegato troppo tempo a rispondere. Puoi riprovare.' : describeError(error);
      root.querySelector('#timetable-index').innerHTML = errorBox(message,true);
      root.querySelector('#timetable-index').setAttribute('aria-busy','false');
      root.querySelector('#timetable-result-count').textContent = 'Dati non disponibili';
    } finally {clearTimeout(timeout);if(token === generation) reload.disabled = false;}
  }
  function mount() {
    root = document.getElementById('timetable-app');
    if (!root) return;
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const tipo = params.get('tipo') || 'classe';
    state = {tipo:'classe',id:(params.get('id') || '').slice(0,100),index:null,view:'giorni'};
    setCategory(tipo);
    root.addEventListener('click',event=>{
      const category = event.target.closest('[data-kind]');
      if (category) {location.hash = 'orario?'+new URLSearchParams({tipo:category.dataset.kind});return;}
      const view = event.target.closest('[data-view]');
      if (view) setView(view.dataset.view);
      if (event.target.closest('[data-timetable-retry]')) load(true);
    });
    root.querySelector('#timetable-query').addEventListener('input',()=>{if(state.index) filterIndex();});
    root.querySelector('#timetable-year').addEventListener('change',()=>{if(state.index) filterIndex();});
    root.querySelector('#timetable-search').addEventListener('submit',event=>{
      event.preventDefault();
      if (!state.index) return;
      const query = keyOf(root.querySelector('#timetable-query').value);
      const exact = listFor(state.tipo).find(item=>keyOf(item.nome) === query || keyOf(item.key) === query);
      if (exact) location.hash = route(state.tipo,exact.key);
      else filterIndex();
    });
    root.querySelector('#timetable-reload').addEventListener('click',()=>load(true));
    load();
  }
  function unmount() {generation++;controller?.abort();}
  window.IntervalloOrario = {render,mount,unmount};
})();
