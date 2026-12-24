import assert from 'node:assert/strict';
import test from 'node:test';
import {generateProductListingPageFiles} from '../../mirpanel-admin/product-pages.mjs';
import * as links from '../../mirpanel-admin/community/support-links.mjs';
test('support categories use current published names, paths, and visibility',()=>{
 const catalog={products:[{id:'fixture',title:'Fixture',seoSlug:'fixture',category:'disabled',plans:[]}],categories:[
  {key:'enabled',name:'Yeni kateqoriya',seoSlug:'yeni-kateqoriya'},
  {key:'disabled',name:'Bağlı kateqoriya',seoSlug:'bagli-kateqoriya',active:false}
 ]};
 assert.equal(typeof links.supportLinkDirectory,'function');
 const {categories}=links.supportLinkDirectory(catalog);
 assert.deepEqual(categories.slice(0,3).map(c=>c.title),['Hazır hesablar','Oyunlar','Tətbiqlər']);
 assert.deepEqual(categories.find(c=>c.id==='enabled')?.href,'/kateqoriya/yeni-kateqoriya');
 assert.equal(categories.some(c=>c.id==='disabled'),false);
 const menu=generateProductListingPageFiles(catalog.products,{}, {},catalog.categories).get('mehsul.page');
 const menuCategories=[...menu.matchAll(/href="([^"]+)" data-catalog-category="([^"]+)"[^>]*>([^<]+)/g)].map(([,href,id,title])=>({href,id,title}));
 assert.deepEqual(categories.slice(links.categoryMenuShortcuts.length).map(({id,title,href})=>({id,title,href})),menuCategories);
 catalog.products[0].title='Yeni məhsul adı';
 catalog.products[0].image='/uploads/new.png';
 assert.deepEqual(links.supportLinkDirectory(catalog).products.map(({title,image})=>({title,image})),[{title:'Yeni məhsul adı',image:'/uploads/new.png'}]);
 catalog.categories[0].name='Dəyişən ad';
 assert.equal(links.supportLinkDirectory(catalog).categories.find(c=>c.id==='enabled').title,'Dəyişən ad');
 assert.deepEqual(links.validateSupportLinks([{type:'category',id:'enabled'}],catalog),[{type:'category',id:'enabled'}]);
 catalog.categories[0].active=false;
 assert.equal(links.supportLinkDirectory(catalog).categories.some(c=>c.id==='enabled'),false);
 assert.throws(()=>links.validateSupportLinks([{type:'category',id:'enabled'}],catalog),{status:400});
 assert.throws(()=>links.validateSupportLinks([{type:'category',id:'imaginary'}],catalog),{status:400});
});
