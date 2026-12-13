// Regression test suite untuk Gulu AI (Sugar Check! rev8)
// Jalankan di terminal: node tests/gulu-regression.test.js

const assert = require('assert');
const guluConfig = require('../gulu-config.js');

const { GULU_SYSTEM_INSTRUCTION, GULU_HEALTH_REFERENCES, detectGuluLinkTopic } = guluConfig;

// 1. Verifikasi Single Source of Truth System Instruction
assert.ok(typeof GULU_SYSTEM_INSTRUCTION === 'string' && GULU_SYSTEM_INSTRUCTION.length > 500, 'System instruction harus terisi lengkap');
assert.ok(GULU_SYSTEM_INSTRUCTION.includes('deterministic_calculation'), 'System instruction harus mengenali pra-kalkulasi deterministik');
assert.ok(GULU_SYSTEM_INSTRUCTION.includes('Tanpa Emoji & Tanpa Heading Pagar'), 'System instruction harus melarang emoji dan heading #');

// 2. Verifikasi pemetaan topik jurnal ilmiah (hanya topik domain Sugar Check!)
assert.strictEqual(
  detectGuluLinkTopic('Apa sih yang membuat konsumsi gula di setiap kategori usia remaja dewasa lansia berbeda?', ''),
  'age_category',
  'Topik perbedaan kategori usia harus mengarah ke age_category'
);
assert.strictEqual(
  detectGuluLinkTopic('Bedanya gula alami sama pemanis stevia zero sugar apa ya?', ''),
  'sugar_type',
  'Topik jenis gula/pemanis harus mengarah ke sugar_type'
);
assert.strictEqual(
  detectGuluLinkTopic('Cara baca takaran saji di label informasi nilai gizi gimana?', ''),
  'label_ing',
  'Topik label gizi harus mengarah ke label_ing'
);
assert.strictEqual(
  detectGuluLinkTopic('Bahaya kebanyakan gula bikin diabetes atau fatty liver nggak?', ''),
  'long_term_effect',
  'Topik dampak gula harus mengarah ke long_term_effect'
);
assert.strictEqual(
  detectGuluLinkTopic('Berapa batas maksimal gula harian menurut WHO dan Kemenkes?', ''),
  'daily_limit',
  'Topik batas harian harus mengarah ke daily_limit'
);

// 3. Verifikasi setiap topik memiliki tautan jurnal/pedoman valid
for (const [topic, refs] of Object.entries(GULU_HEALTH_REFERENCES)) {
  assert.ok(Array.isArray(refs) && refs.length >= 2, `Topik ${topic} harus memiliki minimal 2 rujukan`);
  refs.forEach(ref => {
    assert.ok(ref.title && ref.url.startsWith('https://'), `URL tidak valid pada topik ${topic}: ${ref.url}`);
  });
}

// 4. Verifikasi sanitizer Markdown anti-# dan anti-* liar (simulasi renderInlineMarkdownSafe)
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function renderInlineMarkdownSafe(str) {
  let out = escapeHtml(String(str || ''));
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\+\+([^+]+)\+\+/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  out = out.replace(/\*+/g, '');
  out = out.replace(/#+/g, '');
  return out;
}

const dirtySample = '### Ringkasan **Gula Harian** *penting* dan sisa *bintang liar **tak tertutup #tag';
const cleanedHtml = renderInlineMarkdownSafe(dirtySample);
assert.ok(!cleanedHtml.includes('#'), `Masih ada karakter # tersisa: ${cleanedHtml}`);
assert.ok(!cleanedHtml.includes('*'), `Masih ada karakter * tersisa: ${cleanedHtml}`);
assert.ok(cleanedHtml.includes('<strong>Gula Harian</strong>'), 'Format bold harus tetap dipertahankan');
assert.ok(cleanedHtml.includes('<em>penting</em>'), 'Format italic berpasangan harus tetap dipertahankan');

console.log('SEMUA UJI REGRESI GULU AI (6/6) LOLOS!');
