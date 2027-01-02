import {readFileSync,writeFileSync,cpSync,mkdirSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
mkdirSync('dist',{recursive:true});
cpSync('static','dist/static',{recursive:true});
const html=read('templates/index.html').replace(/{{ url_for\('static', filename='([^']+)', v='([^']+)'\) }}/g,'/static/$1?v=$2');
if(html.includes('{{'))throw Error('Unrendered template');
writeFileSync('dist/index.html',html);
const source=read('static/js/app.js').replaceAll('fetch(', 'siteFetch(');
writeFileSync('dist/static/js/app.js','(()=>{\nconst catalog='+read('netlify-site/catalog.json')+';\n'+read('netlify-site/local.js')+'\n'+source+'\n})();');
