// 컴시간 교사 시간표 받아 오기 (GitHub Actions가 평일 아침·오후에 실행)
// comci/schools.json 의 학교마다 컴시간 교사 시간표 화면(http://comci.net:4082/th)을 열어
// 모든 선생님의 이번 주·다음 주 시간표를 읽고 comci/<학교코드>.json 으로 저장한다.
// 컴시간이 주고받는 자료는 암호화돼 있어서, 사람이 보는 화면의 표를 그대로 읽는다.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const schools = JSON.parse(await fs.readFile('comci/schools.json', 'utf8'));

// 브라우저 안에서 실행: 학교코드를 넣고, 주(일자)마다 선생님을 하나씩 골라 표를 읽는다
async function scrape(code) {
  const W = ms => new Promise(r => setTimeout(r, ms));
  async function until(fn, ms = 10000) { const e = Date.now() + ms; while (Date.now() < e) { try { const v = fn(); if (v) return v } catch (x) {} await W(100) } return null }
  const sels = () => [...document.querySelectorAll('select')];
  const inp = await until(() => document.querySelector('input[type=text]'));
  const btn = [...document.querySelectorAll('button,input[type=button]')].find(b => /설정/.test(b.value || b.innerText));
  if (!inp || !btn) throw new Error('학교코드 입력칸을 찾지 못함');
  inp.value = code; btn.click();
  const tSel = await until(() => sels().find(s => [...s.options].some(o => /교사/.test(o.text)) && s.options.length > 2), 20000);
  if (!tSel) throw new Error('교사 목록을 불러오지 못함 (학교코드 확인)');
  const dSel = sels().find(s => [...s.options].some(o => /^\d\d-\d\d-\d\d/.test(o.text.trim())));
  const f = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const tbl = name => [...document.querySelectorAll('table')].find(t => t.rows[0] && t.rows[0].innerText.replace(/\s+/g, '').includes(name.replace(/\s+/g, '') + '시간표') && t.rows[1] && /월\(/.test(t.rows[1].innerText));
  function read(tb, mon) {
    const out = {}, hdr = [...tb.rows[1].cells].map(c => c.innerText.trim());
    for (let j = 1; j < hdr.length; j++) { const dt = new Date(mon); dt.setDate(mon.getDate() + j - 1); if (dt.getDate() !== +(hdr[j].match(/\((\d+)\)/) || [])[1]) return null; out[f(dt)] = {} }
    for (const r of [...tb.rows].slice(2)) {
      const cs = [...r.cells], p = (cs[0].innerText.match(/^(\d+)/) || [])[1]; if (!p) continue;
      cs.slice(1).forEach((c, j) => {
        const dt = new Date(mon); dt.setDate(mon.getDate() + j);
        const t = c.innerText.replace(/\s+/g, ' ').trim(); if (!t) return;
        const x = { t }; if (/255,\s*255,\s*102/.test(getComputedStyle(c).backgroundColor)) x.c = 1; // 노란 칸 = 바뀐 수업
        out[f(dt)][p] = x;
      });
    }
    return out;
  }
  const opts = [...tSel.options].filter(o => o.value && /^\d+\s/.test(o.text.trim()));
  const keys = new Map(), used = new Set();
  for (const o of opts) { let k = o.text.trim().replace(/^\d+\s*/, ''); while (used.has(k)) k += '+'; used.add(k); keys.set(o.value, k) } // 같은 표시 이름이면 + 를 붙여 구분
  const teachers = {};
  for (let i = 0; i < Math.min(2, dSel ? dSel.options.length : 0); i++) {
    dSel.value = dSel.options[i].value; dSel.dispatchEvent(new Event('change', { bubbles: true }));
    const [y, m, d] = dSel.options[i].text.trim().slice(0, 8).split('-').map(Number), mon = new Date(2000 + y, m - 1, d);
    for (const o of opts) {
      const name = o.text.trim().replace(/^\d+\s*/, '');
      tSel.value = o.value; tSel.dispatchEvent(new Event('change', { bubbles: true }));
      const days = await until(() => { const tb = tbl(name); return tb && read(tb, mon) });
      if (!days) throw new Error(`${name} 선생님 ${i + 1}주 시간표를 읽지 못함`);
      const k = keys.get(o.value); (teachers[k] = teachers[k] || { days: {} }); Object.assign(teachers[k].days, days);
    }
  }
  return teachers;
}

const browser = await chromium.launch();
let ok = 0;
for (const s of schools) {
  const page = await browser.newPage();
  try {
    await page.goto('http://comci.net:4082/th', { waitUntil: 'load', timeout: 60000 });
    const teachers = await page.evaluate(scrape, String(s.code));
    const n = Object.keys(teachers).length;
    if (!n) throw new Error('선생님이 없음');
    await fs.writeFile(`comci/${s.code}.json`, JSON.stringify({ school: String(s.code), schoolName: s.name || '', at: new Date().toISOString(), teachers }));
    console.log(`${s.code} ${s.name || ''}: 선생님 ${n}명`);
    ok++;
  } catch (e) {
    console.error(`${s.code} ${s.name || ''}: 실패 - ${e.message}`); // 실패하면 지난번 파일을 그대로 둔다
  } finally { await page.close() }
}
await browser.close();
if (!ok) process.exit(1);
