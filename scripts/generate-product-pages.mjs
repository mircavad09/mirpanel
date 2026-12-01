import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractAdminState } from "../mirpanel-admin/core.mjs";
import {
  generateInfoPageFiles,
  generateNetflixConfirmationPageFiles,
  generateProductListingPageFiles,
  generateProductPageFiles,
  generateRedirects,
  generateSitemap,
  patchHomeCatalog,
  patchHomeHeader
} from "../mirpanel-admin/product-pages.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSource = fs.readFileSync(path.join(projectRoot, "app.js"), "utf8");
const state = extractAdminState(appSource);
if(process.argv.includes('--catalog-listing-only')){
 for(const [file,html] of generateProductListingPageFiles(state.products,state.siteSections,state.cms))fs.writeFileSync(path.join(projectRoot,file),html,'utf8');
 process.exit(0);
}
if(process.argv.includes('--redirects-only')){
 fs.writeFileSync(path.join(projectRoot,'_redirects'),generateRedirects(state.products,state.siteSections),'utf8');
 process.exit(0);
}
if(process.argv.includes('--sitemap-only')){
 fs.writeFileSync(path.join(projectRoot,'sitemap.xml'),generateSitemap(state.products,state.siteSections,new Date(),state.cms),'utf8');
 process.exit(0);
}
const productsOnly = process.argv.includes("--products-only");
if(process.argv.includes('--home-catalog')){
 const file=path.join(projectRoot,'index.html');
 fs.writeFileSync(file,patchHomeCatalog(fs.readFileSync(file,'utf8'),state.products),'utf8');
 process.exit(0);
}
const pages = new Map([
  ...generateProductPageFiles(state.products, state.siteSections, state.cms, state.content),
  ...(productsOnly ? [] : generateProductListingPageFiles(state.products, state.siteSections, state.cms)),
  ...(productsOnly ? [] : generateInfoPageFiles(state.siteSections, state.ui, state.cms)),
  ...(productsOnly ? [] : generateNetflixConfirmationPageFiles(state.siteSections, state.cms))
]);

for (const [filePath, content] of pages) {
  const absolutePath = path.join(projectRoot, filePath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  fs.writeFileSync(absolutePath, content, "utf8");
}

if (!productsOnly) {
const homePath = path.join(projectRoot, "index.html");
fs.writeFileSync(homePath, patchHomeCatalog(patchHomeHeader(fs.readFileSync(homePath, "utf8"), state.siteSections, state.cms),state.products), "utf8");

fs.writeFileSync(
  path.join(projectRoot, "sitemap.xml"),
  generateSitemap(state.products, state.siteSections, new Date(), state.cms),
  "utf8"
);
fs.writeFileSync(
  path.join(projectRoot, "_redirects"),
  generateRedirects(state.products, state.siteSections),
  "utf8"
);
}

console.log(`Generated ${pages.size} active product and information pages.`);
