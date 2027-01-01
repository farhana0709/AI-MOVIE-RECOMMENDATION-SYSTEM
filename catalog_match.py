"""Small, in-memory TF-IDF recommender for deployments without Ollama."""
import math
import re
from collections import Counter

# Searchable themes for films already featured in the website's carousels.
THEMES = {
    "96": "A bittersweet reunion brings back memories of first love and heartbreak.",
    "Vikram": "An undercover mission uncovers a dangerous crime network.",
    "Kaithi": "A father faces a dangerous rescue mission to reunite with his daughter.",
    "Vada Chennai": "A young athlete gets caught in a gang rivalry.",
    "Asuran": "A father fights for his family after a tragic loss.",
    "Super Deluxe": "Interconnected stories mix dark comedy, crime and family secrets.",
    "Ratsasan": "A detective investigates a series of murders by a serial killer.",
    "Jai Bhim": "A lawyer seeks justice in a missing person case.",
    "Soorarai Pottru": "An inspiring struggle to make air travel affordable.",
    "La La Land": "A bittersweet musical romance about love and career dreams.",
    "Sita Ramam": "A soldier's love letters reveal a tragic romance.",
    "Dune": "A space adventure about survival and power on a desert planet.",
}

def tokens(text):
    return set(re.findall(r"[a-z0-9]+", text.lower())) - set(
        "a an and about the with of for to that movie movies film films like similar i me suggest want watch".split()
    )

def rank(movies, extras, query, genre, language, favorite, limit):
    catalog = dict(movies)
    for film in extras:
        title = film["title"]
        catalog.setdefault(title, dict(film, description=THEMES.get(title, "")))

    terms = tokens(query)
    for family in ("love romantic romance", "sad emotional heartbreak tragic drama",
                   "funny happy comedy", "scary horror", "thriller suspense crime",
                   "sci fiction space", "animation animated cartoon"):
        if terms.intersection(family.split()):
            terms.update(family.split())

    docs = {}
    for title, film in catalog.items():
        docs[title] = tokens(" ".join(film[k] for k in ("title", "genre", "description")))
        if (favorite and favorite.lower() == title.lower()) or "similar to " + title.lower() in query.lower():
            favorite = title
            terms.update(docs[title])

    languages = {m["language"].lower() for m in catalog.values()}
    lang = (language or "all").lower()
    inferred = languages & terms
    if lang == "all" and len(inferred) == 1:
        lang = inferred.pop()

    counts = Counter(word for doc in docs.values() for word in doc)
    weights = {w: (1 + math.log((1 + len(docs))/(1 + n)))**2 for w, n in counts.items()}
    def mass(words):
        return sum(weights.get(w, 0) for w in words)

    results = []
    for title, doc in docs.items():
        film = catalog[title]
        if title == favorite or (genre or "all").lower() not in ("all", film["genre"].lower()):
            continue
        if lang not in ("all", film["language"].lower(), film.get("language_code", "")):
            continue
        common = terms & doc
        score = mass(common) / math.sqrt(max(1, mass(terms) * mass(doc)))
        reason = ", ".join(sorted(common, key=lambda w: (-weights[w], w))[:3])
        results.append(dict(film, similarity_score=round(score, 3),
                            match_percent=round(score * 100),
                            ai_explanation="Matching keywords: " + reason if reason else film["description"]))
    results.sort(key=lambda m: -m["similarity_score"])
    matches = [m for m in results if m["similarity_score"]]
    mood = re.search(r"mood: ([^(|]+)", query.lower())
    if mood:
        genres = {
            "happy": {"comedy","animation"}, "feel good": {"comedy","romance","animation"},
            "romantic": {"romance"}, "emotional": {"drama","romance"},
            "thriller": {"crime","thriller"}, "mystery": {"crime","thriller"},
            "adventure": {"action","sci-fi","fantasy","animation"},
        }.get(mood.group(1).strip(), set())
        preferred = [m for m in results if m["genre"].lower() in genres]
        if preferred:
            matches = preferred
    if matches:
        return matches[:limit], "Ranked by matching themes and keywords in the CineMind catalog."
    if results:
        return results[:limit], "No keyword matches. Here are other films from the selected catalog."
    return [], "No films match these filters. Try All Genres or All Languages."
