// Editor di codice leggero: textarea + evidenziazione sintassi + numeri di riga
import { esc } from './ui.js';

const SQL_KW = /\b(CREATE|TABLE|IF|NOT|EXISTS|PRIMARY|KEY|FOREIGN|REFERENCES|UNIQUE|NULL|DEFAULT|CONSTRAINT|ON|DELETE|UPDATE|CASCADE|SET|INSERT|INTO|VALUES|SELECT|FROM|WHERE|AND|OR|DROP|ALTER|ADD|INDEX|CHECK|ENGINE|PRAGMA|AUTO_INCREMENT|AUTOINCREMENT|JOIN|LEFT|RIGHT|INNER|GROUP|BY|ORDER|AS|IN|IS|LIMIT)\b/gi;
const SQL_TY = /\b(INTEGER|INT|BIGINT|SMALLINT|SERIAL|BIGSERIAL|VARCHAR|CHAR|TEXT|DATE|TIMESTAMP|DATETIME|TIME|BOOLEAN|BOOL|DECIMAL|NUMERIC|REAL|FLOAT|DOUBLE|TINYINT|BLOB|JSON|JSONB|UUID)\b/gi;

function hlSQL(src) {
  // tokenizza commenti e stringhe prima
  return src.split(/(--[^\n]*|'(?:[^']|'')*')/g).map((part, i) => {
    if (i % 2) return part.startsWith('--') ? `<span class="t-com">${esc(part)}</span>` : `<span class="t-str">${esc(part)}</span>`;
    return esc(part).replace(SQL_KW, '<span class="t-kw">$&</span>').replace(SQL_TY, '<span class="t-ty">$&</span>').replace(/\b\d+(\.\d+)?\b/g, '<span class="t-num">$&</span>');
  }).join('');
}

function hlDSL(src) {
  return src.split('\n').map(line => {
    const ci = line.search(/(^|\s)(#|\/\/)/);
    let code = ci >= 0 ? line.slice(0, ci) : line, com = ci >= 0 ? line.slice(ci) : '';
    let h = esc(code)
      .replace(/^(\s*)(weak\s+entity|entity|relation|isa)\b/, '$1<span class="t-kw">$2</span>')
      .replace(/\b([01N])\.\.([1N])(!?)/g, '<span class="t-num">$1..$2$3</span>')
      .replace(/\((total|partial)|(exclusive|overlap)\)/g, (m) => `<span class="t-ty">${m}</span>`)
      .replace(/^(\s*)([*?+]+)/, '$1<span class="t-mark">$2</span>')
      .replace(/\b(INTEGER|INT|VARCHAR|CHAR|TEXT|DATE|TIMESTAMP|DATETIME|BOOLEAN|DECIMAL|NUMERIC|REAL|FLOAT|UUID)\b(\([\d,]+\))?/gi, '<span class="t-ty">$&</span>')
      .replace(/-&gt;/g, '<span class="t-kw">-&gt;</span>');
    return h + (com ? `<span class="t-com">${esc(com)}</span>` : '');
  }).join('\n');
}

export class CodeEditor {
  constructor(host, { lang = 'text', value = '', readOnly = false, onInput, placeholder = '' } = {}) {
    this.lang = lang; this.onInput = onInput;
    host.classList.add('code-ed', 'lang-' + lang);
    host.innerHTML = `<div class="ce-gutter"></div><div class="ce-body"><pre class="ce-hl" aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" ${readOnly ? 'readonly' : ''} placeholder="${esc(placeholder)}"></textarea></div>`;
    this.ta = host.querySelector('textarea');
    this.hl = host.querySelector('.ce-hl');
    this.gut = host.querySelector('.ce-gutter');
    this.ta.value = value;
    this.ta.addEventListener('input', () => { this.paint(); this.onInput?.(this.ta.value); });
    this.ta.addEventListener('scroll', () => this.sync());
    this.ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const { selectionStart: s, selectionEnd: en, value: v } = this.ta;
        this.ta.value = v.slice(0, s) + '  ' + v.slice(en);
        this.ta.selectionStart = this.ta.selectionEnd = s + 2;
        this.ta.dispatchEvent(new Event('input'));
      }
      e.stopPropagation(); // le scorciatoie del canvas non devono scattare mentre si scrive
    });
    this.paint();
  }
  get value() { return this.ta.value; }
  set value(v) {
    if (v === this.ta.value) return;
    const { selectionStart, selectionEnd, scrollTop } = this.ta;
    this.ta.value = v; this.paint();
    if (document.activeElement === this.ta) { this.ta.selectionStart = selectionStart; this.ta.selectionEnd = selectionEnd; }
    this.ta.scrollTop = scrollTop; this.sync();
  }
  focused() { return document.activeElement === this.ta; }
  markErrors(lines) { this.errLines = new Set(lines); this.paintGutter(); }
  paint() {
    const v = this.ta.value;
    this.hl.innerHTML = (this.lang === 'sql' ? hlSQL(v) : this.lang === 'dsl' ? hlDSL(v) : esc(v)) + '\n';
    this.paintGutter(); this.sync();
  }
  paintGutter() {
    const n = this.ta.value.split('\n').length;
    let s = '';
    for (let i = 1; i <= n; i++) s += `<span class="${this.errLines?.has(i) ? 'err' : ''}">${i}</span>`;
    this.gut.innerHTML = s;
  }
  sync() { this.hl.scrollTop = this.ta.scrollTop; this.hl.scrollLeft = this.ta.scrollLeft; this.gut.scrollTop = this.ta.scrollTop; }
}
