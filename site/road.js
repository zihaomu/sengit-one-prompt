const $ = id => document.getElementById(id);
const messages = Array.from(document.querySelectorAll('[data-en]'), node => [node,node.textContent]);
let english = false;
function language(en) {
  english = en;
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  $('lang').textContent = en ? '中文' : 'EN';
  for (const [node, zh] of messages) node.textContent = en ? node.dataset.en : zh;
}
const url = new URL(location.href);
language(url.searchParams.has('lang') ? url.searchParams.get('lang') === 'en' : !navigator.language.startsWith('zh'));
$('lang').onclick = () => {
  language(!english);
  const next = new URL(location.href);
  next.searchParams.set('lang', english ? 'en' : 'zh');
  history.replaceState(null, '', next);
};
$('copy').onclick = async () => {
  const target = $('original');
  try {
    await navigator.clipboard.writeText(target.textContent);
    $('copy').firstElementChild.textContent = english ? 'Copied' : '已复制';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(target);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    $('copy').firstElementChild.textContent = english ? 'Press Ctrl/Cmd+C' : '请按 Ctrl / ⌘ + C';
  }
  setTimeout(() => language(english), 2200);
};

const values = __SERIES__;
const max = 1048576;
const x = index => index / (values.length - 1);
const y = index => 1 - values[index] / max;
const trace = values.map((v,i) => (i ? 'L' : 'M') + (1000*x(i)).toFixed(2) + ' ' + (260*y(i)).toFixed(2)).join(' ');
$('trace').setAttribute('d', trace);
$('fill').setAttribute('d', trace + ' L1000 260 H0 Z');
$('limit').setAttribute('d', 'M0 195 H' + (1000*x(__SWITCH__)) + ' V1 H1000');
const sample = $('sample');
function show() {
  const i = Number(sample.value)-1;
  $('idx').textContent = i+1;
  $('tokens').textContent = values[i].toLocaleString('en-US');
  $('cursor').style.left = x(i)*100 + '%';
  $('cursor').firstChild.style.top = y(i)*100 + '%';
  sample.setAttribute('aria-valuetext', (i+1)+' / '+values.length+' · '+ values[i]+' tokens');
}
sample.addEventListener('input',show);
sample.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const box = sample.getBoundingClientRect();
  sample.value = 1 + Math.round((e.clientX-box.left) / box.width * (values.length-1));
  show();
});
show();

// Start the muted recording on the visitor's click. Native controls remain available.
document.querySelector('.watch').addEventListener('click', () => {
  document.querySelector('video').play().catch(() => {});
});
