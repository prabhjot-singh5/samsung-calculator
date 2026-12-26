(() => {
  const expressionEl = document.querySelector('#expression');
  const resultEl = document.querySelector('#result');
  const operandCountEl = document.querySelector('#operand-count');
  const appEl = document.querySelector('.app');
  const historyKey = 'simple-calculator-history-v1';
  const themeKey = 'simple-calculator-theme-v1';
  let expression = '';
  let justEvaluated = false;
  let degrees = true;
  let history = readHistory();

  function readHistory() {
    try { const data = JSON.parse(localStorage.getItem(historyKey) || '[]'); return Array.isArray(data) ? data.slice(0, 60) : []; }
    catch { return []; }
  }
  function saveHistory() {
    try { localStorage.setItem(historyKey, JSON.stringify(history.slice(0, 60))); } catch { /* Storage can be unavailable in private browsing. */ }
    renderHistory();
  }
  function pretty(value) { return value.replaceAll('*', '×').replaceAll('/', '÷').replaceAll('-', '−').replaceAll('pi', 'π'); }
  function formatNumber(value) {
    if (!Number.isFinite(value)) throw new Error('That result is outside the available range.');
    if (Object.is(value, -0)) value = 0;
    const rounded = Number(value.toPrecision(11));
    const abs = Math.abs(rounded);
    if (abs !== 0 && (abs >= 1e12 || abs < 1e-7)) return rounded.toExponential(5).replace(/\.0+e/, 'e').replace(/(\.\d*?)0+e/, '$1e').replace('e+', 'e');
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 11, useGrouping: true }).format(rounded);
  }
  function tokenize(source) {
    const tokens = [];
    let i = 0;
    while (i < source.length) {
      const rest = source.slice(i);
      if (/^\s/.test(rest)) { i++; continue; }
      const number = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
      if (number) { tokens.push({type:'number', value:Number(number[0])}); i += number[0].length; continue; }
      const name = rest.match(/^(?:sin|cos|tan|log|ln|sqrt|square|reciprocal|pi|e)/i);
      if (name) {
        const word = name[0].toLowerCase();
        if (word === 'pi') tokens.push({type:'number',value:Math.PI});
        else if (word === 'e') tokens.push({type:'number',value:Math.E});
        else tokens.push({type:'function',value:word});
        i += name[0].length; continue;
      }
      const ch = source[i];
      if ('+-*/^()%'.includes(ch)) { tokens.push({type:ch}); i++; continue; }
      throw new Error('Check the expression and try again.');
    }
    return tokens;
  }
  function calculate(source) {
    const tokens = tokenize(source); let at = 0;
    const peek = () => tokens[at]?.type;
    const take = () => tokens[at++];
    const expect = type => { if (peek() !== type) throw new Error('Check the expression and try again.'); take(); };
    function primary() {
      if (peek() === '+') { take(); return primary(); }
      if (peek() === '-') { take(); return -primary(); }
      if (peek() === 'number') return take().value;
      if (peek() === '(') { take(); const value = sum(); expect(')'); return value; }
      if (peek() === 'function') {
        const fn = take().value;
        const x = primary();
        if (fn === 'sqrt') return Math.sqrt(x);
        if (fn === 'square') return x*x;
        if (fn === 'reciprocal') return 1/x;
        if (fn === 'log') return Math.log10(x);
        if (fn === 'ln') return Math.log(x);
        const angle = degrees ? x * Math.PI / 180 : x;
        if (fn === 'sin') return Math.sin(angle);
        if (fn === 'cos') return Math.cos(angle);
        if (fn === 'tan') return Math.tan(angle);
      }
      throw new Error('Enter a number to continue.');
    }
    function power() { let x = primary(); if (peek() === '^') { take(); x = x ** power(); } return x; }
    function product() {
      let x = power();
      while (['*','/','%'].includes(peek())) {
        const op = take().type; const y = power();
        if ((op === '/' || op === '%') && y === 0) throw new Error('Cannot divide by zero.');
        x = op === '*' ? x*y : op === '/' ? x/y : x%y;
      }
      return x;
    }
    function sum() { let x = product(); while (peek() === '+' || peek() === '-') { const op = take().type; const y = product(); x = op === '+' ? x+y : x-y; } return x; }
    if (!tokens.length) return 0;
    const value = sum();
    if (at !== tokens.length) throw new Error('Check the expression and try again.');
    return value;
  }
  function refresh() {
    expressionEl.textContent = pretty(expression);
    const operandCount = expression ? (tokenize(expression).filter(token => token.type === 'number').length) : 0;
    operandCountEl.textContent = operandCount ? String(operandCount) : '';
    operandCountEl.setAttribute('aria-label', `${operandCount} ${operandCount === 1 ? 'number' : 'numbers'} in expression`);
    appEl.classList.remove('error');
    if (!expression) { resultEl.textContent = ''; return; }
    try {
      const value = calculate(expression);
      resultEl.textContent = formatNumber(value);
    } catch (error) {
      resultEl.textContent = '';
      if (error.message.includes('divide by zero') || error.message.includes('outside')) appEl.classList.add('error');
    }
  }
  function endsInValue() { return /(?:\d|\)|pi|e)$/i.test(expression); }
  function append(value) {
    if (justEvaluated && /[\d.]|pi|e|\(/i.test(value)) expression = '';
    justEvaluated = false;
    const isOp = ['+','-','*','/','^'].includes(value);
    if (isOp) {
      if (!expression) { if (value === '-') expression = '-'; }
      else if (/[+\-*/^]$/.test(expression)) expression = expression.slice(0,-1) + value;
      else expression += value;
    } else if (value === '.') {
      const tail = expression.split(/[+\-*/^()%]/).pop();
      if (!tail.includes('.')) expression += tail ? '.' : '0.';
    } else if (/^\d$/.test(value)) {
      if (expression.endsWith(')') || /(?:pi|e)$/i.test(expression)) expression += '*';
      const tail = expression.split(/[+\-*/^()%]/).pop();
      if (tail === '0' && value !== '0') expression = expression.slice(0,-1) + value;
      else expression += value;
    } else if (value === '(') {
      if (endsInValue()) expression += '*';
      expression += '(';
    } else if (value === ')') {
      const opens = (expression.match(/\(/g)||[]).length, closes = (expression.match(/\)/g)||[]).length;
      if (opens > closes && endsInValue()) expression += ')';
    } else expression += value;
    refresh();
  }
  function clear() { expression = ''; justEvaluated = false; refresh(); }
  function deleteLast() {
    justEvaluated = false;
    const fn = expression.match(/(?:sin|cos|tan|log|ln|sqrt|square|reciprocal)\($/);
    expression = fn ? expression.slice(0,-fn[0].length) : expression.slice(0,-1);
    refresh();
  }
  function applyFunction(fn) {
    if (!expression || /[+*/^\-]$/.test(expression)) return;
    expression = `${fn}(${expression})`; justEvaluated = false; refresh();
  }
  function percent() {
    const match = expression.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i);
    if (match) expression = expression.slice(0,-match[0].length) + `(${match[0]}/100)`;
    else if (expression.endsWith(')')) expression = `(${expression})/100`;
    justEvaluated = false; refresh();
  }
  function sign() {
    if (!expression) { expression = '-'; }
    else if (/[-+*/^]$/.test(expression)) expression += '-';
    else expression = `-(${expression})`;
    justEvaluated = false; refresh();
  }
  function parentheses() {
    const opens = (expression.match(/\(/g) || []).length;
    const closes = (expression.match(/\)/g) || []).length;
    append(opens > closes && endsInValue() ? ')' : '(');
  }
  function equals() {
    if (!expression) return;
    try {
      const value = calculate(expression); const answer = formatNumber(value);
      history.unshift({ expression: pretty(expression), answer }); history = history.slice(0,60); saveHistory();
      expression = String(Number(value.toPrecision(12))); justEvaluated = true; refresh();
    } catch (error) { appEl.classList.add('error'); }
  }
  document.querySelector('#keys').addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button) return;
    const {action,value} = button.dataset;
    if (action === 'clear') clear();
    else if (action === 'delete') deleteLast();
    else if (action === 'equals') equals();
    else if (action === 'percent') percent();
    else if (action === 'sign') sign();
    else if (action === 'parentheses') parentheses();
    else if (action === 'function') applyFunction(value);
    else if (action === 'constant') {
      const constant = value === 'π' ? 'pi' : 'e';
      if (endsInValue()) expression += '*';
      expression += constant; justEvaluated = false; refresh();
    }
    else append(value.replace('×','*').replace('÷','/').replace('−','-'));
  });
  document.querySelector('#scientific-toggle').addEventListener('click', () => {
    const row = document.querySelector('#scientific-row'); row.hidden = !row.hidden;
    document.body.classList.toggle('scientific-open', !row.hidden);
    document.querySelector('#scientific-toggle').setAttribute('aria-pressed', String(!row.hidden));
  });
  const panel = document.querySelector('#history-panel');
  function setHistoryOpen(open) {
    document.body.classList.toggle('history-open', open); panel.setAttribute('aria-hidden', String(!open));
    if (open) document.querySelector('#history-close').focus();
  }
  document.querySelector('#history-toggle').addEventListener('click', () => setHistoryOpen(true));
  document.querySelector('#history-close').addEventListener('click', () => setHistoryOpen(false));
  document.querySelector('#scrim').addEventListener('click', () => setHistoryOpen(false));
  document.querySelector('#clear-history').addEventListener('click', () => { history = []; saveHistory(); });
  document.querySelector('#history-list').addEventListener('click', event => {
    const entry = event.target.closest('[data-index]'); if (!entry) return;
    const item = history[Number(entry.dataset.index)]; if (item) { expression = item.expression.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-').replaceAll('π','pi'); justEvaluated = true; refresh(); setHistoryOpen(false); }
  });
  function renderHistory() {
    const list = document.querySelector('#history-list');
    document.querySelector('#history-dot').classList.toggle('visible', history.length > 0);
    if (!history.length) { list.innerHTML = '<div class="empty-history">Your calculations will appear here.</div>'; return; }
    list.innerHTML = history.map((item,index) => `<button class="history-entry" data-index="${index}" type="button"><div class="history-expression">${escapeHTML(item.expression)}</div><div class="history-answer">${escapeHTML(item.answer)}</div></button>`).join('');
  }
  function escapeHTML(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  document.querySelector('#angle-toggle').addEventListener('click', event => { degrees = !degrees; event.currentTarget.textContent = degrees ? 'DEG' : 'RAD'; refresh(); });
  function setTheme(dark, persist = true) {
    document.body.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('#theme-icon').textContent = dark ? '☀' : '☾';
    document.querySelector('#theme-label').textContent = dark ? 'Light mode' : 'Dark mode';
    document.querySelector('#theme-toggle').setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} mode`);
    document.querySelector('#theme-toggle').setAttribute('aria-pressed', String(dark));
    document.querySelector('#theme-color').setAttribute('content', dark ? '#17181d' : '#f7f6fb');
    if (persist) { try { localStorage.setItem(themeKey, dark ? 'dark' : 'light'); } catch { /* Storage can be unavailable in private browsing. */ } }
  }
  document.querySelector('#theme-toggle').addEventListener('click', () => setTheme(document.body.dataset.theme !== 'dark'));
  let savedTheme = 'light';
  try { savedTheme = localStorage.getItem(themeKey) || 'light'; } catch { /* Use the light theme when storage is unavailable. */ }
  setTheme(savedTheme === 'dark', false);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { setHistoryOpen(false); return; }
    if (document.body.classList.contains('history-open')) return;
    if (/^\d$/.test(event.key) || event.key === '.') append(event.key);
    else if (event.key === '+') append('+'); else if (event.key === '-') append('-');
    else if (event.key === '*') append('*'); else if (event.key === '/') { event.preventDefault(); append('/'); }
    else if (event.key === '(' || event.key === ')') append(event.key);
    else if (event.key === 'Enter' || event.key === '=') { event.preventDefault(); equals(); }
    else if (event.key === 'Backspace') deleteLast(); else if (event.key === 'Escape' || event.key === 'Delete') clear();
  });
  renderHistory(); refresh();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
})();
