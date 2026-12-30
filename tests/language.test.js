import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initLanguage, translate } from '../src/ui/language.js';

test('language changes immediately and survives an unavailable storage backend', () => {
  let choose;
  const button = () => ({ setAttribute(name, value) { this[name] = value; } });
  const toggle = button(), option = button();
  option.addEventListener = (event, fn) => {
    assert.equal(event, 'click');
    choose = fn;
  };
  const picker = { children: [toggle, option], dispatchEvent() {} };
  const canvas = {
    getAttribute: () => 'Гиперион. Горно-литейный комплекс на Марсе',
    setAttribute() {},
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('disabled');
    },
  });
  globalThis.NodeFilter = { SHOW_TEXT: 4 };
  globalThis.document = {
    documentElement: {},
    getElementById: (id) => (id === 'language' ? picker : canvas),
    createTreeWalker: () => ({ nextNode: () => false }),
  };
  try {
    initLanguage();
    assert.equal(translate('Заперто'), 'Заперто');
    assert.equal(toggle.value, 'ru');
    assert.equal(option.value, 'en');
    assert.equal(option['aria-label'], 'English');
    choose();
    assert.equal(toggle.value, 'en');
    assert.equal(option.lang, 'ru');
    assert.equal(option['aria-label'], 'Русский');
    assert.equal(translate('Заперто'), 'Locked');
    assert.equal(translate('45'), '45');
    for (const path of ['core/game', 'levels/layout', 'levels/doors', 'player/input', 'ui/hud']) {
      const code = readFileSync(new URL('../src/' + path + '.js', import.meta.url), 'utf8');
      for (const [, label] of code.matchAll(/'([^'\n]*[а-яё][^'\n]*)'/gi))
        assert.doesNotMatch(translate(label), /[а-яё]/i);
    }
    choose();
    assert.equal(toggle.value, 'ru');
    assert.equal(option.lang, 'en');
    assert.equal(translate('Перезарядка'), 'Перезарядка');
  } finally {
    delete globalThis.document;
    delete globalThis.NodeFilter;
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});
