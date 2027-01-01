(() => {
  const WATCHLIST_KEY = "cinemind_watchlist_v1";
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouchDevice = window.matchMedia("(hover: none), (pointer: coarse)").matches;

  const state = {
    featured: [],
    heroCenterIndex: 3,
    heroBgLayer: "A",
    heroVisible: true,
    hoveredHeroIndex: null,
    catalog: [],
    watchlist: loadWatchlist(),
    activeMood: null,
    catalogGenre: "all",
    catalogLanguage: "all",
    catalogQuery: "",
    activeModalMovie: null,
    loadingStepTimer: null,
    // 3D hero cursor spring state
    targetNX: 0,
    targetNY: 0,
    currNX: 0,
    currNY: 0,
    velNX: 0,
    velNY: 0,
    rafId: null,
  };

  const el = {
    siteHeader: document.getElementById("siteHeader"),
    mobileMenuBtn: document.getElementById("mobileMenuBtn"),
    mobileNav: document.getElementById("mobileNav"),
    navWatchlistCount: document.getElementById("navWatchlistCount"),
    omdbStatusPill: document.getElementById("omdbStatusPill"),
    ollamaStatusPill: document.getElementById("ollamaStatusPill"),
    omdbNotice: document.getElementById("omdbNotice"),
    omdbNoticeText: document.getElementById("omdbNoticeText"),

    hero: document.getElementById("hero"),
    heroBgA: document.getElementById("heroBgA"),
    heroBgB: document.getElementById("heroBgB"),
    heroAmbient: document.getElementById("heroAmbient"),
    heroStage: document.getElementById("heroStage"),
    heroFan: document.getElementById("heroFan"),
    heroActiveTitle: document.getElementById("heroActiveTitle"),
    heroActiveSub: document.getElementById("heroActiveSub"),
    heroPrevBtn: document.getElementById("heroPrevBtn"),
    heroNextBtn: document.getElementById("heroNextBtn"),

    aiSearchForm: document.getElementById("aiSearchForm"),
    aiQueryInput: document.getElementById("aiQueryInput"),
    favoriteMovieInput: document.getElementById("favoriteMovieInput"),
    catalogMovieTitles: document.getElementById("catalogMovieTitles"),
    aiGenreSelect: document.getElementById("aiGenreSelect"),
    aiLanguageSelect: document.getElementById("aiLanguageSelect"),
    searchSubmitBtn: document.getElementById("searchSubmitBtn"),

    resultsSection: document.getElementById("recommendations"),
    loadingPanel: document.getElementById("loadingPanel"),
    loadingStepText: document.getElementById("loadingStepText"),
    errorPanel: document.getElementById("errorPanel"),
    errorTitle: document.getElementById("errorTitle"),
    errorMessage: document.getElementById("errorMessage"),
    errorHint: document.getElementById("errorHint"),
    resultsContent: document.getElementById("resultsContent"),
    resultsQueryLabel: document.getElementById("resultsQueryLabel"),
    modelTag: document.getElementById("modelTag"),
    aiSummaryText: document.getElementById("aiSummaryText"),
    recommendationsGrid: document.getElementById("recommendationsGrid"),

    moodGrid: document.getElementById("moodGrid"),
    clearMoodBtn: document.getElementById("clearMoodBtn"),

    catalogGenreChips: document.getElementById("catalogGenreChips"),
    catalogLanguageSelect: document.getElementById("catalogLanguageSelect"),
    catalogSearchInput: document.getElementById("catalogSearchInput"),
    catalogGrid: document.getElementById("catalogGrid"),
    catalogCounter: document.getElementById("catalogCounter"),

    tamilGrid: document.getElementById("tamilGrid"),
    hollywoodGrid: document.getElementById("hollywoodGrid"),
    archiveGrid: document.getElementById("archiveGrid"),

    watchlistGrid: document.getElementById("watchlistGrid"),
    clearWatchlistBtn: document.getElementById("clearWatchlistBtn"),

    movieModal: document.getElementById("movieModal"),
    modalSurface: document.getElementById("modalSurface"),
    modalBgPoster: document.getElementById("modalBgPoster"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    modalPosterCol: document.getElementById("modalPosterCol"),
    modalMetaRow: document.getElementById("modalMetaRow"),
    modalTitle: document.getElementById("modalTitle"),
    modalCredits: document.getElementById("modalCredits"),
    modalDescription: document.getElementById("modalDescription"),
    modalAiBox: document.getElementById("modalAiBox"),
    modalAiText: document.getElementById("modalAiText"),
    modalSimilarBtn: document.getElementById("modalSimilarBtn"),
    modalWatchlistBtn: document.getElementById("modalWatchlistBtn"),
    modalSimilarBlock: document.getElementById("modalSimilarBlock"),
    modalSimilarStrip: document.getElementById("modalSimilarStrip"),

    toast: document.getElementById("toast"),
  };

  function esc(val) {
    const d = document.createElement("div");
    d.textContent = val == null ? "" : String(val);
    return d.innerHTML.replaceAll('"', "&quot;");
  }

  function loadWatchlist() {
    try {
      const raw = localStorage.getItem(WATCHLIST_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveWatchlist() {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(state.watchlist));
    renderWatchlistSection();
    syncWatchlistButtons();
  }

  function isInWatchlist(title) {
    return state.watchlist.some((m) => m.title.toLowerCase() === (title || "").toLowerCase());
  }

  function toggleWatchlist(movie) {
    const idx = state.watchlist.findIndex((m) => m.title.toLowerCase() === movie.title.toLowerCase());
    if (idx >= 0) {
      state.watchlist.splice(idx, 1);
      showToast(`Removed "${movie.title}" from Watchlist`);
    } else {
      state.watchlist.unshift({
        title: movie.title,
        genre: movie.genre || "movie",
        year: movie.year || "",
        rating: movie.rating || null,
        language: movie.language || "",
        writer: movie.writer || "", imdb_id: movie.imdb_id || "", director: movie.director || "",
        portraits: movie.portraits, rating_source: movie.rating_source, kind: movie.kind, actors: movie.actors || "",
        runtime: movie.runtime || "",
        plot: movie.plot || movie.description || "",
        poster_url: movie.poster_url || null,
        ai_explanation: movie.ai_explanation || "",
      });
      showToast(`Added "${movie.title}" to Watchlist`);
    }
    saveWatchlist();
  }

  function syncWatchlistButtons() {
    el.navWatchlistCount.textContent = String(state.watchlist.length);
    document.querySelectorAll("[data-wl-title]").forEach((btn) => {
      const title = btn.getAttribute("data-wl-title");
      const saved = isInWatchlist(title);
      btn.classList.toggle("saved", saved);
      btn.textContent = saved ? "✓ Saved" : "+ Watchlist";
    });
    if (state.activeModalMovie) {
      const saved = isInWatchlist(state.activeModalMovie.title);
      el.modalWatchlistBtn.textContent = saved ? "✓ In Watchlist" : "+ Add to Watchlist";
    }
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.toast.classList.add("hidden"), 2600);
  }

  function fallbackArtHtml(movie) {
    return `
      <div class="poster-fallback-art">
        <span class="fallback-tag">${esc(movie.genre || "Cinema")}</span>
        <span class="fallback-name">${esc(movie.title)}</span>
        <span class="fallback-year">${esc(movie.year || movie.language || "")}</span>
      </div>
    `;
  }

  function posterMediaHtml(movie, eager = false) {
    if (movie.poster_url) {
      return `
        <div class="poster-media">
          <div class="poster-shimmer"></div>
          <img
            class="poster-img"
            src="${esc(movie.poster_url)}"
            alt="${esc(movie.title)} movie poster"
            loading="${eager ? "eager" : "lazy"}"
            decoding="async"
          />
        </div>
      `;
    }
    return `<div class="poster-media">${fallbackArtHtml(movie)}</div>`;
  }

  function wirePosterImage(root, movie) {
    const img = root.querySelector("img.poster-img");
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add("is-loaded");
    } else {
      img.addEventListener("load", () => img.classList.add("is-loaded"), { once: true });
      img.addEventListener(
        "error",
        () => {
          const media = img.parentElement;
          img.remove();
          if (media && !media.querySelector(".poster-fallback-art")) {
            media.insertAdjacentHTML("beforeend", fallbackArtHtml(movie));
          }
        },
        { once: true }
      );
    }
  }

  function attachCardTiltAndGlare(targetEl) {
    if (prefersReducedMotion) return;
    let frame=0;
    function reset(){
      cancelAnimationFrame(frame);
      frame=0;
      targetEl.style.transform="";
      targetEl.classList.remove("tracking");
    }
    function move(e){
      if(frame || (e.pointerType==="mouse" && e.buttons))return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        const rect=targetEl.getBoundingClientRect();
        const clamp=n=>Math.max(0,Math.min(1,n));
        const x=clamp((e.clientX-rect.left)/rect.width);
        const y=clamp((e.clientY-rect.top)/rect.height);
        targetEl.classList.add("tracking");
        targetEl.style.setProperty("--mx",x*100+"%");
        targetEl.style.setProperty("--my",y*100+"%");
        targetEl.style.transform="perspective(850px) translateY(-4px) rotateX("+((.5-y)*10)+"deg) rotateY("+((x-.5)*13)+"deg) scale(1.025)";
      });
    }
    targetEl.addEventListener("pointermove",move);
    targetEl.addEventListener("pointerdown",e=>e.pointerType==="touch"?move(e):reset());
    for(const type of ["pointerleave","pointercancel","pointerup"])targetEl.addEventListener(type,reset);
  }

  async function initRankings(){
    const node=id=>document.getElementById("chart"+id);
    const tabs=[...node("Tabs").children], grid=node("Grid"), page=node("Page");
    let limit=100,index=0;
    const perPage=20;
    function render(scroll=false){
      const q=node("Search").value.toLowerCase().trim();
      const genre=node("Genre").value;
      const list=films.filter(f=>!genre||f.genre.split(", ").includes(genre)).slice(0,limit).map((f,i)=>({...f,rank:i+1})).filter(f=>f.title.toLowerCase().includes(q));
      const offset=index*perPage, end=Math.min(offset+perPage,list.length);
      node("Count").textContent=list.length?(offset+1)+"–"+end+" of "+list.length:"No matches in the Top "+limit;
      grid.replaceChildren(...list.slice(offset,end).map(f=>{
        const card=createMovieCard(f);
        const rank=document.createElement("span");
        rank.className="rankNumber";
        rank.textContent="#"+f.rank;
        card.firstElementChild.append(rank);
        return card;
      }));
      page.replaceChildren();
      for(let i=0;i<list.length;i+=perPage){
        page.add(new Option((i+1)+"–"+Math.min(list.length,i+perPage),i/perPage));
      }
      page.value=index;
      node("Pager").hidden=list.length<=perPage;
      node("Prev").disabled=index===0;
      node("Next").disabled=end===list.length;
      if(scroll)document.getElementById("top-rated").scrollIntoView({block:"start"});
    }
    let films;
    try{
      const response=await fetch("/static/rankings.json");
      films=(await response.json()).concat(await (await fetch("/static/rankings-more.json")).json()).map((m,i)=>({...m,rank:i+1,description:"IMDb snapshot · "+m.rating+"/10 from "+m.votes.toLocaleString("en-IN")+" votes."}));
    }catch{
      node("Count").textContent="Couldn’t load rankings. Refresh to retry.";
      return;
    }
    for(const genre of [...new Set(films.flatMap(f=>f.genre.split(", ")))].sort())node("Genre").add(new Option(genre,genre));
    node("Genre").onchange=()=>{index=0;render()};
    tabs.forEach((tab,i)=>tab.onclick=()=>{
      limit=[100,200,500,1000][i];index=0;
      tabs.forEach(t=>{t.classList.toggle("active",t===tab);t.setAttribute("aria-pressed",String(t===tab));});
      render();
    });
    node("Search").oninput=()=>{index=0;render();};
    node("Prev").onclick=()=>{index--;render(true);};
    node("Next").onclick=()=>{index++;render(true);};
    page.onchange=()=>{index=Number(page.value);render(true);};
    render();
  }

  const mix = document.querySelector("#mix");
  const deck=document.querySelector("#deck"), historySet=new Set();
  const result=document.querySelector("#pick");
  let generation=0;
  let visible=false,frame=0,previous=0,particles=[];
  let width=0,height=0,size=0;
  const fullTurn=2*Math.PI;
  let phase=-Math.PI/2, radius=0;
  function positionRing(){
    particles.forEach(({card},i)=>{
      const angle=phase+fullTurn*i/particles.length;
      const x=width/2+radius*Math.cos(angle);
      const y=height/2+radius*Math.sin(angle);
      card.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
    });
  }
  function layoutDeck(){
    if(!deck.clientWidth || !particles.length)return;
    width=deck.clientWidth;height=deck.clientHeight;
    const diameter=Math.min(width,height);
    size=diameter*(particles.length===10 ? 0.166 : 0.147);
    radius=(diameter-size*1.65)/2;
    deck.style.setProperty("--size",size+"px");
    positionRing();
  }
  function orbit(now){
    frame=0;
    if(!visible||!size||deck.hidden||deck.classList.contains("revealing"))return;
    const dt=previous ? Math.min(250,now-previous) : 0;
    previous=now;
    phase=(phase+dt*fullTurn/14000)%fullTurn;
    positionRing();
    frame=requestAnimationFrame(orbit);
  }
  function resumeDeck(){
    if(!frame){previous=0;frame=requestAnimationFrame(orbit);}
  }
  new ResizeObserver(layoutDeck).observe(deck);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resumeDeck();}).observe(deck);

  function deal(films,reveal){
    deck.replaceChildren();
    deck.hidden=false;
    deck.classList.remove("revealing");
    particles=Array.from({length:innerWidth<650?10:12},(_,i)=>{
      const card=document.createElement("button");
      const p={card};
      card.onpointerdown=e=>card.setPointerCapture(e.pointerId);
      card.className="secret";
      card.innerHTML=`<span><b>✦</b><small>CINEMIND</small></span>`;
      card.setAttribute("aria-label","Pick mystery card "+(i+1));
      card.onclick=()=>{
        if(!reveal){drawFilms(i);return;}
        const current=generation;
        deck.querySelectorAll("button").forEach(c=>c.disabled=true);
        mix.disabled=true;
        centerCard(card);
        setTimeout(()=>{
          if(generation!==current)return;
          deck.hidden=true;
          reveal(films[i%films.length]);
          mix.disabled=false;
        },prefersReducedMotion?0:330);
      };
      deck.append(card);
      return p;
    });
    layoutDeck();
    resumeDeck();
  }
  function centerCard(card){
    
    deck.classList.add("revealing");
    card.classList.add("chosen");
    result.textContent="Opening your pick…";
    const middle=`translate3d(${width/2}px,${height/2}px,0) translate(-50%,-50%)`;
    if(!prefersReducedMotion)card.animate([
      {transform:card.style.transform},
      {transform:middle+" scale(1.55)",offset:.65},
      {transform:middle+" scale(1.55) rotateY(90deg)"}
    ],{duration:330,easing:"ease-in-out",fill:"forwards"});
  }
  function resetDeck(){
    generation++;
    mix.disabled=false;
    result.textContent="Choose a mood or pick any moving card.";
    deal();
  }
  // Start one matching request as the deck approaches the viewport.
  let pendingPick;
  function preparePick(){
    const filters={language:el.aiLanguageSelect.value,genre:el.aiGenreSelect.value};
    const key=JSON.stringify([state.activeMood,filters]);
    if(pendingPick?.key===key)return pendingPick.promise;
    const moods=el.moodGrid.querySelectorAll(".mood-pill");
    const mood=state.activeMood || moods[Math.floor(Math.random()*moods.length)].dataset.mood;
    const promise=fetch("/api/recommend",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({...filters,mood,top_k:10})})
      .then(r=>r.ok?r.json():null).then(data=>data?.recommendations||null).catch(()=>null);
    pendingPick={key,promise};
    promise.then(rows=>{if(!rows && pendingPick?.promise===promise)pendingPick=null});
    return promise;
  }
  const warmDeck=new IntersectionObserver(([entry])=>{
    if(entry.isIntersecting){preparePick();warmDeck.disconnect()}
  },{rootMargin:"250px"});
  warmDeck.observe(deck);
  resetDeck();
  mix.onclick = () => drawFilms();
  async function drawFilms(preselected) {
    const current=++generation;
    mix.disabled = true;
    if(preselected===undefined)deal();
    deck.querySelectorAll("button").forEach(c=>c.disabled=true);
    result.textContent = "Shuffling films…";
    if(preselected!==undefined)centerCard(deck.children[preselected]);
    try {
      const request=preparePick();
      pendingPick=null;
      const [films]=await Promise.all([request,
        new Promise(resolve=>setTimeout(resolve,prefersReducedMotion?0:preselected===undefined?150:330))
      ]);
      if(!films)throw Error();
      if(current!==generation)return;
      if(!films.length){result.textContent="Try another genre or language."; return;}
      if(films.every(m=>historySet.has(m.title))) historySet.clear();
      const pool=films.filter(m=>!historySet.has(m.title));
      for(let i=pool.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [pool[i],pool[j]]=[pool[j],pool[i]];
      }
      result.textContent="Pick any card";mix.textContent="Shuffle again";
      const revealWinner=win=>{
      historySet.add(win.title);
      result.replaceChildren(spotlight(win));
      if(win.poster_url){
        const glow=document.createElement("img");
        glow.alt="";glow.className="pickGlow";glow.src=win.poster_url;
        result.prepend(glow);
      }
      if(visible)preparePick();
      const show = document.createElement("button");
      show.className="btn-subtle";
      show.textContent="See all picks";
      show.onclick=()=>{
        el.resultsSection.classList.remove("hidden");
        el.loadingPanel.classList.add("hidden");
        el.errorPanel.classList.add("hidden");
        el.resultsContent.classList.remove("hidden");
        el.resultsQueryLabel.textContent="Movie mixer";
        el.modelTag.textContent="Mood picks";
        el.aiSummaryText.textContent="";
        el.recommendationsGrid.replaceChildren(...films.map(m=>createMovieCard(m)));
        el.resultsSection.scrollIntoView({block:"start"});
      };
      result.append(show);
      if(!prefersReducedMotion) result.animate([{opacity:0,transform:"perspective(800px) rotateY(-90deg)"},{opacity:1,transform:"none"}],{duration:270,easing:"ease-out"});
      mix.textContent="Pick another";
      };
      if(preselected===undefined)deal(pool,revealWinner);
      else {
        if(current===generation)revealWinner(pool[preselected%pool.length]);
      }
    } catch { if(current===generation) result.textContent="Couldn’t load films. Try again."; }
    finally {if(current===generation){mix.disabled=false; if(!deck.querySelector("button:enabled")){deck.hidden=true;}}}
  };

  const guide=fetch("/static/film-guide.json").then(r=>r.json()).catch(()=>({}));
  const portraits=new Map();
  function castStrip(movie){
    const strip=document.createElement('div');
    strip.className='castStrip';
    for(const name of (movie.actors||'').split(',').map(s=>s.trim()).filter(Boolean).slice(0,4)){
      const link=document.createElement('a'), face=document.createElement('span');
      face.textContent=name.split(' ').map(n=>n[0]).slice(0,2).join('');
      link.append(face,name);strip.append(link);
      const profile=movie.portraits?.[name];
      if(profile)portraits.set(name,Promise.resolve(['https://image.tmdb.org/t/p/w185'+profile[0],'https://www.themoviedb.org/person/'+profile[1],'TMDB']));
      if(!portraits.has(name))portraits.set(name,(async()=>{
        try {
          const rows=await (await fetch('https://api.tvmaze.com/search/people?q='+encodeURIComponent(name))).json();
          const hit=rows.find(x=>x.person.name.toLowerCase()===name.toLowerCase()&&x.person.image);
          if(hit)return [hit.person.image.medium,hit.person.url,'TVmaze'];
        }catch{}
        const wiki=await (await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(name.replaceAll(' ','_')))).json();
        if(wiki.thumbnail&&/actor|actress|performer/i.test(wiki.description))return [wiki.thumbnail.source,wiki.content_urls.desktop.page,'Wikipedia'];
      })().catch(()=>null));
      portraits.get(name).then(data=>{
        if(!data)return;
        const img=new Image();
        img.alt='';img.onload=()=>{face.replaceChildren(img);link.href=data[1];link.title='Photo source · '+data[2];link.target='_blank';link.rel='noopener noreferrer'};
        img.src=data[0];
      });
    }
    return strip;
  }

  function spotlight(movie){
    const row=document.createElement('div');
    row.className='spotlight';
    const copy=document.createElement('div');
    copy.innerHTML='<small>✦ &nbsp; IN THE SPOTLIGHT</small><h4>'+esc(movie.title)+'</h4><div>'+esc([movie.year,movie.language,movie.genre,movie.runtime].filter(Boolean).join(' · '))+'</div><p>'+esc(movie.plot||movie.description||'')+'</p>';
    if(movie.director)copy.append('Directed by '+movie.director);
    const side=document.createElement('div');
    side.className='spotSide';
    if(movie.actors){
      side.innerHTML='<small>IN THE CAST</small>';
      side.append(castStrip(movie));
    }
    const details=document.createElement('button');
    details.className='btn-subtle';details.textContent='View full details';
    const card=createMovieCard(movie);
    details.onclick=()=>openMovieModal(movie,card.firstElementChild);
    guide.then(data=>{
      const entry=data[movie.title.toLowerCase()];
      if(!entry?.platforms?.length)return;
      const list=document.createElement('div');list.className='providers';
      for(const name of entry.platforms.slice(0,3)){
        const tag=document.createElement('span');tag.className='modal-badge';
        tag.append(providerIcon(name),name);list.append(tag);
      }
      const label=document.createElement('small');label.textContent=entry.rent?'RENT IN INDIA':'AVAILABLE ON · INDIA';
      side.insertBefore(label,details);side.insertBefore(list,details);
    });
    side.append(details);
    row.append(copy,card,side);
    return row;
  }

  const domains={'Netflix':'netflix.com','Prime Video':'primevideo.com','Amazon Video':'primevideo.com','Amazon Prime Video':'primevideo.com','JioHotstar':'hotstar.com','SonyLIV':'sonyliv.com','ZEE5':'zee5.com','Sun NXT':'sunnxt.com','MX Player':'mxplayer.in','ManoramaMax':'manoramamax.com','Apple TV Store':'tv.apple.com','Lionsgate Play':'lionsgateplay.com','Vi Movies & TV':'myvi.in','Goldmines Play Amazon Channel':'primevideo.com','Movie Sphere+':'primevideo.com','aha':'aha.video','Google Play Movies':'play.google.com','YouTube':'youtube.com'};
  function providerIcon(name,path){
    const icon=document.createElement('span');icon.className='ottLogo';icon.textContent=name[0];
    const domain=domains[name]||(/amazon|prime video/i.test(name)?'primevideo.com':'');
    if(domain||path){
      const img=new Image();img.alt='';
      img.onload=()=>icon.replaceChildren(img);
      img.src=path?'https://image.tmdb.org/t/p/w92'+path:'https://www.google.com/s2/favicons?sz=64&domain='+domain;
    }
    return icon;
  }

  function initSeries(){
    const tabs=document.querySelector('#seriesTabs'),grid=document.querySelector('#seriesGrid'),stack=document.querySelector('#seriesStack');
    let active,shows=[];
    function draw(){
      grid.replaceChildren(...shows.map(m=>createMovieCard(m)));
      stack.replaceChildren(...shows.slice(0,3).map(m=>{
        const layer=document.createElement('span');
        layer.textContent=m.title;
        if(m.poster_url){const img=new Image();img.alt='';img.onload=()=>layer.replaceChildren(img);img.src=m.poster_url}
        return layer;
      }));
      stack.disabled=false;
      if(!prefersReducedMotion)grid.animate([{opacity:.3,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:360});
    }
    stack.onclick=()=>{
      shows.push(shows.shift());draw();
      if(!prefersReducedMotion)stack.firstChild.animate([{transform:'translate(-55px,-14px) rotate(-25deg)'},{transform:'rotate(4deg)'}],{duration:540,easing:'cubic-bezier(.2,1.5,.4,1)'});
    };
    for(const language of ['English','Korean','Chinese','Japanese','Hindi','Tamil']){
      const btn=document.createElement('button');btn.className='genre-chip';btn.textContent=language;
      tabs.append(btn);
      btn.onclick=async()=>{
        active=btn;
        for(const b of tabs.children){b.classList.toggle('active',b===btn);b.setAttribute('aria-pressed',String(b===btn))}
        stack.disabled=true;stack.replaceChildren();grid.textContent='Loading series…';
        try{
          const response=await fetch('/api/series/'+language);
          if(!response.ok)throw Error();
          const data=await response.json();
          if(active===btn){shows=data;draw()}
        }catch{if(active===btn)grid.textContent='Select a language to retry.'}
      };
    }
    tabs.firstChild.click();
  }

  function filmExtras(movie) {
    const root=document.createElement("div");
    document.querySelector("#extras").replaceChildren(root);
    const film=movie.title;
    const key="seen:"+film;
    root.innerHTML=`
      <div class="people">${[["Director",movie.director],["Screenplay / story",movie.writer]].filter(x=>x[1]).map(([role,name])=>`<p><b>${role}</b> ${esc(name)}</p>`).join("")}</div>
      <button type="button" class="btn-subtle watched"></button>
      <div class="personal"><button class="btn-subtle fav"></button><div class="stars"></div></div>
      <h3>Available on</h3><div class="providers" aria-label="Streaming in India">Checking India listings…</div>
      <h3>Audience reviews</h3><div class="external"></div>
      <details open><summary>CineMind community comments</summary><div class="notes"></div>
      <form><textarea required maxlength="350" placeholder="Share your thoughts without personal details" aria-label="Public comment"></textarea>
      <label><input type="checkbox"> Contains spoilers</label> <button class="btn-subtle">Post publicly</button></form>
      <small>Anonymous comments may reset when the server restarts.</small>
      <p role="status"></p></details>`;
    root.querySelector(".people").before(castStrip(movie));
    const seen=root.querySelector(".watched");
    const drawSeen=()=>seen.textContent=localStorage.getItem(key)?"✓ Watched":"Mark watched";
    drawSeen();
    seen.onclick=()=>{if(localStorage.getItem(key))localStorage.removeItem(key);else localStorage.setItem(key,"yes");drawSeen();};
    const fav=root.querySelector(".fav"), rating=root.querySelector(".stars");
    function draw(){
      fav.textContent=localStorage["fav:"+film]?"♥ Favourite":"♡ Favourite";
      [...rating.children].forEach((star,i)=>star.classList.toggle("gold",i<Number(localStorage["stars:"+film])));
    }
    fav.onclick=()=>{const k="fav:"+film;if(localStorage[k])localStorage.removeItem(k);else localStorage[k]="1";draw();};
    for(let i=1;i<=5;i++){
      const star=document.createElement("button");
      star.textContent="★"; star.setAttribute("aria-label","Rate "+i+" stars");
      star.onclick=()=>{const k="stars:"+film;localStorage[k]=Number(localStorage[k])===i?0:i;draw();};
      rating.append(star);
    }
    draw();
    const box=root.querySelector(".providers");
    function showProviders(names,rental,url,logos={}){
      box.replaceChildren();
      if(!names.length)box.textContent="No Indian listing found";
      else if(rental)box.append("Rent · ");
      for(const name of names){
        const badge=document.createElement("span");
        badge.className="modal-badge";
        badge.append(providerIcon(name,logos[name]),name);
        box.append(badge);
      }
      if(url){
        const link=document.createElement("a");
        link.href=url;
        link.target="_blank";link.rel="noopener noreferrer";
        link.textContent="India · 1 Jan 2027 · "+(url.includes("justwatch.com")?"JustWatch":"Prime Video");
        box.append(link);
      }
    }
    let live=false;
    guide.then(data=>{
      const entry=data[film.toLowerCase()];
      if(!entry){if(!live)showProviders([]);root.querySelector(".external").previousElementSibling.hidden=true;return;}
      if(!live)showProviders(entry.platforms,entry.rent,entry.url);
      const feed=root.querySelector(".external");
      for(const [author,excerpt] of entry.reviews){
        const item=document.createElement("blockquote");
        item.className="review";
        const quote=document.createElement("p");
        quote.textContent="“"+excerpt+"”";
        const by=document.createElement("a");
        by.textContent=author+" · "+(entry.source.includes("letterboxd.com")?"Letterboxd":"Rotten Tomatoes")+" ↗";
        by.href=entry.source;by.target="_blank";by.rel="noopener noreferrer";
        item.append(quote,by);feed.append(item);
      }
    });
    if(movie.imdb_id) fetch("/api/watch/"+encodeURIComponent(movie.imdb_id)).then(r=>r.json()).then(data=>{
      const streams=["Subscription","Free","With ads"].flatMap(k=>data[k]||[]);
      const names=[...new Set(streams.length?streams:data.Rent||[])];
      if(names.length){live=true;showProviders(names,!streams.length,null,data.logos);}
    }).catch(()=>{});
    const form=root.querySelector("form"), notes=root.querySelector(".notes"), info=root.querySelector("[role=status]");
    async function load(body) {
      info.textContent="Loading…";
      try {
        const response=await fetch("/api/comments?film="+encodeURIComponent(film),body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{});
        const rows=await response.json();
        if(!response.ok){info.textContent=rows.error;return;}
        if(body?.text) form.reset();
        info.textContent=rows.length?"":"Be the first to comment.";
        notes.replaceChildren();
        for(const row of rows) {
          const item=document.createElement("div"), text=document.createElement("p"), report=document.createElement("button");
          text.textContent=row.body;
          if(row.spoiler){
            const reveal=document.createElement("details");
            reveal.innerHTML="<summary>Reveal spoiler</summary>";
            reveal.append(text);item.append(reveal);
          }else item.append(text);
          report.textContent="Report & hide"; report.className="btn-subtle";
          report.onclick=()=>{if(confirm("Report and hide this comment for everyone?"))load({report:row.id});};
          item.append(report);notes.append(item);
        }
      }catch{info.textContent="Comments unavailable. Please try again.";}
    }
    load();
    form.onsubmit=e=>{e.preventDefault();load({text:form.querySelector("textarea").value,spoiler:form.querySelector("input").checked});};
  }

  function preview(e,card){
    if(!isTouchDevice || card.classList.contains("preview")) return false;
    document.querySelectorAll(".preview").forEach(c=>c.classList.remove("preview"));
    card.classList.add("preview");
    return true;
  }
  document.addEventListener("pointerdown",e=>document.querySelectorAll(".preview").forEach(c=>{if(!c.contains(e.target))c.classList.remove("preview");}));

  function createMovieCard(movie, options = {}) {
    const { showMatch = false, showAiWhy = false } = options;
    const saved = isInWatchlist(movie.title);
    const metaLine = [movie.year, movie.genre, movie.language].filter(Boolean).join(" · ");

    const card = document.createElement("article");
    card.className = "movie-card";

    card.innerHTML = `
      <div class="movie-card-poster-wrap" tabindex="0" role="button" aria-label="View details for ${esc(movie.title)}">
        ${posterMediaHtml(movie, false)}
        ${movie.rating ? `<span class="card-rating-pill">★ ${esc(movie.rating)}</span>` : ""}
        ${showMatch && movie.match_percent ? `<span class="card-match-pill">${movie.match_percent}% match</span>` : ""}
        <div class="poster-glare"></div>
        <div class="poster-hover-card-overlay">
          <div class="hover-title">${esc(movie.title)}</div>
          <div class="hover-meta">${esc(metaLine)}</div>
          <div class="teaser">${esc(movie.plot || movie.description || "")}</div><div class="hover-actions">
            <button type="button" class="hover-btn js-view-btn">Details</button>
            <button type="button" class="hover-btn ${saved ? "saved" : ""} js-wl-btn" data-wl-title="${esc(movie.title)}">
              ${saved ? "✓ Saved" : "+ Watchlist"}
            </button>
          </div>
        </div>
      </div>
      <div class="card-body">
        <h3 class="card-title">${esc(movie.title)}</h3>
        <p class="card-meta">${esc(metaLine)}</p>
        ${showAiWhy && movie.ai_explanation ? `<p class="card-ai-why">${esc(movie.ai_explanation)}</p>` : ""}
      </div>
    `;

    const posterWrap = card.querySelector(".movie-card-poster-wrap");
    wirePosterImage(posterWrap, movie);
    attachCardTiltAndGlare(posterWrap);
    const openFromCard = () => openMovieModal(movie, posterWrap);
    posterWrap.addEventListener("click", (e) => {
      if (e.target.closest(".js-wl-btn")) return;
      if(!preview(e,card)) openFromCard();
    });
    posterWrap.addEventListener("keydown", (e) => {
      if (e.target===posterWrap && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        openFromCard();
      }
    });
    card.querySelector(".card-title").addEventListener("click", openFromCard);
    card.querySelector(".js-view-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openFromCard();
    });
    card.querySelector(".js-wl-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleWatchlist(movie);
    });

    return card;
  }

  // ==========================================================
  // Interactive 3D Floating Hero Poster Gallery & Parallax Loop
  // ==========================================================
  function preloadHeroPosters(movies) {
    movies.forEach((m) => {
      if (m.poster_url) {
        const img = new Image();
        img.src = m.poster_url;
      }
    });
  }

  function syncHeroBackground(movie) {
    if (!movie) return;
    const nextLayer = state.heroBgLayer === "A" ? el.heroBgB : el.heroBgA;
    const currLayer = state.heroBgLayer === "A" ? el.heroBgA : el.heroBgB;

    if (movie.poster_url) {
      nextLayer.style.backgroundImage = `url("${movie.poster_url}")`;
    } else {
      nextLayer.style.backgroundImage = "radial-gradient(circle at 70% 40%, #780000 0%, #08090B 72%)";
    }
    nextLayer.classList.add("is-active");
    currLayer.classList.remove("is-active");
    state.heroBgLayer = state.heroBgLayer === "A" ? "B" : "A";

    // Subtle ambient tint shift per genre
    const g = (movie.genre || "").toLowerCase();
    const tint = g.includes("sci")
      ? "rgba(38, 70, 120, 0.22)"
      : g.includes("romance") || g.includes("drama")
      ? "rgba(120, 0, 0, 0.36)"
      : "rgba(230, 57, 70, 0.26)";
    el.heroAmbient.style.background = `radial-gradient(circle at 68% 45%, ${tint}, transparent 58%)`;

    el.heroActiveTitle.textContent = movie.title;
    if(!prefersReducedMotion)el.heroActiveTitle.animate([{clipPath:"inset(100% 0 0)",transform:"translateY(10px)"},{clipPath:"inset(0)",transform:"none"}],{duration:380});
    const sub = [movie.year, movie.genre, movie.rating ? `★ ${movie.rating}` : null].filter(Boolean).join(" · ");
    el.heroActiveSub.textContent = sub;
  }

  function computeFanTransform(offset, nx, ny) {
    const absOff = Math.abs(offset);
    const isNarrow = window.innerWidth < 640;
    const spacingX = isNarrow ? 54 : window.innerWidth < 1080 ? 72 : 88;

    const baseX = offset * spacingX;
    const baseY = absOff * absOff * 8 - Math.sin(Math.min(1,absOff)*Math.PI)*16;
    const baseZ = -absOff * 85;
    const baseRotZ = offset * 7 + Math.sin(offset*Math.PI)*4;
    const baseRotY = offset * -10;
    const baseScale = Math.max(0.7, 1.06 - absOff * 0.11);

    // Multi-layer depth parallax: closer posters react stronger than deeper ones
    const depthSpeed = Math.max(0.35, 1.15 - absOff * 0.18);
    const px = nx * 28 * depthSpeed;
    const py = ny * 18 * depthSpeed;
    const pRotY = nx * 10 * depthSpeed;
    const pRotX = -ny * 8 * depthSpeed;

    return {
      zIndex: 20 - absOff,
      transform: `translate3d(${(baseX + px).toFixed(1)}px, ${(baseY + py).toFixed(1)}px, ${baseZ.toFixed(1)}px) rotateZ(${baseRotZ.toFixed(1)}deg) rotateY(${(baseRotY + pRotY).toFixed(2)}deg) rotateX(${pRotX.toFixed(2)}deg) scale(${baseScale.toFixed(3)})`,
    };
  }

  let displacement=0;
  function updateHeroTransforms() {
    const dots=document.getElementById("filmDots");
    if(dots.dataset.index!==String(state.heroCenterIndex)){
      dots.dataset.index=state.heroCenterIndex;
      [...dots.children].forEach((d,i)=>d.setAttribute("aria-pressed",String(i===state.heroCenterIndex)));
    }
    const slots = el.heroFan.querySelectorAll(".hero-card-slot");
    const count = slots.length;
    if (!count) return;

    slots.forEach((slot, idx) => {
      let offset = idx - state.heroCenterIndex;
      if (offset > Math.floor(count / 2)) offset -= count;
      if (offset < -Math.floor(count / 2)) offset += count;

      offset+=displacement;
      if(offset>count/2)offset-=count;
      if(offset<-count/2)offset+=count;
      const spec=computeFanTransform(offset,0,0);
      slot.style.zIndex=String(Math.round(spec.zIndex*10));
      slot.style.transform=spec.transform;
      slot.style.opacity=String(Math.max(0,Math.min(1,3-Math.abs(offset))));
      slot.style.pointerEvents=Math.abs(offset)>2?"none":"";
      slot.inert=Math.abs(offset)>2;
    });
  }

  function shiftHeroIndex(delta) {
    if (!state.featured.length) return;
    const len = state.featured.length;
    state.heroCenterIndex = ((state.heroCenterIndex + delta) % len + len) % len;
    updateHeroTransforms();
    syncHeroBackground(state.featured[state.heroCenterIndex]);
    if(delta && !prefersReducedMotion){
      const front=el.heroFan.children[state.heroCenterIndex]?.querySelector(".hero-card-tilt");
      front?.animate([{scale:".95",translate:"0 4px"},{scale:"1.025",translate:"0 -6px",offset:.66},{scale:"1",translate:"0 0"}],{duration:490,easing:"ease-out"});
      el.heroActiveSub.animate([{opacity:0,transform:"translateY(6px)"},{opacity:1,transform:"none"}],{duration:380});
    }
  }

  function buildHeroGallery(movies) {
    state.featured = movies || [];
    if (!state.featured.length) return;
    state.heroCenterIndex = Math.floor(state.featured.length / 2);
    preloadHeroPosters(state.featured);

    document.getElementById("filmDots").replaceChildren(...state.featured.map((film,i)=>{
      const dot=document.createElement("button");
      dot.setAttribute("aria-label",film.title);
      dot.onclick=()=>shiftHeroIndex(i-state.heroCenterIndex);
      return dot;
    }));
    el.heroFan.innerHTML = "";
    state.featured.forEach((movie, idx) => {
      const slot = document.createElement("div");
      slot.className = "hero-card-slot";
      slot.dataset.heroIdx = String(idx);

      const saved = isInWatchlist(movie.title);
      const meta = [movie.year, movie.genre, movie.rating ? `★ ${movie.rating}` : null].filter(Boolean).join(" · ");

      slot.innerHTML = `
        <div class="hero-card-float" style="--float-dur: ${(4.8 + (idx % 3) * 0.8).toFixed(1)}s; --float-delay: ${(idx * -0.65).toFixed(2)}s;">
          <div class="hero-card-tilt">
            ${posterMediaHtml(movie, true)}
            <div class="poster-glare"></div>
            <div class="poster-hover-card-overlay">
              <div class="hover-title">${esc(movie.title)}</div>
              <div class="hover-meta">${esc(meta)}</div>
              <div class="teaser">${esc(movie.plot || movie.description || "")}</div><div class="hover-actions">
                <button type="button" class="hover-btn js-hero-details">Details</button>
                <button type="button" class="hover-btn ${saved ? "saved" : ""} js-hero-wl" data-wl-title="${esc(movie.title)}">
                  ${saved ? "✓ Saved" : "+ Watchlist"}
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      const tiltCard = slot.querySelector(".hero-card-tilt");
      wirePosterImage(tiltCard, movie);
      attachCardTiltAndGlare(tiltCard);

      tiltCard.addEventListener("click", (e) => {
        if (e.target.closest(".js-hero-wl")) return;
        if (idx !== state.heroCenterIndex && !e.target.closest(".js-hero-details")) {
          shiftHeroIndex(idx-state.heroCenterIndex);
        } else {
          if(!preview(e,slot)) openMovieModal(movie, tiltCard);
        }
      });

      slot.querySelector(".js-hero-details").addEventListener("click", (e) => {
        e.stopPropagation();
        openMovieModal(movie, tiltCard);
      });
      slot.querySelector(".js-hero-wl").addEventListener("click", (e) => {
        e.stopPropagation();
        toggleWatchlist(movie);
      });

      el.heroFan.appendChild(slot);
    });

    updateHeroTransforms();
    syncHeroBackground(state.featured[state.heroCenterIndex]);


    // Staggered entrance for hero floating cards
    if (window.gsap && !prefersReducedMotion) {
      window.gsap.fromTo(
        el.heroFan.querySelectorAll(".hero-card-float"),
        { opacity: 0, y: 36, scale: 0.9 },
        { opacity: 1, y: 0, scale: 1, duration: 0.75, stagger: 0.07, ease: "power3.out", clearProps: "transform,opacity" }
      );
    }
  }

  function initHeroInteractions() {
    const stage=el.heroStage;
    let drag,blocked=0,wheel=0,lastWheel=0;
    stage.tabIndex=0;
    stage.setAttribute("aria-label","Featured films. Swipe or use left and right keys.");
    stage.ondragstart=()=>false;
    stage.onpointerdown=e=>{
      if(e.button||!e.isPrimary||e.target.closest("button"))return;
      blocked=0;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp};
    };
    stage.onpointermove=e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const dx=e.clientX-drag.x;
      if(!drag.moved){
        if(Math.abs(dx)<7)return;
        if(Math.abs(dx)<Math.abs(e.clientY-drag.y)){drag=null;return;}
        drag.moved=true;
        stage.setPointerCapture(e.pointerId);
        stage.classList.add("moving");
      }
      displacement=Math.max(-1,Math.min(1,dx/(innerWidth<640?54:innerWidth<1080?72:88)));
      updateHeroTransforms();
    };
    stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const {moved,t,x}=drag;
      drag=null;
      if(!moved)return;
      blocked=performance.now()+300;
      const speed=Math.abs(e.clientX-x)/Math.max(1,e.timeStamp-t);
      const step=e.type==="pointerup"&&(Math.abs(displacement)>.42||speed>.4)?-Math.sign(displacement):0;
      displacement=0;stage.classList.remove("moving");
      shiftHeroIndex(step);
    };
    stage.addEventListener("click",e=>{if(performance.now()<blocked){e.preventDefault();e.stopPropagation();}},true);
    stage.onkeydown=e=>{
      if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();shiftHeroIndex(e.key==="ArrowRight"?1:-1);}
    };
    stage.addEventListener("wheel",e=>{
      if(Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;
      e.preventDefault();
      if(e.timeStamp-lastWheel<350)return;
      wheel+=e.deltaX;
      if(Math.abs(wheel)>35){shiftHeroIndex(Math.sign(wheel));wheel=0;lastWheel=e.timeStamp;}
    },{passive:false});

    el.heroPrevBtn.addEventListener("click", () => shiftHeroIndex(-1));
    el.heroNextBtn.addEventListener("click", () => shiftHeroIndex(1));

    // Pause hero animation when scrolled offscreen for laptop/mobile performance
    if ("IntersectionObserver" in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          state.heroVisible = entries[0].isIntersecting;
          el.heroFan.querySelectorAll(".hero-card-float").forEach((n) => {
            n.style.animationPlayState = state.heroVisible ? "running" : "paused";
          });
        },
        { threshold: 0.05 }
      );
      obs.observe(el.hero);
    }
  }

  // Draggable Momentum Horizontal Carousels
  function initDraggableCarousels() {
    document.querySelectorAll(".draggable-carousel").forEach((track) => {
      let isDown = false;
      let startX = 0;
      let scrollLeft = 0;
      let vel = 0;
      let lastX = 0;
      let momentumId = null;

      track.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "touch" || e.target.closest("button")) return;
        isDown = true;
        track.classList.add("is-dragging");
        startX = e.pageX;
        lastX = e.pageX;
        scrollLeft = track.scrollLeft;
        vel = 0;
        cancelAnimationFrame(momentumId);
      });

      window.addEventListener("pointermove", (e) => {
        if (!isDown) return;
        const dx = e.pageX - startX;
        vel = e.pageX - lastX;
        lastX = e.pageX;
        track.scrollLeft = scrollLeft - dx;
      });

      window.addEventListener("pointerup", () => {
        if (!isDown) return;
        isDown = false;
        track.classList.remove("is-dragging");
        const glide = () => {
          if (Math.abs(vel) < 0.6) return;
          track.scrollLeft -= vel * 1.4;
          vel *= 0.92;
          momentumId = requestAnimationFrame(glide);
        };
        if (!prefersReducedMotion) glide();
      });
    });

    document.querySelectorAll("[data-carousel-prev], [data-carousel-next]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.carouselPrev || btn.dataset.carouselNext;
        const track = document.getElementById(id);
        if (!track) return;
        const dir = btn.dataset.carouselPrev ? -1 : 1;
        track.scrollBy({
          left: dir * Math.max(280, track.clientWidth * 0.72),
          behavior: prefersReducedMotion ? "auto" : "smooth",
        });
      });
    });
  }

  // GSAP Entrance, ScrollTrigger & Magnetic Buttons
  function initMotionSystem() {
    window.addEventListener(
      "scroll",
      () => el.siteHeader.classList.toggle("is-scrolled", window.scrollY > 24),
      { passive: true }
    );

    if (!isTouchDevice && !prefersReducedMotion) {
      document.querySelectorAll(".btn-magnetic").forEach((btn) => {
        btn.addEventListener("pointermove", (e) => {
          const r = btn.getBoundingClientRect();
          const mx = (e.clientX - r.left - r.width / 2) * 0.22;
          const my = (e.clientY - r.top - r.height / 2) * 0.22;
          btn.style.transform = `translate3d(${mx.toFixed(1)}px, ${my.toFixed(1)}px, 0)`;
        });
        btn.addEventListener("pointerleave", () => {
          btn.style.transform = "";
        });
      });
    }

    if (window.gsap && !prefersReducedMotion) {
      if (window.ScrollTrigger) window.gsap.registerPlugin(window.ScrollTrigger);

      window.gsap.from("[data-hero-reveal]", {
        opacity: 0,
        y: 26,
        duration: 0.75,
        stagger: 0.1,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });

      if (window.ScrollTrigger) {
        document.querySelectorAll("[data-reveal-section]").forEach((sec) => {
          window.gsap.from(sec.querySelector(".section-head"), {
            scrollTrigger: { trigger: sec, start: "top 86%", once: true },
            opacity: 0,
            y: 24,
            duration: 0.65,
            ease: "power3.out",
            clearProps: "transform,opacity",
          });
        });
      }
    }
  }

  // Movie Details Modal with Similar Recommendations
  function getSimilarCatalogMovies(movie) {
    const genre = (movie.genre || "").toLowerCase();
    return state.catalog
      .filter((m) => m.title.toLowerCase() !== (movie.title || "").toLowerCase())
      .sort((a, b) => {
        const aMatch = (a.genre || "").toLowerCase() === genre ? 1 : 0;
        const bMatch = (b.genre || "").toLowerCase() === genre ? 1 : 0;
        return bMatch - aMatch;
      })
      .slice(0, 3);
  }

  function openMovieModal(movie, sourceEl = null) {
    state.activeModalMovie = movie;

    if (movie.poster_url) {
      el.modalBgPoster.style.backgroundImage = `url("${movie.poster_url}")`;
    } else {
      el.modalBgPoster.style.backgroundImage = "radial-gradient(circle at 50% 30%, #780000, #08090B)";
    }

    el.modalPosterCol.innerHTML = posterMediaHtml(movie, true);
    wirePosterImage(el.modalPosterCol, movie);

    el.modalTitle.textContent = movie.title;
    const credits = [
      movie.director ? `Directed by ${movie.director}` : null,
      movie.actors ? `Starring ${movie.actors}` : null,
    ].filter(Boolean).join(" · ");
    el.modalCredits.textContent = credits;
    el.modalCredits.classList.add("hidden"); filmExtras(movie);
    el.modalDescription.textContent = movie.plot || movie.description || "Synopsis unavailable.";

    const badges = [
      movie.year ? `<span class="modal-badge">${esc(movie.year)}</span>` : "",
      movie.genre ? `<span class="modal-badge">${esc(movie.genre)}</span>` : "",
      movie.language ? `<span class="modal-badge">${esc(movie.language)}</span>` : "",
      movie.runtime ? `<span class="modal-badge">${esc(movie.runtime)}</span>` : "",
      movie.rating ? `<span class="modal-badge accent">${movie.rating_source==="TMDB"?"TMDB":"IMDb"} ★ ${esc(movie.rating)}</span>` : "",
      movie.match_percent ? `<span class="modal-badge accent">${movie.match_percent}% match</span>` : "",
    ].filter(Boolean);
    el.modalMetaRow.innerHTML = badges.join("");

    if (movie.ai_explanation) {
      el.modalAiText.textContent = movie.ai_explanation;
      el.modalAiBox.classList.remove("hidden");
    } else {
      el.modalAiBox.classList.add("hidden");
    }

    el.modalSimilarBtn.hidden=movie.kind==="series";
    const similar = movie.kind==="series"?[]:getSimilarCatalogMovies(movie);
    if (similar.length) {
      el.modalSimilarStrip.innerHTML = "";
      similar.forEach((sim) => {
        const item = document.createElement("div");
        item.className = "similar-mini";
        item.innerHTML = `
          <div class="similar-mini-poster">${posterMediaHtml(sim, false)}</div>
          <div class="similar-mini-title">${esc(sim.title)}</div>
        `;
        wirePosterImage(item, sim);
        item.addEventListener("click", () => openMovieModal(sim));
        el.modalSimilarStrip.appendChild(item);
      });
      el.modalSimilarBlock.classList.remove("hidden");
    } else {
      el.modalSimilarBlock.classList.add("hidden");
    }

    syncWatchlistButtons();
    el.movieModal.classList.remove("hidden");

    el.modalSurface.scrollTop=0;
    if (sourceEl && window.gsap && !prefersReducedMotion) {
      const srcRect = sourceEl.getBoundingClientRect();
      const dx = srcRect.left + srcRect.width / 2 - window.innerWidth / 2;
      const dy = srcRect.top + srcRect.height / 2 - window.innerHeight / 2;
      el.movieModal.classList.add("is-open");
      window.gsap.fromTo(
        el.modalSurface,
        { x: dx * 0.25, y: dy * 0.25, scale: 0.88, opacity: 0 },
        { x: 0, y: 0, scale: 1, opacity: 1, duration: 0.45, ease: "power3.out", clearProps: "transform,opacity" }
      );
    } else {
      requestAnimationFrame(() => el.movieModal.classList.add("is-open"));
    }

    document.body.style.overflow = "hidden";
    el.closeModalBtn.focus();
  }

  function closeMovieModal() {
    el.movieModal.classList.remove("is-open");
    setTimeout(() => {
      el.movieModal.classList.add("hidden");
      document.body.style.overflow = "";
      state.activeModalMovie = null;
    }, prefersReducedMotion ? 0 : 260);
  }

  // Watchlist Section
  function renderWatchlistSection() {
    el.watchlistGrid.innerHTML = "";
    if (!state.watchlist.length) {
      el.clearWatchlistBtn.classList.add("hidden");
      el.watchlistGrid.innerHTML = `
        <div class="empty-notice">
          Your watchlist is empty. Hover any movie poster and click <strong>+ Watchlist</strong> to save films for later.
        </div>
      `;
      return;
    }
    el.clearWatchlistBtn.classList.remove("hidden");
    state.watchlist.forEach((movie) => {
      el.watchlistGrid.appendChild(createMovieCard(movie));
    });
  }

  // API Loaders
  async function loadHealth() {
    try {
      const res = await fetch("/api/health");
      const data = await res.json();
      const aiReady = data.ollama_connected && data.has_chat_model && data.has_embedding_model;
      const catalogReady = data.catalog_count > 0;
      el.ollamaStatusPill.querySelector(".label").textContent = aiReady ? "AI" : "Catalog";
      el.ollamaStatusPill.classList.toggle("online", aiReady || catalogReady);
      el.ollamaStatusPill.classList.toggle("offline", !aiReady && !catalogReady);
      el.ollamaStatusPill.title = aiReady ? `AI ready (${data.chat_model})` : catalogReady ? "Catalog matching active. Ollama offline." : "Catalog unavailable";

      const omdbReady = data.tmdb_configured || (data.omdb_configured && !data.omdb_error);
      el.omdbStatusPill.classList.toggle("online", omdbReady);
      el.omdbStatusPill.classList.toggle("offline", !omdbReady);
      el.omdbStatusPill.title = data.tmdb_configured ? "TMDB posters · OMDb backup" : data.omdb_error || (omdbReady ? "OMDb posters active" : "OMDb key missing");

      if (data.omdb_error && !data.tmdb_configured) {
        el.omdbNoticeText.textContent = data.omdb_error;
        el.omdbNotice.classList.remove("hidden");
      } else {
        el.omdbNotice.classList.add("hidden");
      }
    } catch {
      el.ollamaStatusPill.classList.add("offline");
    }
  }

  async function loadFeatured() {
    try {
      const res = await fetch("/api/featured?limit=7");
      const data = await res.json();
      buildHeroGallery(data.movies || []);
      loadHealth(); // refresh if OMDb reported 401 during fetch
    } catch {
      // Non-fatal
    }
  }

  async function loadGenresAndLanguages() {
    try {
      const res = await fetch("/api/genres");
      const data = await res.json();

      (data.genres || []).forEach((genre) => {
        const label = genre.charAt(0).toUpperCase() + genre.slice(1);
        const opt = document.createElement("option");
        opt.value = genre;
        opt.textContent = label;
        el.aiGenreSelect.appendChild(opt);

        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "genre-chip";
        chip.dataset.genre = genre;
        chip.textContent = label;
        chip.addEventListener("click", () => {
          document.querySelectorAll("#catalogGenreChips .genre-chip").forEach((c) => c.classList.remove("active"));
          chip.classList.add("active");
          state.catalogGenre = genre;
          renderFilteredCatalog();
        });
        el.catalogGenreChips.appendChild(chip);
      });

      (data.languages || []).forEach((lang) => {
        const o1 = document.createElement("option");
        o1.value = lang;
        o1.textContent = lang;
        el.aiLanguageSelect.appendChild(o1);

        const o2 = document.createElement("option");
        o2.value = lang;
        o2.textContent = lang;
        el.catalogLanguageSelect.appendChild(o2);
      });

      const allChip = el.catalogGenreChips.querySelector('[data-genre="all"]');
      allChip.addEventListener("click", () => {
        document.querySelectorAll("#catalogGenreChips .genre-chip").forEach((c) => c.classList.remove("active"));
        allChip.classList.add("active");
        state.catalogGenre = "all";
        renderFilteredCatalog();
      });
    } catch {
      // Non-fatal
    }
  }

  async function loadSectionCarousel(url, targetEl) {
    try {
      const res = await fetch(url);
      const data = await res.json();
      targetEl.innerHTML = "";
      (data.movies || []).forEach((movie) => {
        targetEl.appendChild(createMovieCard(movie));
      });
    } catch {
      targetEl.innerHTML = `<div class="empty-notice">Unable to load films right now.</div>`;
    }
  }

  async function loadCatalog() {
    try {
      const res = await fetch("/api/movies");
      const data = await res.json();
      state.catalog = data.movies || [];
      el.catalogMovieTitles.innerHTML = "";
      state.catalog.forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.title;
        el.catalogMovieTitles.appendChild(opt);
      });
      renderFilteredCatalog();
    } catch {
      el.catalogGrid.innerHTML = `<div class="empty-notice">Unable to load movie library.</div>`;
    }
  }

  function renderFilteredCatalog() {
    const g = state.catalogGenre.toLowerCase();
    const l = state.catalogLanguage.toLowerCase();
    const q = state.catalogQuery.toLowerCase();

    const filtered = state.catalog.filter((m) => {
      const okGenre = g === "all" || (m.genre || "").toLowerCase() === g;
      const okLang =
        l === "all" ||
        (m.language || "").toLowerCase().includes(l) ||
        (m.languages_full || "").toLowerCase().includes(l);
      const okQuery =
        !q ||
        m.title.toLowerCase().includes(q) ||
        (m.plot || m.description || "").toLowerCase().includes(q);
      return okGenre && okLang && okQuery;
    });

    el.catalogCounter.textContent = `${filtered.length} ${filtered.length === 1 ? "movie" : "movies"}`;
    el.catalogGrid.innerHTML = "";

    if (!filtered.length) {
      el.catalogGrid.innerHTML = `<div class="empty-notice">No movies match these filters. Try adjusting genre or language.</div>`;
      return;
    }

    filtered.forEach((movie) => {
      el.catalogGrid.appendChild(createMovieCard(movie));
    });
  }

  // AI Recommendations
  function startLoadingSteps() {
    const steps = [
      "Understanding the mood and themes of your request...",
      "Comparing themes across your film library...",
      "Enriching recommendations with OMDb posters and details...",
    ];
    let idx = 0;
    el.loadingStepText.textContent = steps[0];
    clearInterval(state.loadingStepTimer);
    state.loadingStepTimer = setInterval(() => {
      idx = (idx + 1) % steps.length;
      el.loadingStepText.textContent = steps[idx];
    }, 2200);
  }

  async function runRecommendation() {
    const query = el.aiQueryInput.value.trim();
    const favorite = el.favoriteMovieInput.value.trim();
    const genre = el.aiGenreSelect.value;
    const language = el.aiLanguageSelect.value;
    const mood = state.activeMood;

    if (!query && !mood && !favorite) {
      showToast("Describe what you feel like watching, or choose a mood below.");
      el.aiQueryInput.focus();
      return;
    }

    el.resultsSection.classList.remove("hidden");
    el.loadingPanel.classList.remove("hidden");
    el.errorPanel.classList.add("hidden");
    el.resultsContent.classList.add("hidden");
    el.searchSubmitBtn.disabled = true;
    startLoadingSteps();

    el.resultsSection.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          mood,
          genre,
          language,
          favorite_movie: favorite || null,
          top_k: 6,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        el.loadingPanel.classList.add("hidden");
        el.errorTitle.textContent = data.error || "Unable to generate recommendations";
        el.errorMessage.textContent = data.details || "";
        el.errorHint.textContent = data.hint || "";
        el.errorPanel.classList.remove("hidden");
        return;
      }

      el.resultsQueryLabel.textContent = `"${data.query}"`;
      el.modelTag.textContent = data.model || "qwen3:1.7b";
      el.aiSummaryText.textContent = data.ai_summary || "";

      el.recommendationsGrid.innerHTML = "";
      (data.recommendations || []).forEach((movie) => {
        el.recommendationsGrid.appendChild(createMovieCard(movie, { showMatch: true, showAiWhy: true }));
      });

      el.loadingPanel.classList.add("hidden");
      el.resultsContent.classList.remove("hidden");

      if (window.gsap && !prefersReducedMotion) {
        window.gsap.fromTo(
          el.recommendationsGrid.querySelectorAll(".movie-card"),
          { opacity: 0, y: 24 },
          { opacity: 1, y: 0, duration: 0.55, stagger: 0.06, ease: "power3.out", clearProps: "transform,opacity" }
        );
      }
    } catch (err) {
      el.loadingPanel.classList.add("hidden");
      el.errorTitle.textContent = "Connection Error";
      el.errorMessage.textContent = "Unable to reach the Flask backend.";
      el.errorHint.textContent = err.message || "";
      el.errorPanel.classList.remove("hidden");
    } finally {
      clearInterval(state.loadingStepTimer);
      el.searchSubmitBtn.disabled = false;
    }
  }

  function findSimilarTo(title) {
    el.favoriteMovieInput.value = title;
    el.aiQueryInput.value = `Recommend movies similar to ${title}`;
    if (!el.movieModal.classList.contains("hidden")) closeMovieModal();
    runRecommendation();
  }

  // Event Bindings
  el.aiSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runRecommendation();
  });

  document.querySelectorAll(".chip-btn").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (chip.dataset.moodTrigger) {
        const moodVal = chip.dataset.moodTrigger;
        state.activeMood = moodVal;
        el.moodGrid.querySelectorAll(".mood-pill").forEach((p) => {
          p.classList.toggle("active", p.dataset.mood === moodVal);
        });
        el.clearMoodBtn.classList.remove("hidden");
        mix.textContent="Shuffle · "+moodVal;
        mix.scrollIntoView({block:"center"});
        mix.click();
        return;
      }
      el.aiQueryInput.value = chip.dataset.query || "";
      if (chip.dataset.favorite) el.favoriteMovieInput.value = chip.dataset.favorite;
      runRecommendation();
    });
  });

  el.moodGrid.querySelectorAll(".mood-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const mood = pill.dataset.mood;
      if (state.activeMood === mood) {
        state.activeMood = null; resetDeck(); mix.textContent="Shuffle films";
        pill.classList.remove("active");
        el.clearMoodBtn.classList.add("hidden");
        return;
      }
      el.moodGrid.querySelectorAll(".mood-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.activeMood = mood;
      el.clearMoodBtn.classList.remove("hidden");
      mix.textContent="Shuffle · "+mood;
      mix.click();
      document.querySelector(".mixer").scrollIntoView({block:"center",behavior:prefersReducedMotion?"auto":"smooth"});
    });
  });

  el.clearMoodBtn.addEventListener("click", () => {
    state.activeMood = null; resetDeck(); mix.textContent="Shuffle films";
    el.moodGrid.querySelectorAll(".mood-pill").forEach((p) => p.classList.remove("active"));
    el.clearMoodBtn.classList.add("hidden");
  });

  el.catalogLanguageSelect.addEventListener("change", (e) => {
    state.catalogLanguage = e.target.value;
    renderFilteredCatalog();
  });

  el.catalogSearchInput.addEventListener("input", (e) => {
    state.catalogQuery = e.target.value;
    renderFilteredCatalog();
  });

  el.clearWatchlistBtn.addEventListener("click", () => {
    state.watchlist = [];
    saveWatchlist();
    showToast("Watchlist cleared");
  });

  el.closeModalBtn.addEventListener("click", closeMovieModal);
  el.movieModal.addEventListener("click", (e) => {
    if (e.target === el.movieModal) closeMovieModal();
  });
  el.modalSimilarBtn.addEventListener("click", () => {
    if (state.activeModalMovie) findSimilarTo(state.activeModalMovie.title);
  });
  el.modalWatchlistBtn.addEventListener("click", () => {
    if (state.activeModalMovie) toggleWatchlist(state.activeModalMovie);
  });

  el.mobileMenuBtn.addEventListener("click", () => {
    const isHidden = el.mobileNav.classList.toggle("hidden");
    el.mobileMenuBtn.setAttribute("aria-expanded", String(!isHidden));
  });
  document.querySelectorAll(".mobile-nav-link").forEach((link) => {
    link.addEventListener("click", () => {
      el.mobileNav.classList.add("hidden");
      el.mobileMenuBtn.setAttribute("aria-expanded", "false");
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.movieModal.classList.contains("hidden")) {
      closeMovieModal();
    }
  });

  window.addEventListener("resize", () => {
    if (state.featured.length) updateHeroTransforms();
  });

  // Boot
  initHeroInteractions();
  initDraggableCarousels();
  initMotionSystem();
  renderWatchlistSection();
  syncWatchlistButtons();
  loadGenresAndLanguages();
  loadFeatured();
  loadCatalog();
  initRankings();
  initSeries();
  loadSectionCarousel("/api/cinema/tamil?limit=37", el.tamilGrid);
  loadSectionCarousel("/api/cinema/hollywood?limit=18", el.hollywoodGrid);
  loadSectionCarousel("/api/archive?limit=10", el.archiveGrid);
})();
