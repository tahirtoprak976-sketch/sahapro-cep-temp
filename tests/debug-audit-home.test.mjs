import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('daily actions remain directly after the home header; inbox remains reachable',()=>{
 const source=readFileSync(new URL('../js/m-dash.js',import.meta.url),'utf8');
 const template=source.slice(source.indexOf("root.innerHTML=appbar('Günlük özet'"),source.indexOf("if(localStorage.getItem('solo-saha-172-session'))"));
 assert.match(template,/\+\x60\s*<section class="card home-day" data-home-day>/);
 assert.ok(template.indexOf('data-home-day')<template.indexOf('href="#/saha-gelen"'));
 assert.match(template,/href="#\/akilli-asistan"/);
});
