'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const engine = globalThis.SubtitleTiming;
  const sample = [
    '1', '00:00:00,500 --> 00:00:03,200', 'The first train leaves at sunrise.', '',
    '2', '00:00:03,400 --> 00:00:05,800', 'चाय अभी गरम है।', '',
    '3', '00:00:05,500 --> 00:00:08,100', 'Which platform is it?', '',
    '4', '00:00:08,400 --> 00:00:09,000', 'Six.', '',
    '5', '00:00:09,300 --> 00:00:12,100', 'अपना कैमरा मत भूलना।', '',
    '6', '00:00:12,300 --> 00:00:15,000', 'The light is perfect today.', ''
  ].join('\n');

  const hindi = {
    private:'फ़ाइल आपके डिवाइस पर रहती है', title:'सबटाइटल का समय जाँचें',
    intro:'ओवरलैप और पढ़ने की गति जाँचें। सभी सबटाइटल का समय एक साथ बदलें।',
    sample:'नमूना खोलें', open:'SRT या VTT खोलें', demo:'नमूना', clear:'सही', review:'जाँचें',
    shift:'सभी का समय बदलें', later:'देर से', earlier:'पहले', reset:'रीसेट', download:'कॉपी डाउनलोड करें',
    captions:'सबटाइटल', filter:'सिर्फ़ गड़बड़ियाँ', report:'रिपोर्ट सहेजें', range:'शुरू → खत्म',
    text:'सबटाइटल', check:'जाँच', prev:'पिछला', next:'अगला', help:'क्या जाँचा जाता है?',
    limits:'अगर दो सबटाइटल साथ दिखते हैं, उनका क्रम या समय गलत है, या एक सेकंड में 20 से ज़्यादा अक्षर पढ़ने पड़ते हैं तो यहाँ चेतावनी दिखेगी। 800 मिलीसेकंड से कम या 7 सेकंड से अधिक समय भी जाँचा जाता है।',
    info:'अगर सबटाइटल आधा सेकंड देर से आ रहे हैं, तो “पहले” चुनकर 500 लिखें। सभी का समय एक साथ बदलने से ओवरलैप ठीक नहीं होगा। रिपोर्ट में मूल फ़ाइल की जाँच है।',
    drop:'UTF-8 वाली SRT या VTT फ़ाइल यहाँ छोड़ें · अधिकतम 5 MiB'
  };
  const english = Object.fromEntries(Array.from(document.querySelectorAll('[data-i]'), el => [el.dataset.i, el.textContent]));
  english.limits = 'Checks include malformed timestamps, invalid durations, out-of-order captions and overlaps. Review cues shorter than 800 ms, longer than 7 seconds or faster than 20 characters per second.';
  english.info = 'If captions appear half a second late, choose Earlier and enter 500 ms. A global shift preserves overlaps and gaps. The JSON report covers the original file.';
  const pageSize = 50;
  let hi = false, source, filename, data, byCue, offset, page, onlyIssues, sampleOpen;
  let first, last, blocked, loadId = 0;
  const tr = (en, hindiText) => hi ? hindiText : en;
  function notice(id, message) {
    $(id).textContent = message;
    $(id).hidden = !message;
  }
  function clock(ms, full = true) {
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    const hh = Math.floor(ms / 3600000);
    return (hh || full ? pad(hh) + ':' : '') + pad(Math.floor(ms / 60000) % 60) +
      ':' + pad(Math.floor(ms / 1000) % 60) + (full ? '.' + pad(ms % 1000, 3) : '');
  }
  function element(tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  }
  function issueText(issue) {
    if (!hi) return issue.message;
    const overlap = /cue (\d+) by (\d+) ms/.exec(issue.message);
    const names = {
      overlap: overlap ? 'नंबर ' + overlap[1] + ' के साथ ' + overlap[2] + ' ms ओवरलैप।' : 'समय ओवरलैप करता है।',
      duration:'खत्म होने का समय शुरू होने के बाद होना चाहिए।', order:'समय क्रम से बाहर है।',
      short:'800 ms से कम समय।', long:'7 सेकंड से अधिक समय।', speed:'20 अक्षर प्रति सेकंड से ज़्यादा।',
      malformed:'फ़ॉर्मैट जाँचें। ' + issue.message
    };
    return names[issue.code] || issue.message;
  }

  function openText(text, name, demo) {
    const result = engine.analyze(text);
    data = result;
    source = text;
    filename = name;
    sampleOpen = demo;
    page = 0;
    onlyIssues = false;
    byCue = new Map();
    for (const issue of data.issues) {
      if (!byCue.has(issue.index)) byCue.set(issue.index, []);
      byCue.get(issue.index).push(issue);
    }
    blocked = data.issues.some(i => i.code === 'malformed' || i.code === 'duration');
    first = data.cues.length ? Infinity : 0;
    last = 0;
    for (const cue of data.cues) {
      first = Math.min(first, cue.start);
      last = Math.max(last, cue.start, cue.end);
    }
    $('ms').value = '0';
    $('direction').value = '1';
    notice('loadError', '');
    $('status').textContent = '';
    render();
  }

  function render() {
    document.documentElement.lang = hi ? 'hi' : 'en';
    $('lang').textContent = tr('हिन्दी', 'English');
    $('lang').lang = hi ? 'en' : 'hi';
    $('ms').setAttribute('aria-label', tr('Milliseconds', 'मिलीसेकंड'));
    $('direction').setAttribute('aria-label', tr('Direction', 'दिशा'));
    for (const el of document.querySelectorAll('[data-i]')) el.textContent = (hi ? hindi : english)[el.dataset.i];
    $('demo').hidden = sampleOpen === false;
    $('sample').hidden = sampleOpen;
    $('name').textContent = filename;
    const n = data.cues.length, k = data.issues.length;
    $('count').textContent = n + tr(n === 1 ? ' cue' : ' cues', ' सबटाइटल');
    $('flags').textContent = k + tr(k === 1 ? ' issue' : ' issues', k === 1 ? ' गड़बड़ी' : ' गड़बड़ियाँ');
    $('flags').classList.toggle('clean', k === 0);
    const problems = byCue.get(null) || [];
    notice('problems', problems.slice(0, 20).map(i => tr('Line ', 'पंक्ति ') + i.line + ' · ' + issueText(i)).join('  ') +
      (problems.length > 20 ? tr(' See report for all errors.', ' पूरी रिपोर्ट डाउनलोड करें।') : ''));
    preview();
  }

  function preview() {
    const amount = $('ms').valueAsNumber;
    const delta = amount * Number($('direction').value);
    let error = '';
    if (blocked) error = tr('Fix malformed cues or invalid durations in the source before exporting.', 'कॉपी बनाने से पहले मूल फ़ाइल में फ़ॉर्मैट और समय ठीक करें।');
    else if (!Number.isInteger(amount) || amount < 0 || amount > 86400000) error = tr('Enter a whole number from 0 to 86,400,000 ms.', '0 से 86,400,000 तक कोई पूर्ण संख्या डालें।');
    else if (first + delta < 0) error = tr('The first caption would start before zero. Maximum earlier shift is ', 'शुरुआत शून्य से पहले होगी। आप अधिकतम इतना पहले कर सकते हैं — ') + first + ' ms.';
    else if (!Number.isSafeInteger(last + delta)) error = tr('Time exceeds the supported range.', 'समय बहुत बड़ा है।');
    notice('error', error);
    $('download').disabled = !!error;
    offset = error ? 0 : delta;
    $('preview').textContent = offset ? (offset > 0 ? '+' : '−') + Math.abs(offset) + ' ms' : tr('Original', 'मूल समय');
    $('status').textContent = '';
    timeline();
    rows();
  }

  function timeline() {
    const ruler = $('ruler'), strip = $('strip');
    ruler.replaceChildren();
    strip.replaceChildren();
    const end = Math.max(1000, last + offset);
    for (let i = 0; i < 5; i++) ruler.append(element('span', '', clock(Math.floor(i * end / 4), false)));
    // Merge spans that would render into the same pixel on a long timeline.
    const resolution = 1600;
    const bands = [new Uint8Array(resolution), new Uint8Array(resolution)];
    for (const cue of data.cues) {
      const a = Math.min(resolution - 1, Math.floor((cue.start + offset) * resolution / end));
      const b = Math.ceil((cue.end + offset) * resolution / end);
      bands[byCue.has(cue.index) ? 1 : 0].fill(1, a, Math.max(a + 1, b));
    }
    for (const [row, band] of bands.entries()) {
      for (let a = 0; a < resolution;) {
        if (!band[a]) { a++; continue; }
        let b = a + 1;
        while (band[b]) b++;
        const bar = element('i', row ? 'warn' : '', '');
        bar.style.left = (a / resolution * 100) + '%';
        bar.style.width = 'max(2px,' + ((b - a) / resolution * 100) + '%)';
        strip.append(bar);
        a = b;
      }
    }
  }

  function rows() {
    $('filter').setAttribute('aria-pressed', String(onlyIssues));
    const list = onlyIssues ? data.cues.filter(c => byCue.has(c.index)) : data.cues;
    const container = $('rows');
    container.replaceChildren();
    for (const cue of list.slice(page * pageSize, (page + 1) * pageSize)) {
      const row = element('div', 'row', '');
      const text = element('span', 'cap', cue.text);
      text.dir = 'auto';
      const checks = element('div', 'check', '');
      const issues = byCue.get(cue.index) || [];
      for (const issue of issues) checks.append(element('div', 'warning', issueText(issue)));
      if (!issues.length) checks.append(element('span', 'good', tr('✓ Clear', '✓ सही')));
      row.append(element('span', 'num', String(cue.index).padStart(2, '0')),
        element('span', 'range', clock(cue.start + offset) + ' → ' + clock(cue.end + offset)), text, checks);
      container.append(row);
    }
    if (!list.length) container.append(element('p', 'none', !data.cues.length ? tr('No readable cues.', 'सबटाइटल नहीं मिले।') : tr('No flagged captions.', 'सभी सबटाइटल सही हैं।')));
    $('pages').hidden = list.length <= pageSize;
    $('page').textContent = (page + 1) + ' / ' + Math.ceil(list.length / pageSize);
    $('prev').disabled = page === 0;
    $('next').disabled = (page + 1) * pageSize >= list.length;
  }

  async function readFile(file) {
    const attempt = ++loadId;
    if (!file || !/\.(srt|vtt)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      notice('loadError', tr('Choose one SRT or VTT file up to 5 MiB. The previous preview is unchanged.', '5 MiB तक की एक SRT या VTT फ़ाइल चुनें। पुराना प्रीव्यू अभी दिख रहा है।'));
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      if (attempt !== loadId) return;
      const text = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes);
      if (text.includes('\0')) throw new Error();
      openText(text, file.name, false);
    } catch {
      notice('loadError', tr('Could not open the file. Save it as UTF-8 and try again.', 'फ़ाइल नहीं खुली। इसे UTF-8 में सेव करके दोबारा कोशिश करें।'));
    }
  }
  function save(name, body, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], {type:mime}));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    $('status').textContent = tr('Download requested for ', 'डाउनलोड के लिए फ़ाइल तैयार है — ') + name;
  }
  $('open').onclick = () => $('file').click();
  $('file').onchange = e => {
    const file = e.target.files[0];
    if (file) readFile(file);
    e.target.value = '';
  };
  $('lang').onclick = () => { hi = !hi; render(); };
  $('sample').onclick = () => { loadId++; openText(sample, 'station.srt', true); };
  $('filter').onclick = () => { page = 0; onlyIssues = !onlyIssues; rows(); };
  $('direction').onchange = $('ms').oninput = preview;
  $('reset').onclick = () => { $('ms').value = '0'; $('direction').value = '1'; preview(); };
  function turn(step) {
    page += step;
    rows();
    document.querySelector('.linehead').scrollIntoView({block:'start'});
  }
  $('prev').onclick = () => turn(-1);
  $('next').onclick = () => turn(1);
  $('report').onclick = () => {
    const result = {file:filename, format:data.format, cueCount:data.cues.length, issues:data.issues};
    save(filename + '.json', JSON.stringify({results:[result],errors:[]}, null, 2), 'application/json');
  };
  $('download').onclick = () => {
    try {
      const base = filename.replace(/\.(vtt|srt)$/i, '');
      save(base + (offset ? '.shifted.' : '.copy.') + data.format, engine.shift(source, offset), 'text/plain;charset=utf-8');
    } catch (err) { notice('error', err.message); }
  };
  document.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
  document.addEventListener('drop', e => {
    e.preventDefault();
    document.body.classList.remove('drag');
    readFile(e.dataTransfer.files.length === 1 ? e.dataTransfer.files[0] : null);
  });
  openText(sample, 'station.srt', true);
})();
