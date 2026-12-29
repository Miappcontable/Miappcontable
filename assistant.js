// Asistente de Miappcontable: chat, voz del dispositivo y activación por palabra clave.
export function initAssistant({ getSupabase, getUser, getData, getLedgerName }) {
  const $ = id => document.getElementById(id);
  const storageKey = () => 'mc_assistant_' + (getUser()?.id || 'guest');
  const defaults = { name: 'Asistente', wakeWord: 'asistente', closePhrases: ['ya terminamos', 'cierra mi contabilidad', 'hasta luego'], voice: '', lang: 'es-CO', rate: 1, volume: 1, autoWake: false };
  let nativeVoice = null;
  const nativeVoiceReady = globalThis.Capacitor?.isNativePlatform?.()
    ? import('./native-voice-bridge.js').then(m => { nativeVoice = m.nativeVoice; return nativeVoice; }).catch(error => { console.error('Native voice bridge:', error); return null; })
    : Promise.resolve(null);
  const getSpeechRecognition = () => nativeVoice?.SpeechRecognition || window.SpeechRecognition || window.webkitSpeechRecognition;
  let prefs = { ...defaults }, history = [], recognition = null, wakeEnabled = false, awaitingWakeAnswer = false, pendingWakeCommand = '';
  let busy = false, queuedVoiceMessage = null, initialized = false, voices = [], conversationActive = false, awaitingActionConfirmation = false, awaitingMoreChoice = false, postAnswerTimer = null, conversationRetryTimer = null, conversationRetryCount = 0, conversationListenRequested = false, idlePromptCount = 0, assistantSpeaking = false, speechGeneration = 0;
  const readPrefs = () => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(storageKey()) || '{}') }; } catch { return { ...defaults }; } };
  const persistPrefs = () => localStorage.setItem(storageKey(), JSON.stringify(prefs));
  const historyKey = () => storageKey() + '_conversation';
  const chatsKey = () => storageKey() + '_chats';
  const pendingActionKey = () => historyKey() + '_pending_action';
  let pendingActionClarification = false, assistantChats = [], activeChatId = null, assistantSessionUserId = null;
  try { pendingActionClarification = localStorage.getItem(pendingActionKey()) === '1'; } catch {}
  const restoreHistory = () => { try { const saved = JSON.parse(localStorage.getItem(historyKey()) || '[]'); return Array.isArray(saved) ? saved.filter(x => x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string').slice(-10) : []; } catch { return []; } };
  function saveChats() { try { localStorage.setItem(chatsKey(), JSON.stringify(assistantChats)); } catch { setStatus('No se pudo guardar el historial en este teléfono.'); } }
  function saveActiveChat() {
    if (!activeChatId) return;
    const chat = assistantChats.find(x => x.id === activeChatId); if (!chat) return;
    chat.messages = history.slice(-10);
    const first = chat.messages.find(x => x.role === 'user');
    if (first && chat.title === 'Nueva conversación') chat.title = first.content.trim().slice(0, 58) || 'Nueva conversación';
    chat.updatedAt = Date.now(); saveChats();
  }
  function renderAssistantChatList() {
    const list = $('assistantChatList'); if (!list) return;
    list.innerHTML = '';
    if (!assistantChats.length) { const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = 'Todavía no hay conversaciones guardadas.'; list.append(empty); return; }
    assistantChats.slice().sort((x,y)=>(y.updatedAt||0)-(x.updatedAt||0)).forEach(chat => {
      const row = document.createElement('div'); row.dataset.chatId = chat.id; row.className = 'assistant-chat-row' + (chat.id === activeChatId ? ' active' : '');
      const check = document.createElement('input'); check.type = 'checkbox'; check.className = 'assistant-chat-check'; check.setAttribute('aria-label', 'Seleccionar ' + chat.title);
      const open = document.createElement('button'); open.type = 'button'; open.className = 'assistant-chat-open'; open.textContent = chat.title || 'Nueva conversación';
      const date = document.createElement('small'); date.textContent = chat.updatedAt ? new Date(chat.updatedAt).toLocaleString('es-CO', {dateStyle:'short',timeStyle:'short'}) : '';
      open.append(date); open.addEventListener('click', () => openAssistantChat(chat.id));
      row.append(check, open); list.append(row);
    });
  }
  function newAssistantChat() {
    const chat = { id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)), title:'Nueva conversación', messages:[], updatedAt:Date.now() };
    assistantChats.unshift(chat); activeChatId = chat.id; history = []; saveChats();
    try { localStorage.setItem(historyKey(), '[]'); } catch {}
    restoreConversationView(); renderAssistantChatList();
  }
  function openAssistantChat(id) {
    if (id === activeChatId) return;
    saveActiveChat(); const chat = assistantChats.find(x => x.id === id); if (!chat) return;
    activeChatId = id; history = Array.isArray(chat.messages) ? chat.messages.slice(-10) : [];
    try { localStorage.setItem(historyKey(), JSON.stringify(history)); } catch {}
    restoreConversationView(); renderAssistantChatList();
  }
  function deleteSelectedAssistantChats() {
    const list = $('assistantChatList'); if (!list) return;
    const checkedRows = [...list.querySelectorAll('.assistant-chat-row')].filter(row => row.querySelector('.assistant-chat-check')?.checked);
    const selectedIds = checkedRows.map(row => row.dataset.chatId).filter(Boolean);
    if (!selectedIds.length) { setStatus('Selecciona las conversaciones que deseas eliminar.'); return; }
    if (!confirm('¿Eliminar ' + selectedIds.length + ' conversación(es) seleccionada(s)? Esta acción no se puede deshacer.')) return;
    assistantChats = assistantChats.filter(chat => !selectedIds.includes(chat.id));
    if (!assistantChats.some(chat => chat.id === activeChatId)) {
      activeChatId = null; history = [];
      if (assistantChats.length) { activeChatId = assistantChats[0].id; history = assistantChats[0].messages || []; }
      else newAssistantChat();
    }
    saveChats(); restoreConversationView(); renderAssistantChatList(); setStatus('Conversaciones seleccionadas eliminadas.');
  }
  function initializeAssistantChats(userId) {
    try { const raw = JSON.parse(localStorage.getItem(chatsKey()) || '[]'); assistantChats = Array.isArray(raw) ? raw.filter(c => c && typeof c.id === 'string' && Array.isArray(c.messages)).map(c => ({id:c.id,title:String(c.title||'Conversación').slice(0,58),messages:c.messages.filter(m=>m && (m.role==='user'||m.role==='assistant') && typeof m.content==='string').slice(-10),updatedAt:Number(c.updatedAt)||0})) : []; } catch { assistantChats = []; }
    const previous = restoreHistory();
    if (!assistantChats.length && previous.length) assistantChats.push({id:'legacy-'+Date.now(),title:'Conversación anterior',messages:previous,updatedAt:Date.now()-1});
    newAssistantChat();
    assistantSessionUserId = userId;
  }
  const persistHistory = () => {
    history = history.slice(-10);
    try { localStorage.setItem(historyKey(), JSON.stringify(history)); } catch {}
    saveActiveChat(); renderAssistantChatList();
  };
  const setStatus = text => { const el = $('assistantStatus'); if (el) el.textContent = text; };
  const setBusy = value => {
    busy = value;
    if ($('assistantSend')) $('assistantSend').disabled = value;
    if ($('assistantInput')) $('assistantInput').disabled = value;
    if ($('assistantSend')) $('assistantSend').textContent = value ? 'Consultando…' : 'Enviar';
    const log = $('assistantMessages');
    let indicator = log?.querySelector('.assistant-typing');
    if (value && log && !indicator) {
      indicator = document.createElement('div'); indicator.className = 'assistant-message bot assistant-typing';
      const who = document.createElement('b'); who.textContent = prefs.name;
      const body = document.createElement('div'); body.textContent = 'Estoy revisando tu información…';
      indicator.append(who, body); log.append(indicator); log.scrollTop = log.scrollHeight;
    } else if (!value) indicator?.remove();
  };
  function addMessage(role, content) {
    const log = $('assistantMessages'); if (!log) return;
    const item = document.createElement('div'); item.className = 'assistant-message ' + (role === 'user' ? 'user' : 'bot');
    const who = document.createElement('b'); who.textContent = role === 'user' ? 'Tú' : prefs.name;
    const body = document.createElement('div'); body.textContent = content; item.append(who, body); log.append(item); log.scrollTop = log.scrollHeight;
  }
  function restoreConversationView() {
    const log = $('assistantMessages'); if (!log) return;
    log.innerHTML = '';
    if (!history.length) addMessage('assistant', 'Toca el círculo para hablar. Deslízalo hacia arriba para abrir el chat escrito.');
    else history.forEach(item => addMessage(item.role, item.content));
    renderAssistantChatList();
  }
  function currentContext() {
    const d = getData() || {}, accounts = Array.isArray(d.accounts) ? d.accounts : [], moves = Array.isArray(d.moves) ? d.moves : [];
    const debts = Array.isArray(d.debts) ? d.debts : [], payments = Array.isArray(d.payments) ? d.payments : [];
    const month = new Date().toLocaleDateString('en-CA').slice(0, 7), cents = n => Math.round((Number(n) || 0) * 100);
    const balances = new Map(accounts.map(a => [a.id, cents(a.opening_balance)]));
    const add = (id, value) => { if (balances.has(id)) balances.set(id, balances.get(id) + value); };
    for (const m of moves) { const amount = cents(m.amount); if (m.movement_type === 'income') add(m.account_id, amount); else if (m.movement_type === 'expense') add(m.account_id, -amount); else if (m.movement_type === 'transfer') { add(m.account_id, -amount); add(m.destination_account_id, amount); } }
    for (const p of payments) { const debt = debts.find(d => d.id === p.debt_id); if (debt) add(p.account_id, debt.debt_type === 'receivable' ? cents(p.amount) : -cents(p.amount)); }
    const debtPaid = new Map(); for (const p of payments) debtPaid.set(p.debt_id, (debtPaid.get(p.debt_id) || 0) + cents(p.amount));
    const debtRows = debts.map(d => ({ id:d.id, tipo: d.debt_type === 'receivable' ? 'por cobrar' : 'por pagar', persona: d.counterparty, concepto: d.concept, valor_inicial_cop: Number(d.original_amount) || 0, abonado_cop: (debtPaid.get(d.id) || 0) / 100, pendiente_cop: Math.max(0, cents(d.original_amount) - (debtPaid.get(d.id) || 0)) / 100, vencimiento: d.due_date || null }));
    const monthMoves = moves.filter(m => String(m.occurred_on || '').startsWith(month));
    const income = monthMoves.filter(m => m.movement_type === 'income').reduce((s,m)=>s+Number(m.amount||0),0);
    const expense = monthMoves.filter(m => m.movement_type === 'expense').reduce((s,m)=>s+Number(m.amount||0),0);
    const monthly = new Map();
    for (const m of moves) {
      const key = String(m.occurred_on || '').slice(0,7);
      if (!/^\d{4}-\d{2}$/.test(key)) continue;
      const row = monthly.get(key) || { mes:key, ingresos_cop:0, gastos_cop:0, transferencias_cop:0 };
      if (m.movement_type === 'income') row.ingresos_cop += Number(m.amount)||0;
      else if (m.movement_type === 'expense') row.gastos_cop += Number(m.amount)||0;
      else if (m.movement_type === 'transfer') row.transferencias_cop += Number(m.amount)||0;
      monthly.set(key,row);
    }
    const byConcept = (type) => {
      const grouped = new Map();
      for (const m of monthMoves.filter(x=>x.movement_type===type)) {
        const key = String(m.concept||'Sin concepto');
        grouped.set(key,(grouped.get(key)||0)+(Number(m.amount)||0));
      }
      return [...grouped].map(([concepto,total_cop])=>({concepto,total_cop})).sort((a,b)=>b.total_cop-a.total_cop).slice(0,25);
    };
    const accountRows = accounts.map(a => ({ id:a.id, cuenta: a.name, tipo: a.account_type, saldo_cop: (balances.get(a.id) || 0) / 100 }));
    const recent = [...moves].sort((a,b)=>String(b.occurred_on||'').localeCompare(String(a.occurred_on||''))).slice(0,80).map(m=>({ id:m.id, fecha:m.occurred_on, tipo:m.movement_type, concepto:m.concept, valor_cop:Number(m.amount)||0, cuenta:accounts.find(a=>a.id===m.account_id)?.name||'', cuenta_id:m.account_id, cuenta_destino:accounts.find(a=>a.id===m.destination_account_id)?.name||'', cuenta_destino_id:m.destination_account_id, observaciones:m.notes||'' }));
    const pending = moves.filter(m => m._state).length + accounts.filter(a => a._state).length + debts.filter(d => d._state).length;
    const paymentRows = payments.slice(0,80).map(p=>({id:p.id,deuda_id:p.debt_id,cuenta_id:p.account_id,valor_cop:Number(p.amount)||0,fecha:p.payment_date,observaciones:p.notes||''}));
    return { contabilidad:getLedgerName?.()||'Miappcontable', moneda:'COP', fecha_consulta:new Date().toLocaleDateString('es-CO'), saldo_total_cop:accountRows.reduce((s,a)=>s+a.saldo_cop,0), ingresos_mes_cop:income, gastos_mes_cop:expense, resultado_mes_cop:income-expense, resumen_mensual:[...monthly.values()].sort((a,b)=>a.mes.localeCompare(b.mes)), gastos_por_concepto_mes:byConcept('expense'), ingresos_por_concepto_mes:byConcept('income'), cuentas:accountRows, deudas:debtRows, abonos:paymentRows, cantidad_total_movimientos:moves.length, movimientos_recientes:recent, registros_pendientes_de_sincronizar:pending };
  }
  function selectedVoice() { return voices.find(v => v.name + '|' + v.lang === prefs.voice) || voices.find(v => /^es(-|_)/i.test(v.lang)) || null; }
  function cleanForSpeech(text) {
    return String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`#>~]/g, '').replace(/\s+/g, ' ').trim();
  }
  function speak(text, onDone) {
    clearTimeout(postAnswerTimer);
    text = cleanForSpeech(text);
    if (!text) { assistantSpeaking = false; onDone?.(); return; }
    const generation = ++speechGeneration;
    assistantSpeaking = true;
    $('assistantWakeToggle')?.classList.remove('voice-ready');
    try { recognition?.stop(); } catch {}
    let finished = false;
    const finish = () => {
      if (finished || generation !== speechGeneration) return;
      finished = true; assistantSpeaking = false;
      if (onDone) setTimeout(onDone, 500);
    };
    if (globalThis.Capacitor?.isNativePlatform?.()) {
      nativeVoiceReady.then(async bridge => {
        if (!bridge) throw new Error('No se pudo cargar el motor de voz de Android.');
        await bridge.speak({ text, lang: prefs.lang || 'es-CO', rate: Number(prefs.rate) || 1, volume: Number(prefs.volume) });
        finish();
      }).catch(error => { setStatus('No pude reproducir la voz: ' + (error?.message || error)); finish(); });
      return;
    }
    if (!('speechSynthesis' in window)) { assistantSpeaking = false; setStatus('Este navegador no ofrece voz hablada.'); onDone?.(); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = prefs.lang || 'es-CO'; utterance.rate = Number(prefs.rate) || 1; utterance.volume = Number(prefs.volume);
    const voice = selectedVoice(); if (voice) { utterance.voice = voice; utterance.lang = voice.lang; }
    utterance.onend = finish; utterance.onerror = finish; window.speechSynthesis.speak(utterance);
  }
  function refreshVoices() {
    if (globalThis.Capacitor?.isNativePlatform?.()) return;
    if (!('speechSynthesis' in window)) { setStatus('Este navegador no ofrece voces habladas. Puedes usar el chat escrito.'); return; }
    voices = window.speechSynthesis.getVoices(); const select = $('assistantVoice'); if (!select) return;
    const spanish = voices.filter(v => /^es(-|_)/i.test(v.lang)), list = spanish.length ? spanish : voices; select.innerHTML = '';
    if (!list.length) { select.add(new Option('El teléfono no informó voces disponibles', '')); return; }
    list.forEach(v => select.add(new Option(v.name + ' · ' + v.lang, v.name + '|' + v.lang)));
    if (prefs.voice && list.some(v => v.name + '|' + v.lang === prefs.voice)) select.value = prefs.voice;
    else { prefs.voice = list[0].name + '|' + list[0].lang; select.value = prefs.voice; persistPrefs(); }
  }
  function renderPrefs() { if ($('assistantName')) $('assistantName').value = prefs.name; if ($('assistantWakeWord')) $('assistantWakeWord').value = prefs.wakeWord; if ($('assistantClosePhrases')) $('assistantClosePhrases').value = (Array.isArray(prefs.closePhrases) ? prefs.closePhrases : defaults.closePhrases).join('\n'); if ($('assistantRate')) $('assistantRate').value = String(prefs.rate); if ($('assistantVolume')) $('assistantVolume').value = String(prefs.volume); refreshVoices(); }
  function renderActionProposal(action) {
    // El mismo identificador se conserva si se reintenta una confirmación tras un fallo de red.
    action.client_action_id = action.client_action_id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2));
    awaitingActionConfirmation = true;
    const log = $('assistantMessages'); if (!log) return;
    const card = document.createElement('div'); card.className = 'assistant-message bot assistant-action-proposal';
    const heading = document.createElement('b'); heading.textContent = 'Confirmar operación';
    const summary = document.createElement('div'); summary.textContent = String(action.message || 'Revisa la operación antes de confirmar.');
    const details = document.createElement('pre'); details.style.whiteSpace = 'pre-wrap'; details.style.fontSize = '12px'; details.style.margin = '8px 0';
    const fields = action.fields && typeof action.fields === 'object' ? action.fields : {};
    const labels = {movement_type:'Tipo',account_id:'Cuenta',destination_account_id:'Cuenta destino',concept:'Concepto',amount:'Valor',occurred_on:'Fecha',notes:'Observaciones',name:'Nombre',account_type:'Tipo de cuenta',opening_balance:'Saldo inicial',debt_type:'Tipo de deuda',counterparty:'Persona',original_amount:'Valor inicial',start_date:'Fecha',due_date:'Vencimiento',debt_id:'Deuda',payment_date:'Fecha del abono'};
    const ctx = currentContext(), accountName = id => ctx.cuentas.find(a=>a.id===id)?.cuenta || 'Cuenta seleccionada';
    const fmt = v => new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(Number(v)||0).replace('COP','pesos');
    const listByEntity = {movement:ctx.movimientos_recientes,account:ctx.cuentas,debt:ctx.deudas,debt_payment:ctx.abonos};
    const target = (listByEntity[action.entity] || []).find(x=>x.id===action.target_id);
    let targetText = '';
    if (target && action.operation !== 'create') {
      if (action.entity === 'movement') targetText = 'Registro actual: ' + ({income:'Ingreso',expense:'Gasto',transfer:'Transferencia'})[target.tipo] + ' · ' + target.concepto + ' · ' + fmt(target.valor_cop) + ' · ' + target.fecha + ' · ' + target.cuenta;
      else if (action.entity === 'account') targetText = 'Cuenta seleccionada: ' + target.cuenta + ' · saldo ' + fmt(target.saldo_cop);
      else if (action.entity === 'debt') targetText = 'Deuda seleccionada: ' + target.persona + ' · ' + target.concepto + ' · pendiente ' + fmt(target.pendiente_cop);
      else if (action.entity === 'debt_payment') targetText = 'Abono seleccionado: ' + fmt(target.valor_cop) + ' · ' + target.fecha;
    }
    const changed = Object.entries(fields).map(([k,v]) => {
      let value = v;
      if (k === 'account_id' || k === 'destination_account_id') value = accountName(v);
      if (k === 'movement_type') value = ({income:'Ingreso',expense:'Gasto',transfer:'Transferencia'})[v] || v;
      if (k === 'debt_type') value = v === 'receivable' ? 'Por cobrar' : v === 'payable' ? 'Por pagar' : v;
      if (['amount','opening_balance','original_amount'].includes(k)) value = fmt(v);
      return (labels[k] || k) + ': ' + String(value ?? '');
    }).join('\\n');
    details.textContent = [targetText, changed].filter(Boolean).join('\\n') || 'Se eliminará el registro seleccionado.';
    const controls = document.createElement('div'); controls.className = 'actions';
    const confirm = document.createElement('button'); confirm.type = 'button'; confirm.className = 'primary'; confirm.textContent = 'Confirmar';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'secondary'; cancel.textContent = 'Cancelar';
    let processing = false;
    const finishConfirmation = async yes => {
      if (processing || !awaitingActionConfirmation) return;
      if (!yes) {
        awaitingActionConfirmation = false; controls.remove();
        summary.textContent = 'Operación cancelada. No se realizaron cambios.';
        if (conversationActive) speak('De acuerdo. No hice ningún cambio. ¿Necesitas algo más?', startConversationListening);
        else setStatus('Operación cancelada.');
        return;
      }
      processing = true; confirm.disabled = true; cancel.disabled = true; setStatus('Aplicando la operación confirmada…');
      try {
        if (typeof window.mcAssistantExecuteAction !== 'function') throw new Error('La aplicación aún no tiene disponible el módulo de operaciones.');
        const result = await window.mcAssistantExecuteAction(action);
        awaitingActionConfirmation = false; summary.textContent = result;
        details.textContent = 'Operación procesada. Comprueba el estado de sincronización para confirmar que llegó a la nube.';
        controls.remove();
        if (conversationActive) { idlePromptCount = 0; speak('Registro exitoso. ' + result, startPostSuccessListening); }
      } catch (e) {
        processing = false; confirm.disabled = false; cancel.disabled = false; setStatus(e.message || 'No se pudo completar la operación.');
        if (conversationActive) speak('No pude completar la operación. Puedes corregirla o cancelarla.', startConversationListening);
      }
    };
    confirm.addEventListener('click', () => finishConfirmation(true));
    cancel.addEventListener('click', () => finishConfirmation(false));
    controls.append(confirm, cancel); card.append(heading, summary, details, controls); log.append(card); log.scrollTop = log.scrollHeight;
    if (conversationActive) {
      const question = 'Te repito lo que entendí: ' + cleanForSpeech(action.message || 'Esta es la operación que preparé.') + '. ¿Confirmas que realice esta operación? Di sí para confirmar o no para cancelar.';
      speak(question, startActionConfirmationListening);
    }
    function startActionConfirmationListening() {
      if (!conversationActive || !awaitingActionConfirmation || document.hidden) return;
      const SR = getSpeechRecognition();
      if (!SR) { setStatus('No se pudo activar la confirmación por voz. Usa los botones Confirmar o Cancelar.'); return; }
      try {
        const one = new SR(); recognition = one; one.lang = prefs.lang || 'es-CO'; one.continuous = false; one.interimResults = false; one.maxAlternatives = 1;
        setStatus('Esperando tu confirmación por voz: di sí o no.');
        one.onresult = e => {
          const answer = (e.results?.[0]?.[0]?.transcript || '').trim().toLowerCase();
          if (/^(sí|si|sí confirmo|si confirmo|confirmo|confirmar|acepto|de acuerdo|correcto|hazlo|adelante)[.! ]*$/.test(answer)) finishConfirmation(true);
          else if (/^(no|no confirmo|cancelar|cancela|no lo hagas|mejor no)[.! ]*$/.test(answer)) finishConfirmation(false);
          else {
            // Una frase distinta de sí/no se interpreta como corrección, nunca como autorización.
            awaitingActionConfirmation = false;
            controls.remove();
            summary.textContent = 'Estoy ajustando la operación con tu corrección. Todavía no se ha ejecutado.';
            pendingActionClarification = true;
            idlePromptCount = 0;
            try { localStorage.setItem(pendingActionKey(), '1'); } catch {}
            history.push({ role:'assistant', content:'Operación propuesta pendiente de corrección: ' + JSON.stringify({entity:action.entity,operation:action.operation,target_id:action.target_id,fields:action.fields || {}}) });
            history = history.slice(-10); persistHistory();
            sendMessage('Corrección de la operación propuesta: ' + (e.results?.[0]?.[0]?.transcript || '').trim(), true);
          }
        };
        one.onerror = e => {
          if (e.error !== 'no-speech' && e.error !== 'aborted') setStatus('No pude escuchar la confirmación. Usa los botones Confirmar o Cancelar.');
        };
        one.onend = () => { if (recognition === one) recognition = null; };
        one.start();
      } catch { setStatus('No se pudo iniciar el micrófono. Usa los botones Confirmar o Cancelar.'); }
    }
  }
  async function sendMessage(raw, fromVoice = false) {
    const message = String(raw || '').trim(); if (!message) return; if (busy) { if (fromVoice && !queuedVoiceMessage) queuedVoiceMessage = message; return; }
    const continuingAction = pendingActionClarification;
    const sb = getSupabase(), user = getUser(); if (!sb || !user) { setStatus('Inicia sesión para consultar tu contabilidad.'); return; }
    history.push({ role:'user', content:message }); history = history.slice(-10); persistHistory(); addMessage('user', message); if ($('assistantInput')) $('assistantInput').value = '';
    setBusy(true); setStatus('Analizando tu contabilidad…');
    try {
      const actionIntent = continuingAction || /\b(registra|registrar|registro|registros|anota|anotar|crea|crear|agrega|agregar|añade|añadir|anadir|elimina|eliminar|borra|borrar|quita|quitar|modifica|modificar|edita|editar|actualiza|actualizar|cambia|cambiar|corrige|corregir|abono|abona|abonar|paga|pagar)\b/i.test(message);
      if (actionIntent) {
        const actionMessage = continuingAction ? 'CONTINUACIÓN OBLIGATORIA DE UNA OPERACIÓN CONTABLE PENDIENTE. El usuario está respondiendo la última pregunta del asistente. Integra esta respuesta con los datos anteriores y continúa preguntando solo el siguiente dato que falte o prepara la acción si ya está completa. No devuelvas none ni empieces otra conversación. Respuesta del usuario: ' + message : message;
        const { data:planData, error:planError } = await sb.functions.invoke('miappcontable-ai', { body:{ mode:'action', message:actionMessage, continuing_action:continuingAction, context:currentContext(), history:history.slice(0,-1) } });
        if (planError) throw new Error(planError.message || 'No se pudo preparar la operación.');
        const plan = planData?.action;
        if (plan?.type === 'clarification' || plan?.type === 'none') {
          pendingActionClarification = plan?.type === 'clarification' || continuingAction;
          try { localStorage.setItem(pendingActionKey(), pendingActionClarification ? '1' : '0'); } catch {}
          const text = continuingAction && plan?.type === 'none' ? 'Sigo con el registro que empezamos. Dime el siguiente dato para completarlo.' : String(plan.message || 'Necesito un dato adicional para continuar.');
          history.push({ role:'assistant', content:text }); history=history.slice(-10); persistHistory(); addMessage('assistant',text); setStatus('Falta información para preparar la operación.');
          if (fromVoice && conversationActive) speak(text, startConversationListening);
          return;
        }
        if (plan?.type === 'action') {
          pendingActionClarification = false;
          try { localStorage.setItem(pendingActionKey(), '0'); } catch {}
          const text = String(plan.message || 'Revisa esta operación y confirma si los datos son correctos.');
          history.push({ role:'assistant', content:text }); history=history.slice(-10); addMessage('assistant',text); renderActionProposal(plan);
          setStatus('Revisa la propuesta y pulsa Confirmar o Cancelar.');
          // renderActionProposal ya pronuncia la confirmación y activa el reconocimiento de sí/no.
          // Evita una segunda locución que interrumpía ese reconocimiento.
          return;
        }
      }
      const { data, error } = await sb.functions.invoke('miappcontable-ai', { body:{ message, context:currentContext(), history:history.slice(0,-1) } });
      if (error) throw new Error(error.message || 'No se pudo conectar con el asistente.');
      if (data?.error) throw new Error(data.error);
      const answer = String(data?.answer || '').trim(); if (!answer) throw new Error('El asistente no devolvió una respuesta.');
      history.push({ role:'assistant', content:answer }); history = history.slice(-10); persistHistory(); addMessage('assistant', answer); setStatus('Respuesta lista.');
      if (fromVoice && conversationActive) speak(answer, scheduleMorePrompt);
      else if (fromVoice || $('assistantSpeak')?.checked) speak(answer);
    } catch (e) {
      const msg = e.message || 'Error al consultar el asistente.';
      addMessage('assistant', 'No pude completar la consulta: ' + msg); setStatus(msg);
      if (fromVoice && conversationActive) speak('No pude completar la consulta. ¿Necesitas algo más?', startConversationListening);
    } finally {
      setBusy(false);
      if (queuedVoiceMessage && conversationActive) {
        const queued = queuedVoiceMessage; queuedVoiceMessage = null;
        setTimeout(() => sendMessage(queued, true), 0);
      } else if (conversationActive && conversationListenRequested && !awaitingActionConfirmation) {
        startConversationListening();
      }
    }
  }
  function stopRecognition() {
    wakeEnabled = false; awaitingWakeAnswer = false; prefs.autoWake = false; persistPrefs(); const sb = getSupabase(); if (sb && getUser()) sb.auth.updateUser({ data:{ assistant_auto_wake:false } }).catch(()=>{}); try { recognition?.stop(); } catch {} recognition = null;
    if ($('assistantWakeToggle')) { $('assistantWakeToggle').classList.remove('listening'); $('assistantWakeToggle').setAttribute('aria-label','Activar asistente'); $('assistantWakeToggle').title='Activar escucha'; } const wakeButton=$('assistantWakeListenToggle'); if(wakeButton) wakeButton.textContent='Activar palabra clave'; setStatus('Escucha por palabra clave desactivada.');
  }
  function startWakeListening() {
    const SR = getSpeechRecognition();
    if (!SR) { setStatus('Este navegador no admite reconocimiento continuo. Usa el botón Hablar o escribe tu pregunta.'); return; }
    if (!getUser()) { setStatus('Inicia sesión para activar el asistente.'); return; }
    if (wakeEnabled) { stopRecognition(); return; }
    try {
      recognition = new SR(); recognition.lang = prefs.lang || 'es-CO'; recognition.continuous = true; recognition.interimResults = false; recognition.maxAlternatives = 1;
      wakeEnabled = true; prefs.autoWake = true; persistPrefs(); const sb = getSupabase(); if (sb && getUser()) sb.auth.updateUser({ data:{ assistant_auto_wake:true } }).catch(()=>{}); if ($('assistantWakeToggle')) { $('assistantWakeToggle').classList.add('listening'); $('assistantWakeToggle').setAttribute('aria-label','Detener escucha'); $('assistantWakeToggle').title='Detener escucha'; } const wakeButton=$('assistantWakeListenToggle'); if(wakeButton) wakeButton.textContent='Desactivar palabra clave';
      setStatus('Escuchando en primer plano. Di «' + prefs.wakeWord + '».');
      recognition.onresult = event => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (!event.results[i].isFinal) continue; const transcript = event.results[i][0].transcript.trim();
          if (awaitingWakeAnswer) {
            const answer = normalizeVoiceText(transcript);
            const no = /^(no|no gracias|ahora no|cancelar|cancela)$/.test(answer);
            const yesMatch = answer.match(/^(?:si|claro|por supuesto|afirmativo|correcto)(?:\\s+|$)(.*)$/);
            if (no) {
              awaitingWakeAnswer = false;
              pendingWakeCommand = '';
              speak('De acuerdo. Vuelvo al modo de espera.');
              setStatus('Activación cancelada. Esperando la palabra clave.');
              continue;
            }
            if (yesMatch) {
              awaitingWakeAnswer = false;
              conversationActive = true;
              $('assistantConversation')?.classList.remove('hidden');
              const command = (yesMatch[1] || pendingWakeCommand || '').trim();
              pendingWakeCommand = '';
              setStatus(command ? 'Procesando tu instrucción…' : 'Te escucho. Di tu instrucción.');
              if (command) sendMessage(command, true);
              else speak('Te escucho. ¿Qué necesitas?', startConversationListening);
              continue;
            }
            speak('Por favor, responde sí o no. ¿Me necesitas?');
            setStatus('Esperando confirmación: responde sí o no.');
            continue;
          }
          const escaped = prefs.wakeWord.replace(/[.*+?^$()|[\\]\\\\]/g, '\\\\$&');
          const re = new RegExp('\\\\b' + escaped + '\\\\b[,.:; ]*(.*)', 'i'), match = transcript.match(re);
          if (match) {
            const command = (match[1] || '').trim();
            pendingWakeCommand = command;
            awaitingWakeAnswer = true;
            speak('¿Me necesitas?');
            setStatus(command ? 'Palabra detectada. Confirma diciendo sí o no; después procesaré tu instrucción.' : 'Palabra detectada. Esperando confirmación.');
          }
        }
      };
      recognition.onerror = event => { if (event.error === 'not-allowed' || event.error === 'service-not-allowed') { stopRecognition(); setStatus('Permite el micrófono en tu navegador para activar la escucha.'); } else if (event.error !== 'no-speech' && event.error !== 'aborted') setStatus('Reconocimiento de voz: ' + event.error); };
      recognition.onend = () => { if (wakeEnabled && !document.hidden) { const resume=()=>{ if(!wakeEnabled || !recognition || document.hidden) return; if(assistantSpeaking || conversationActive){ setTimeout(resume,500); return; } try { recognition.start(); } catch { setTimeout(resume,900); } }; setTimeout(resume,700); } else if (document.hidden && wakeEnabled) setStatus('La escucha se pausó porque la aplicación quedó en segundo plano.'); };
      recognition.start();
    } catch (e) { stopRecognition(); setStatus('No se pudo activar el micrófono: ' + e.message); }
  }

  function normalizeVoiceText(value) {
    return String(value || '').toLocaleLowerCase('es-CO').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[¿?¡!.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function isConfiguredClosePhrase(value) {
    const phrases = Array.isArray(prefs.closePhrases) ? prefs.closePhrases : defaults.closePhrases;
    return phrases.some(phrase => normalizeVoiceText(phrase) === value && value.length > 0);
  }

  function armIdleTimeout() {
    clearTimeout(postAnswerTimer);
    postAnswerTimer = setTimeout(() => {
      if (!conversationActive || document.hidden || busy || assistantSpeaking || window.speechSynthesis?.speaking || window.speechSynthesis?.pending || awaitingActionConfirmation || pendingActionClarification) {
        if (conversationActive && !document.hidden && !awaitingActionConfirmation && !pendingActionClarification) armIdleTimeout();
        return;
      }
      if (idlePromptCount >= 2) {
        stopConversation();
        setStatus('Conversación finalizada por inactividad. El micrófono está desactivado.');
        return;
      }
      idlePromptCount++;
      awaitingMoreChoice = true;
      speak('¿Necesitas algo más?', () => {
        startConversationListening();
        armIdleTimeout();
      });
    }, 10000);
  }
  function startPostSuccessListening() {
    if (!conversationActive) return;
    awaitingMoreChoice = false;
    startConversationListening();
    armIdleTimeout();
  }
  function scheduleMorePrompt() {
    // Respuesta conversacional normal: escuchar de inmediato y conservar el ciclo de inactividad.
    startPostSuccessListening();
  }

  function startConversationListening() {
    if (!conversationActive || awaitingActionConfirmation || document.hidden) return;
    conversationListenRequested = true;
    clearTimeout(conversationRetryTimer);
    // Espera breve para que Android/Chrome libere el canal de audio; los reintentos cubren demoras adicionales.
    conversationRetryTimer = setTimeout(startConversationListeningNow, 150);
  }
  function startConversationListeningNow() {
    if (!conversationActive || awaitingActionConfirmation || document.hidden) return;
    if (assistantSpeaking || window.speechSynthesis?.speaking || window.speechSynthesis?.pending) { conversationListenRequested = true; clearTimeout(conversationRetryTimer); conversationRetryTimer = setTimeout(startConversationListeningNow, 250); return; }
    if (busy) { conversationListenRequested = true; conversationRetryTimer = setTimeout(startConversationListeningNow, 120); return; }
    // Si el reconocimiento anterior sigue cerrándose, comprobar de nuevo pronto sin perder la solicitud.
    if (recognition) { conversationRetryTimer = setTimeout(startConversationListeningNow, 100); return; }
    conversationListenRequested = false;
    const SR = getSpeechRecognition();
    if (!SR) { conversationActive = false; setStatus('Tu navegador no admite dictado por voz. Puedes continuar por escrito.'); return; }
    try {
      const one = new SR(); recognition = one; let receivedResult = false;
      one.lang = prefs.lang || 'es-CO'; one.continuous = false; one.interimResults = true; one.maxAlternatives = 1;
      one.onresult = e => {
        const latest = e.results?.[e.results.length - 1];
        const t = latest?.[0]?.transcript?.trim() || '';
        if (!t || !conversationActive) return;
        const exitText = normalizeVoiceText(t);
        const isGoodbyePhrase = isConfiguredClosePhrase(exitText) || /^(?:no gracias|muchas gracias|hasta luego|adios|eso es todo)$/.test(exitText);
        if (!latest.isFinal) { setStatus('Te escucho: ' + t); return; }
        clearTimeout(postAnswerTimer);
        conversationListenRequested = false;
        receivedResult = true; conversationRetryCount = 0;
        if (awaitingMoreChoice) {
          awaitingMoreChoice = false;
          clearTimeout(postAnswerTimer);
          idlePromptCount = 0;
          if (/^(sí|si|claro|por supuesto|afirmativo)[.! ]*$/i.test(t)) {
            idlePromptCount = 0;
            speak('¿En qué más te puedo ayudar?', () => {
              startConversationListening();
              armIdleTimeout();
            });
            return;
          }
          if (/^(?:no|no gracias|muchas gracias|hasta luego|adios|eso es todo)$/.test(exitText)) {
            stopConversation();
            speak('Hasta luego.', () => setStatus('Conversación finalizada. El micrófono está desactivado.'));
            return;
          }
        }
        if (isGoodbyePhrase) {
          stopConversation();
          speak('Hasta luego.', () => setStatus('Conversación finalizada. El micrófono está desactivado.'));
          return;
        }
        sendMessage(t, true);
      };
      one.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          conversationActive = false; setStatus('Permite el micrófono en los permisos del navegador.');
        } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
          setStatus('El micrófono tuvo una interrupción. Intentando escuchar de nuevo…');
        }
      };
      one.onend = () => {
        $('assistantWakeToggle')?.classList.remove('voice-ready');
        if (recognition === one) recognition = null;
        if (assistantSpeaking || window.speechSynthesis?.speaking || window.speechSynthesis?.pending) return;
        if (conversationListenRequested && conversationActive && !busy && !awaitingActionConfirmation && !document.hidden) {
          startConversationListening();
          return;
        }
        // Si el navegador cerró la escucha sin captar voz, reintenta sin terminar la conversación.
        if (conversationActive && !receivedResult && !busy && !awaitingActionConfirmation && !document.hidden) {
          conversationRetryCount++;
          if (conversationRetryCount <= 4) {
            setStatus('No alcancé a escucharte. Vuelvo a activar el micrófono…');
            startConversationListening();
          } else {
            conversationRetryCount = 0;
            setStatus('El micrófono se interrumpió varias veces. Toca el círculo para continuar.');
          }
        } else if (receivedResult) conversationRetryCount = 0;
      };
      one.start(); $('assistantWakeToggle')?.classList.add('voice-ready'); setStatus('Te escucho. Di «no, gracias» cuando quieras terminar.');
    } catch (e) {
      if (recognition) recognition = null;
      if (conversationActive && conversationRetryCount < 4) {
        conversationRetryCount++;
        setStatus('Reactivando el micrófono…');
        startConversationListening();
      } else {
        conversationActive = false; setStatus('No se pudo iniciar el micrófono: ' + e.message);
      }
    }
  }
  function stopConversation() {
    conversationActive = false; awaitingActionConfirmation = false; awaitingMoreChoice = false; conversationListenRequested = false; queuedVoiceMessage = null; clearTimeout(postAnswerTimer); clearTimeout(conversationRetryTimer); conversationRetryCount = 0; idlePromptCount = 0;
    try { recognition?.stop(); } catch {}
    recognition = null;
    if ($('assistantWakeToggle')) $('assistantWakeToggle').classList.remove('listening', 'sparkling', 'voice-ready');
    setStatus('Conversación detenida. El micrófono está desactivado.');
  }
  function activateFromOrb() {
    if (!getUser()) { setStatus('Inicia sesión para activar el asistente.'); return; }
    if (conversationActive) { stopConversation(); window.speechSynthesis?.cancel(); nativeVoice?.stopSpeaking?.().catch(()=>{}); return; }
    conversationActive = true;
    $('assistantConversation')?.classList.remove('hidden');
    const greeting = 'Hola, ¿en qué te puedo ayudar?';
    showOrbListeningStatus();
    speak(greeting, startConversationListening);
  }
  function showOrbListeningStatus() {
    const orb = $('assistantWakeToggle');
    if (orb) orb.classList.add('listening', 'sparkling');
  }
  function speakSample() { speak('Hola. Soy ' + prefs.name + '. Puedo ayudarte a revisar tus cuentas, ingresos, gastos y deudas.'); }
  // Mantiene encendida la pantalla mientras Miappcontable está visible.
  let screenWakeLock = null;
  async function keepScreenAwake() {
    if (document.hidden || !('wakeLock' in navigator)) return;
    try {
      if (!screenWakeLock || screenWakeLock.released) {
        screenWakeLock = await navigator.wakeLock.request('screen');
        screenWakeLock.addEventListener('release', () => { screenWakeLock = null; });
      }
    } catch {
      // Algunos navegadores o modos de ahorro de batería pueden impedirlo.
    }
  }
  async function releaseScreenWakeLock() {
    if (!screenWakeLock) return;
    try { await screenWakeLock.release(); } catch {}
    screenWakeLock = null;
  }

  function setupEvents() {
    $('assistantForm')?.addEventListener('submit', e => { e.preventDefault(); $('assistantConversation')?.classList.remove('hidden'); sendMessage($('assistantInput').value, false); });
    $('assistantNewChat')?.addEventListener('click', () => { if (busy) return setStatus('Espera a que termine la respuesta antes de iniciar otro chat.'); newAssistantChat(); });
    $('assistantDeleteChats')?.addEventListener('click', deleteSelectedAssistantChats);
    const orb = $('assistantWakeToggle');
    let orbHoldTimer = null, orbHoldActivated = false, orbPointerDown = false;
    const clearOrbHold = () => { clearTimeout(orbHoldTimer); orbHoldTimer = null; orbPointerDown = false; };
    orb?.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (window.__orbSuppressClick) return;
      clearOrbHold(); orbPointerDown = true; orbHoldActivated = false;
      orbHoldTimer = setTimeout(() => {
        if (!orbPointerDown) return;
        orbHoldActivated = true;
        activateFromOrb();
      }, 1500);
    });
    orb?.addEventListener('pointerup', () => {
      const activated = orbHoldActivated;
      clearOrbHold();
      if (!activated) setStatus('Mantén presionado el círculo durante 1,5 segundos para activar o apagar el asistente.');
    });
    orb?.addEventListener('pointercancel', clearOrbHold);
    orb?.addEventListener('lostpointercapture', clearOrbHold);
    orb?.addEventListener('click', e => { e.preventDefault(); });
    $('assistantWakeListenToggle')?.addEventListener('click', () => { if (wakeEnabled) stopRecognition(); else startWakeListening(); });
    $('assistantSpeakTest')?.addEventListener('click', speakSample);
    $('assistantStopVoice')?.addEventListener('click', () => { window.speechSynthesis?.cancel(); nativeVoice?.stopSpeaking?.().catch(()=>{}); stopConversation(); stopRecognition(); });
    $('assistantTalk')?.addEventListener('click', () => {
      $('assistantConversation')?.classList.remove('hidden');
      const SR = getSpeechRecognition();
      if (!SR) return setStatus('El navegador no admite dictado por voz. Escribe tu pregunta.');
      const one = new SR(); one.lang = prefs.lang || 'es-CO'; one.continuous = false; one.interimResults = false; setStatus('Escuchando tu pregunta…');
      one.onresult = e => { const t = e.results?.[0]?.[0]?.transcript; if (t) sendMessage(t, true); };
      one.onerror = e => { $('assistantWakeToggle')?.classList.remove('voice-ready'); setStatus('No se pudo reconocer la voz: ' + e.error); };
      one.onend = () => { $('assistantWakeToggle')?.classList.remove('voice-ready'); if (!busy) setStatus('Puedes escribir o hablar tu pregunta.'); };
      try { one.start(); $('assistantWakeToggle')?.classList.add('voice-ready'); } catch (e) { $('assistantWakeToggle')?.classList.remove('voice-ready'); setStatus('No se pudo iniciar el micrófono: ' + e.message); }
    });
    $('assistantSavePrefs')?.addEventListener('click', async () => {
      prefs.name = $('assistantName').value.trim().slice(0,32) || 'Asistente';
      prefs.wakeWord = $('assistantWakeWord').value.trim().toLowerCase().slice(0,32) || 'asistente';
      prefs.closePhrases = String($('assistantClosePhrases')?.value || '').split(/\r?\n/).map(x => x.trim().slice(0,64)).filter(Boolean).filter((x,i,arr) => arr.findIndex(y => normalizeVoiceText(y) === normalizeVoiceText(x)) === i).slice(0,10);
      if (!prefs.closePhrases.length) prefs.closePhrases = [...defaults.closePhrases];
      prefs.voice = $('assistantVoice').value || prefs.voice; prefs.rate = Number($('assistantRate').value) || 1; prefs.volume = Number($('assistantVolume').value);
      persistPrefs();
      if ($('assistantHeading')) $('assistantHeading').textContent = 'Conversar con ' + prefs.name;
      try {
        const sb = getSupabase();
        if (sb) { const { error } = await sb.auth.updateUser({ data:{ assistant_name:prefs.name, assistant_wake_word:prefs.wakeWord, assistant_close_phrases:prefs.closePhrases, assistant_voice:prefs.voice, assistant_rate:prefs.rate, assistant_volume:prefs.volume, assistant_auto_wake:false } }); if (error) throw error; }
        if ($('assistantWakeToggle')) { $('assistantWakeToggle').classList.remove('listening'); $('assistantWakeToggle').setAttribute('aria-label','Activar asistente'); } setStatus('Preferencias guardadas en tu perfil.');
      } catch (e) { setStatus('Se guardaron en este teléfono, pero no en la nube: ' + e.message); }
    });
    $('assistantVoice')?.addEventListener('change', () => { prefs.voice = $('assistantVoice').value; });
    $('assistantRate')?.addEventListener('input', () => { prefs.rate = Number($('assistantRate').value); });
    $('assistantVolume')?.addEventListener('input', () => { prefs.volume = Number($('assistantVolume').value); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseScreenWakeLock();
      else keepScreenAwake();
      if (document.hidden && conversationActive) { stopConversation(); window.speechSynthesis?.cancel(); }
      if (document.hidden && wakeEnabled) { try { recognition?.stop(); } catch {} setStatus('La escucha se pausó en segundo plano. Regresa a la aplicación para reanudarla.'); }
      else if (!document.hidden && wakeEnabled && recognition) { try { recognition.start(); setStatus('Escuchando en primer plano. Di «' + prefs.wakeWord + '».'); } catch {} }
    });
    keepScreenAwake();
  }
  async function onUserChanged() {
    prefs = readPrefs(); const currentUserId = getUser()?.id || 'guest';
    if (assistantSessionUserId !== currentUserId) initializeAssistantChats(currentUserId);
    else { const active = assistantChats.find(c => c.id === activeChatId); history = active?.messages ? active.messages.slice(-10) : restoreHistory(); }
    try { pendingActionClarification = localStorage.getItem(pendingActionKey()) === '1'; } catch { pendingActionClarification = false; } const sb = getSupabase();
    if (sb && getUser()) {
      const { data } = await sb.auth.getUser(), meta = data?.user?.user_metadata || {};
      prefs = { ...prefs, name:meta.assistant_name||prefs.name, wakeWord:meta.assistant_wake_word||prefs.wakeWord, closePhrases:Array.isArray(meta.assistant_close_phrases)?meta.assistant_close_phrases:(prefs.closePhrases||defaults.closePhrases), voice:meta.assistant_voice||prefs.voice, rate:Number(meta.assistant_rate??prefs.rate), volume:Number(meta.assistant_volume??prefs.volume), autoWake:false };
      persistPrefs();
    }
    renderPrefs(); const log = $('assistantMessages');
    if (log) log.innerHTML = '';
    if ($('assistantHeading')) $('assistantHeading').textContent = 'Conversar con ' + prefs.name;
    restoreConversationView();
    if ($('assistantWakeToggle')) { $('assistantWakeToggle').classList.remove('listening'); $('assistantWakeToggle').setAttribute('aria-label','Activar asistente'); $('assistantWakeToggle').title='Activar escucha «' + prefs.wakeWord + '»'; }
    prefs.autoWake = false;
  }
  if (!initialized) { setupEvents(); initialized = true; if ('speechSynthesis' in window) { refreshVoices(); window.speechSynthesis.onvoiceschanged = refreshVoices; } }
  return { onUserChanged, stop:stopRecognition, refreshVoices };
}
