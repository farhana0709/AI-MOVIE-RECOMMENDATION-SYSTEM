from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import threading

from dotenv import load_dotenv

from embedding import create_embedding
import omdb_client
from rag import generate_web_recommendations
from retriever import (
    genre_files,
    load_documents,
    retrieve_documents_with_scores,
)
from similarity import cosine_similarity

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

CACHE_DIR = os.path.join(BASE_DIR, ".cache")
EMBEDDINGS_CACHE_FILE = os.path.join(CACHE_DIR, "embeddings_cache.json")

CATALOG_LANGUAGE_FALLBACK = {
    "Drishyam": ("ml", "Malayalam"),
}

MOOD_PROMPTS = {
    "happy": "uplifting joyful fun comedy cheerful adventures laughter positive energy",
    "emotional": "deeply moving poignant drama human struggle friendship hope heartbreak sacrifice",
    "romantic": "love relationships heartfelt emotional connection drama passion human bond",
    "thriller": "intense suspenseful crime mystery psychological thriller twists investigation tension",
    "nostalgic": "classic timeless childhood memories friendship wonder adventure heartwarming",
    "feel good": "inspiring hopeful feel-good family triumph warmth comedy kindness",
    "feel-good": "inspiring hopeful feel-good family triumph warmth comedy kindness",
    "mystery": "enigma detective clues investigation suspense dark secrets psychological puzzle",
    "adventure": "epic quest journey exploration space fantasy action survival mission",
    "sad": "deeply moving emotional heartbreaking tearjerker drama struggle loss",
    "suspenseful": "intense suspenseful crime mystery thriller twists tension",
    "adventurous": "epic quest journey exploration space fantasy action survival mission",
}

FEATURED_HERO_MOVIES = [
    {"title": "Interstellar", "year": "2014", "genre": "sci-fi", "language": "English"},
    {"title": "Inception", "year": "2010", "genre": "sci-fi", "language": "English"},
    {"title": "Dune", "year": "2021", "genre": "sci-fi", "language": "English"},
    {"title": "96", "year": "2018", "genre": "romance", "language": "Tamil"},
    {"title": "Vikram", "year": "2022", "genre": "action", "language": "Tamil"},
    {"title": "Sita Ramam", "year": "2022", "genre": "romance", "language": "Telugu"},
    {"title": "La La Land", "year": "2016", "genre": "drama", "language": "English"},
]

TAMIL_CINEMA_TITLES = [
    {"title": "96", "year": "2018", "genre": "romance", "language": "Tamil"},
    {"title": "Vikram", "year": "2022", "genre": "action", "language": "Tamil"},
    {"title": "Kaithi", "year": "2019", "genre": "action", "language": "Tamil"},
    {"title": "Vada Chennai", "year": "2018", "genre": "crime", "language": "Tamil"},
    {"title": "Asuran", "year": "2019", "genre": "drama", "language": "Tamil"},
    {"title": "Super Deluxe", "year": "2019", "genre": "thriller", "language": "Tamil"},
    {"title": "Ratsasan", "year": "2018", "genre": "thriller", "language": "Tamil"},
    {"title": "Jai Bhim", "year": "2021", "genre": "drama", "language": "Tamil"},
    {"title": "Soorarai Pottru", "year": "2020", "genre": "drama", "language": "Tamil"},
]


class OllamaUnavailableError(Exception):
    """Raised when the local Ollama service or required model cannot be reached."""


def _text_hash(text):
    model = os.getenv("EMBEDDING_MODEL", "nomic-embed-text")
    payload = f"{model}::{text}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _resolve_genre_filepath(filename):
    direct = os.path.join(BASE_DIR, filename)
    if os.path.exists(direct):
        return direct
    lower = os.path.join(BASE_DIR, filename.lower())
    if os.path.exists(lower):
        return lower
    return direct


