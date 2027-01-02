const films=catalog.movies;
const titles=names=>names.split('|').map(t=>films.find(m=>m.title===t)).filter(Boolean);
const words=s=>new Set((s||'').toLowerCase().match(/[a-z0-9]+/g)||[]);
function recommend(input){
  const {genre,language,favorite_movie,query,mood,top_k}=input;
  const terms=words([query,mood].filter(Boolean).join(' '));
  const favorite=films.find(m=>m.title.toLowerCase()===(favorite_movie||'').toLowerCase());
  if(favorite)for(const w of words(favorite.description+' '+favorite.genre))terms.add(w);
  for(const group of ['romance romantic love','sad emotional heartbreak drama','thriller suspense crime mystery','funny happy comedy','scary horror','space sci fiction','adventure action','animation animated cartoon']){
    const tokens=group.split(' ');
    if(tokens.some(w=>terms.has(w)))tokens.forEach(w=>terms.add(w));
  }
  const matches=(value,filter)=>!filter||filter.toLowerCase()==='all'||value.toLowerCase()===filter.toLowerCase();
  const rows=films.filter(m=>m!==favorite&&matches(m.genre,genre)&&matches(m.language,language));
  const ranked=rows.map(m=>{
    const doc=words([m.title,m.description,m.plot].join(' '));
    let score=0;
    for(const w of terms)if(w.length>2&&doc.has(w))score+=Math.log((films.length+1)/(1+films.filter(f=>words(f.description).has(w)).length));
    if(terms.has(m.genre.toLowerCase()))score+=5;
    if(terms.has(m.language.toLowerCase()))score+=7;
    return {m,score};
  }).sort((a,b)=>b.score-a.score||b.m.rating-a.m.rating);
  const recommendations=ranked.slice(0,top_k||6).map(({m})=>m);
  return {recommendations,model:'Catalog matching',query:query||mood||favorite_movie||genre,ai_summary:recommendations.length?'Selected from the CineMind catalog.':'Try a different language or genre.'};
}
async function siteFetch(url,options){
  const path=new URL(url,location.href).pathname;
  const json=data=>Response.json(data);
  switch(path){
    case '/api/recommend':return json(recommend(JSON.parse(options.body)));
    case '/api/movies':return json({movies:films});
    case '/api/genres':return json({genres:[...new Set(films.map(m=>m.genre.toLowerCase()))],languages:[...new Set(films.map(m=>m.language))]});
    case '/api/featured':return json({movies:titles('Interstellar|Inception|Dune|96|Vikram|Sita Ramam|La La Land')});
    case '/api/health':return json({catalog_count:films.length,tmdb_configured:true});
    case '/api/cinema/tamil':return json({movies:films.filter(m=>m.language==='Tamil')});
    case '/api/cinema/hollywood':return json({movies:films.filter(m=>m.language==='English').slice(-18)});
    case '/api/archive':return json({movies:titles('Drishyam|The Shawshank Redemption|The Dark Knight|Interstellar|Se7en|Coco|Gladiator|Arrival|Good Will Hunting|Mad Max: Fury Road')});
  }
  if(path.startsWith('/api/series/'))return json(catalog[path.split('/').pop()]||[]);
  return fetch(url,options);
}
