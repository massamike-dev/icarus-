import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('presence frame has explicit motion and high-contrast fallbacks',()=>{
  const css=source('../src/icarus-presence.css');
  for(const state of ['preparing','listening','thinking','speaking','confirm','error']) {
    assert.ok(css.includes(`data-presence-state="${state}"`));
  }
  assert.match(css,/prefers-reduced-motion: reduce[\s\S]*?animation: none/);
  assert.match(css,/forced-colors: active[\s\S]*?border-color: CanvasText/);
  assert.match(css,/translate\(-50%, -50%\) rotate\(45deg\)/);
});