class MovieRecommenderService:
    def __init__(self):
        self._lock = threading.Lock()
        self.movies = {}
        self.documents = {}
        self.movie_embeddings = {}
        self.document_embeddings = {}
        self._embedding_cache = self._load_embedding_cache()
        self._load_knowledge_base()

    def _load_embedding_cache(self):
        if os.path.exists(EMBEDDINGS_CACHE_FILE):
            try:
                with open(EMBEDDINGS_CACHE_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, dict):
                        return data
            except Exception:
                pass
        return {"movies": {}, "documents": {}}

    def _save_embedding_cache(self):
        try:
            os.makedirs(CACHE_DIR, exist_ok=True)
            with open(EMBEDDINGS_CACHE_FILE, "w", encoding="utf-8") as f:
                json.dump(self._embedding_cache, f)
        except Exception:
            pass

    def _load_knowledge_base(self):
        movies = {}
        for genre, filename in genre_files.items():
            filepath = _resolve_genre_filepath(filename)
            if not os.path.exists(filepath):
                continue
            with open(filepath, "r", encoding="utf-8") as file:
                for line in file:
                    if ":" in line:
                        name, description = line.strip().rsplit(":", 1)
                        title = name.strip()
                        lang_code, lang_name = CATALOG_LANGUAGE_FALLBACK.get(
                            title, ("en", "English")
                        )
                        movies[title] = {
                            "title": title,
                            "description": description.strip(),
                            "genre": genre,
                            "language_code": lang_code,
                            "language": lang_name,
                        }
        from catalog_match import THEMES
        with open(os.path.join(BASE_DIR, "more_films.json"), encoding="utf8") as stream:
            self.additional = json.load(stream)
        for film in self.additional:
            movies[film["title"]] = film
        for film in TAMIL_CINEMA_TITLES + FEATURED_HERO_MOVIES:
            title = film["title"]
            movies.setdefault(title, dict(film, description=THEMES.get(title, title),
                language_code={"Tamil":"ta","English":"en","Telugu":"te"}[film["language"]]))
        self.movies = movies
        self.documents = load_documents()

    def _get_or_create_embedding(self, bucket, key, text):
        digest = _text_hash(text)
        cached_entry = self._embedding_cache.get(bucket, {}).get(key)
        if (
            isinstance(cached_entry, dict)
            and cached_entry.get("hash") == digest
            and isinstance(cached_entry.get("vector"), list)
        ):
            return cached_entry["vector"], False

        vector = create_embedding(text)
        self._embedding_cache.setdefault(bucket, {})[key] = {
            "hash": digest,
            "vector": vector,
        }
        return vector, True

    def ensure_embeddings(self):
        with self._lock:
            dirty = False
            try:
                for title, details in self.movies.items():
                    if title not in self.movie_embeddings:
                        vec, created = self._get_or_create_embedding(
                            "movies", title, details["description"]
                        )
                        self.movie_embeddings[title] = vec
                        dirty = dirty or created

                for filename, content in self.documents.items():
                    if filename not in self.document_embeddings:
                        vec, created = self._get_or_create_embedding(
                            "documents", filename, content
                        )
                        self.document_embeddings[filename] = vec
                        dirty = dirty or created

                if dirty:
                    self._save_embedding_cache()
            except Exception as exc:
                raise OllamaUnavailableError(
                    f"Could not generate embeddings from Ollama ({os.getenv('BASE_URL', 'http://localhost:11434/v1')}). "
                    f"Ensure Ollama is running and 'nomic-embed-text' is pulled. Details: {exc}"
                ) from exc

    def _enrich_movie(self, movie_dict):
        enriched = dict(movie_dict)
        omdb = omdb_client.fetch_movie(enriched["title"], year=enriched.get("year") or None, kind=enriched.get("kind","movie"))
        if omdb:
            enriched["poster_url"] = omdb.get("poster_url")
            enriched["rating"] = omdb.get("rating")
            enriched["year"] = omdb.get("year") or enriched.get("year", "")
            enriched["plot"] = omdb.get("plot") or enriched.get("description", "")
            enriched["director"] = omdb.get("director") or ""
            enriched["actors"] = omdb.get("actors") or ""
            enriched["writer"] = omdb.get("writer") or ""
            enriched["runtime"] = omdb.get("runtime") or ""
            enriched["imdb_id"] = omdb.get("imdb_id") or ""
            enriched["genres_full"] = omdb.get("genres_full") or ""
            if omdb.get("genre") and not enriched.get("genre"):
                enriched["genre"] = omdb["genre"]
            if omdb.get("language"):
                enriched["language"] = omdb["language"]
            if omdb.get("languages_full"):
                enriched["languages_full"] = omdb["languages_full"]
        else:
            enriched.setdefault("poster_url", None)
            enriched.setdefault("rating", None)
            enriched.setdefault("year", "")
            enriched.setdefault("plot", enriched.get("description", ""))
            enriched.setdefault("director", "")
            enriched.setdefault("actors", "")
            enriched.setdefault("runtime", "")
            enriched.setdefault("imdb_id", "")
            enriched.setdefault("genres_full", "")
        return enriched

    def _enrich_batch(self, items):
        if not items:
            return []
        if not omdb_client.is_configured():
            return [self._enrich_movie(item) for item in items]

        with ThreadPoolExecutor(max_workers=6) as pool:
            return list(pool.map(self._enrich_movie, items))

    def get_catalog(self, genre=None, language=None, query=None):
        items = list(self.movies.values())

        if genre and genre.lower() != "all":
            g_low = genre.strip().lower()
            items = [m for m in items if m["genre"].lower() == g_low]

        if query:
            q_low = query.strip().lower()
            items = [
                m
                for m in items
                if q_low in m["title"].lower()
                or q_low in m["description"].lower()
                or q_low in m["genre"].lower()
            ]

        enriched = self._enrich_batch(items)

        if language and language.lower() != "all":
            l_low = language.strip().lower()
            enriched = [
                m
                for m in enriched
                if l_low in (m.get("language") or "").lower()
                or l_low in (m.get("languages_full") or "").lower()
                or (m.get("language_code") or "").lower() == l_low
            ]

        return enriched

    def get_genres_and_languages(self):
        genres = list(dict.fromkeys(m["genre"].lower() for m in self.movies.values()))
        languages = ["English", "Tamil", "Malayalam", "Hindi", "Telugu"]
        return {"genres": genres, "languages": languages}

    def get_featured(self, limit=7):
        enriched = self._enrich_batch(FEATURED_HERO_MOVIES[:limit])
        return {
            "movies": enriched,
            "omdb_configured": omdb_client.is_configured(),
        }

    def get_archive_picks(self, limit=10):
        archive_titles = [
            "Drishyam",
            "The Shawshank Redemption",
            "The Dark Knight",
            "Interstellar",
            "Se7en",
            "Coco",
            "Gladiator",
            "Arrival",
            "Good Will Hunting",
            "Mad Max: Fury Road",
        ]
        selected = [self.movies[t] for t in archive_titles if t in self.movies][:limit]
        enriched = self._enrich_batch(selected)
        return {
            "movies": enriched,
            "source": "knowledge_base",
            "omdb_configured": omdb_client.is_configured(),
        }

    def get_tamil_cinema(self, limit=9):
        enriched = self._enrich_batch(([m for m in self.additional if m["language"]=="Tamil"] + TAMIL_CINEMA_TITLES)[:limit])
        return {
            "movies": enriched,
            "source": "omdb",
            "omdb_configured": omdb_client.is_configured(),
        }

    def get_hollywood_picks(self, limit=10):
        hollywood_titles = [
            "Interstellar",
            "Inception",
            "The Dark Knight",
            "The Shawshank Redemption",
            "Se7en",
            "Forrest Gump",
            "Gladiator",
            "The Matrix",
            "Arrival",
            "John Wick",
        ]
        selected = ([m for m in self.additional if m["language"]=="English"] +
                    [self.movies[t] for t in hollywood_titles if t in self.movies])[:limit]
        enriched = self._enrich_batch(selected)
        return {
            "movies": enriched,
            "source": "knowledge_base",
            "omdb_configured": omdb_client.is_configured(),
        }

    def recommend(
        self,
        user_query="",
        mood=None,
        genre=None,
        language=None,
        favorite_movie=None,
        top_k=6,
    ):
        parts = []
        if user_query and user_query.strip():
            parts.append(user_query.strip())
        if mood and mood.strip():
            mood_key = mood.strip().lower()
            mood_desc = MOOD_PROMPTS.get(mood_key, mood_key)
            parts.append(f"Mood: {mood_key} ({mood_desc})")
        if favorite_movie and favorite_movie.strip():
            fav = favorite_movie.strip()
            fav_entry = self.movies.get(fav)
            if fav_entry:
                parts.append(f"Similar to {fav}: {fav_entry['description']}")
            else:
                parts.append(f"Movies similar to {fav}")
        if genre and genre.strip().lower() != "all":
            parts.append(f"Genre preference: {genre.strip()}")
        if language and language.strip().lower() != "all":
            parts.append(f"Language preference: {language.strip()}")

        effective_query = " | ".join(parts).strip()
        if not effective_query:
            raise ValueError("Please enter a search prompt, mood, or favourite movie.")

        from catalog_match import rank

        def catalog_results():
            items, summary = rank(self.movies, TAMIL_CINEMA_TITLES + FEATURED_HERO_MOVIES,
                                  effective_query, genre, language, favorite_movie, top_k)
            return {
                "query": effective_query, "ai_summary": summary,
                "recommendations": self._enrich_batch(items),
                "retrieved_documents": [], "omdb_configured": omdb_client.is_configured(),
                "model": "Catalog · TF-IDF", "embedding_model": None,
            }

        if os.getenv("RENDER") and "localhost:11434" in os.getenv("BASE_URL", "localhost:11434"):
            return catalog_results()

        try:
            self.ensure_embeddings()
            user_embedding = create_embedding(effective_query)
        except Exception:
            return catalog_results()

        candidate_titles = list(self.movies.keys())
        if genre and genre.strip().lower() != "all":
            g_low = genre.strip().lower()
            filtered = [t for t in candidate_titles if self.movies[t]["genre"].lower() == g_low]
            if filtered:
                candidate_titles = filtered

        if language and language.strip().lower() != "all":
            l_low = language.strip().lower()
            lang_filtered = [
                t
                for t in candidate_titles
                if self.movies[t].get("language", "").lower() == l_low
                or self.movies[t].get("language_code", "").lower() == l_low
            ]
            if lang_filtered:
                candidate_titles = lang_filtered

        if favorite_movie and favorite_movie.strip() in self.movies and len(candidate_titles) > top_k:
            fav_title = favorite_movie.strip()
            if "similar" in effective_query.lower():
                candidate_titles = [t for t in candidate_titles if t != fav_title]

        scores = {}
        for title in candidate_titles:
            scores[title] = cosine_similarity(user_embedding, self.movie_embeddings[title])

        ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)[:top_k]

        movie_context = ""
        ranked_records = []
        for idx, (title, score) in enumerate(ranked):
            details = self.movies[title]
            if idx < 3:
                movie_context += (
                    f"\nMovie: {title}\n"
                    f"Genre: {details['genre']}\n"
                    f"Description: {details['description']}\n"
                )
            ranked_records.append((title, float(score), details))

        top_docs = retrieve_documents_with_scores(
            effective_query, self.documents, self.document_embeddings, top_k=2
        )
        retrieved_context = ""
        retrieved_docs_meta = []
        for doc_score, filename in top_docs:
            retrieved_context += f"\nDocument: {filename}\n{self.documents[filename]}\n\n"
            retrieved_docs_meta.append(
                {
                    "filename": filename,
                    "similarity_score": round(float(doc_score), 3),
                }
            )

        final_context = f"""
Recommended Movies:
{movie_context}

Retrieved Genre Documents:
{retrieved_context}
"""

        top_titles = [t for t, _, _ in ranked_records[:3]]
        try:
            ai_result = generate_web_recommendations(effective_query, top_titles, final_context)
        except Exception:
            return catalog_results()

        explanations_map = {
            k.strip().lower(): v for k, v in (ai_result.get("explanations") or {}).items()
        }

        base_items = []
        for title, score, details in ranked_records:
            item = dict(details)
            item["similarity_score"] = round(score, 3)
            item["match_percent"] = max(1, min(99, int(round(max(0.0, score) * 100))))
            item["ai_explanation"] = explanations_map.get(
                title.lower(),
                f"Matched via semantic similarity ({item['match_percent']}%) from your {details['genre']} knowledge base.",
            )
            base_items.append(item)

        enriched_recommendations = self._enrich_batch(base_items)

        return {
            "query": effective_query,
            "ai_summary": ai_result.get("summary") or "",
            "recommendations": enriched_recommendations,
            "retrieved_documents": retrieved_docs_meta,
            "omdb_configured": omdb_client.is_configured(),
            "model": os.getenv("MODEL", "qwen3:1.7b"),
            "embedding_model": os.getenv("EMBEDDING_MODEL", "nomic-embed-text"),
        }
