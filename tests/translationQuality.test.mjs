import assert from 'node:assert/strict';
import test from 'node:test';

import {
  TRANSLATION_GLOSSARY,
  buildSystemPrompt,
  findTranslationQualityIssue,
} from '../functions/api/translate-letter.ts';
import { resolveReaderContentLanguage } from '../src/features/loveLetters/letterTranslationLogic.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

test('zh-CN prompt requires fluent Simplified Chinese, forbids foreign fragments and carries the glossary', () => {
  const prompt = buildSystemPrompt('zh-CN');
  assert.match(prompt, /natural, fluent/);
  assert.match(prompt, /Simplified Chinese/);
  for (const banned of ['Vietnamese', 'Japanese', 'Korean', 'pinyin']) {
    assert.match(prompt, new RegExp(banned));
  }
  assert.match(prompt, /"qingbuliang" must be translated as "清补凉"/);
  assert.match(prompt, /names, places, dates/);
  assert.match(prompt, /Do not add, remove, summarise or embellish/);

  const enPrompt = buildSystemPrompt('en');
  assert.match(enPrompt, /natural, warm, romantic English/);
  assert.match(enPrompt, /"清补凉" should be rendered as "qingbuliang"/);
  assert.equal(TRANSLATION_GLOSSARY.some((g) => g.zh === '清补凉'), true);
});

test('quality gate rejects the Vietnamese artefact seen in production', () => {
  assert.equal(
    findTranslationQualityIssue({
      targetLanguage: 'zh-CN',
      sourceText: 'Before I met you, those were just poetic words to me.',
      translatedText: 'trước遇见你之前，对我来说那些只是诗意的词句。',
    }),
    'foreignScript',
  );
});

test('quality gate rejects Japanese kana, Korean Hangul and tone-marked pinyin', () => {
  for (const bad of ['我爱你ありがとう', '我爱你사랑해', '我会一直陪着你（Wǒ huì yīzhí péizhe nǐ）']) {
    assert.equal(
      findTranslationQualityIssue({ targetLanguage: 'zh-CN', sourceText: 'x', translatedText: bad }),
      'foreignScript',
      bad,
    );
  }
});

test('quality gate rejects mistranslated qingbuliang and accepts 清补凉', () => {
  const sourceText = 'a late-night craving for qingbuliang shared side by side';
  for (const wrong of ['深夜一起分享的青布凉。', '分享一碗晚上的青布粱。']) {
    assert.equal(
      findTranslationQualityIssue({ targetLanguage: 'zh-CN', sourceText, translatedText: wrong }),
      'glossaryMismatch',
    );
  }
  assert.equal(
    findTranslationQualityIssue({
      targetLanguage: 'zh-CN',
      sourceText,
      translatedText: '深夜里并肩分享的一碗清补凉。',
    }),
    null,
  );
});

test('quality gate allows Latin personal names but rejects mostly-English output', () => {
  assert.equal(
    findTranslationQualityIssue({
      targetLanguage: 'zh-CN',
      sourceText: 'My love Yuexia',
      translatedText: '我的爱人 Yuexia，人们常常认为浪漫在于宏大的举动。',
    }),
    null,
  );
  assert.equal(
    findTranslationQualityIssue({
      targetLanguage: 'zh-CN',
      sourceText: 'x',
      translatedText: 'This is still mostly English 爱',
    }),
    'tooMuchLatin',
  );
  // English output is not subject to the Chinese script gate.
  assert.equal(
    findTranslationQualityIssue({ targetLanguage: 'en', sourceText: '清补凉', translatedText: 'Café' }),
    null,
  );
});

test('Open When badge language follows the selected Original / translated view', () => {
  assert.equal(
    resolveReaderContentLanguage({ isShowingTranslation: true, originalLanguage: 'en', targetLanguage: 'zh-CN' }),
    'zh-CN',
  );
  assert.equal(
    resolveReaderContentLanguage({ isShowingTranslation: false, originalLanguage: 'en', targetLanguage: 'zh-CN' }),
    'en',
  );
  assert.equal(
    resolveReaderContentLanguage({ isShowingTranslation: true, originalLanguage: 'zh-CN', targetLanguage: 'en' }),
    'en',
  );
});

test('every Open When preset and the custom template exist in English and Simplified Chinese', () => {
  const presets = Object.keys(en.loveLetters.openWhenPresets).sort();
  assert.deepEqual(Object.keys(zhCN.loveLetters.openWhenPresets).sort(), presets);
  assert.equal(presets.length, 6);
  for (const key of presets) {
    assert.match(zhCN.loveLetters.openWhenPresets[key], /[\u4e00-\u9fff]/);
    assert.match(en.loveLetters.openWhenPresets[key], /^Open when/);
  }
  assert.match(en.loveLetters.openWhenCustomDisplay, /\{\{occasion\}\}/);
  assert.match(zhCN.loveLetters.openWhenCustomDisplay, /\{\{occasion\}\}/);
});
