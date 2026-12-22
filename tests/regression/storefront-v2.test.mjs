import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('storefront V2: shared desktop column and no public story loader',()=>{
 const css=readFileSync('desktop-header.css','utf8'),html=readFileSync('index.html','utf8');
 assert.match(css,/--storefront-column:\s*min\(1440px,\s*calc\(100% - 48px\)\)/);
 assert.doesNotMatch(html,/<script[^>]+src=["'][^"']*stories\.js/);
 assert.match(css,/repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(css,/desktop-sales-layout\.is-compact/);
 assert.match(css,/html body\.home-page #heroSlider \.full-slide-img\{object-fit:contain\}/);
 assert.match(css,/html body\.home-page #products-section>\.wrap/);
});
