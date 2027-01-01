import json
import os
import threading
import time
import requests
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

OMDB_BASE_URL = "https://www.omdbapi.com/"
CACHE_DIR = os.path.join(BASE_DIR, ".cache")
CACHE_FILE = os.path.join(CACHE_DIR, "omdb_cache.json")

# Accurate title/year hints for existing catalog and featured films
OMDB_HINTS = {
    "john wick": {"t": "John Wick", "y": "2014"},
    "the dark knight": {"t": "The Dark Knight", "y": "2008"},
    "gladiator": {"t": "Gladiator", "y": "2000"},
    "mad max: fury road": {"t": "Mad Max: Fury Road", "y": "2015"},
    "die hard": {"t": "Die Hard", "y": "1988"},
    "toy story": {"t": "Toy Story", "y": "1995"},
    "finding nemo": {"t": "Finding Nemo", "y": "2003"},
    "coco": {"t": "Coco", "y": "2017"},
    "inside out": {"t": "Inside Out", "y": "2015"},
    "zootopia": {"t": "Zootopia", "y": "2016"},
    "the hangover": {"t": "The Hangover", "y": "2009"},
    "mr. bean's holiday": {"t": "Mr. Bean's Holiday", "y": "2007"},
    "home alone": {"t": "Home Alone", "y": "1990"},
    "the mask": {"t": "The Mask", "y": "1994"},
    "yes man": {"t": "Yes Man", "y": "2008"},
    "the shawshank redemption": {"t": "The Shawshank Redemption", "y": "1994"},
    "forrest gump": {"t": "Forrest Gump", "y": "1994"},
    "the green mile": {"t": "The Green Mile", "y": "1999"},
    "the pursuit of happyness": {"t": "The Pursuit of Happyness", "y": "2006"},
    "good will hunting": {"t": "Good Will Hunting", "y": "1997"},
    "harry potter": {"t": "Harry Potter and the Sorcerer's Stone", "y": "2001"},
    "the lord of the rings": {"t": "The Lord of the Rings: The Fellowship of the Ring", "y": "2001"},
    "the hobbit": {"t": "The Hobbit: An Unexpected Journey", "y": "2012"},
    "fantastic beasts": {"t": "Fantastic Beasts and Where to Find Them", "y": "2016"},
    "the chronicles of narnia": {"t": "The Chronicles of Narnia: The Lion, the Witch and the Wardrobe", "y": "2005"},
    "the conjuring": {"t": "The Conjuring", "y": "2013"},
    "insidious": {"t": "Insidious", "y": "2010"},
    "the exorcist": {"t": "The Exorcist", "y": "1973"},
    "annabelle": {"t": "Annabelle", "y": "2014"},
    "sinister": {"t": "Sinister", "y": "2012"},
    "interstellar": {"t": "Interstellar", "y": "2014"},
    "the matrix": {"t": "The Matrix", "y": "1999"},
    "inception": {"t": "Inception", "y": "2010"},
    "the martian": {"t": "The Martian", "y": "2015"},
    "arrival": {"t": "Arrival", "y": "2016"},
    "drishyam": {"t": "Drishyam", "y": "2013"},
    "se7en": {"t": "Seven", "y": "1995"},
    "gone girl": {"t": "Gone Girl", "y": "2014"},
    "prisoners": {"t": "Prisoners", "y": "2013"},
    "shutter island": {"t": "Shutter Island", "y": "2010"},
    # Featured & Regional Tamil/Global Cinema
    "dune": {"t": "Dune", "y": "2021"},
    "96": {"t": "'96", "y": "2018"},
    "vikram": {"t": "Vikram", "y": "2022"},
    "sita ramam": {"t": "Sita Ramam", "y": "2022"},
    "la la land": {"t": "La La Land", "y": "2016"},
    "kaithi": {"t": "Kaithi", "y": "2019"},
    "vada chennai": {"t": "Vada Chennai", "y": "2018"},
    "asuran": {"t": "Asuran", "y": "2019"},
    "super deluxe": {"t": "Super Deluxe", "y": "2019"},
    "ratsasan": {"t": "Ratsasan", "y": "2018"},
    "jai bhim": {"t": "Jai Bhim", "y": "2021"},
    "pariyerum perumal": {"t": "Pariyerum Perumal", "y": "2018"},
    "soorarai pottru": {"t": "Soorarai Pottru", "y": "2020"},
}

_cache_lock = threading.Lock()
_inflight_lock = threading.Lock()
_inflight_events = {}
_cache = {"movies": {}}
_last_auth_error = None
_last_checked_key = None
_retry_after = 0


def _load_cache():
    global _cache
    if os.path.exists(CACHE_FILE):
        try:
            with open(CACHE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    _cache["movies"] = data.get("movies", {})
        except Exception:
            pass


def _save_cache():
    try:
        os.makedirs(CACHE_DIR, exist_ok=True)
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(_cache, f, indent=2)
    except Exception:
        pass


_load_cache()


def _get_api_key():
    key = (os.getenv("OMDB_API_KEY") or "").strip()
    if not key or key.lower() in {"your_omdb_api_key_here", "none", "null"}:
        return ""
    return key


def is_configured():
    return bool(_get_api_key())


def get_auth_error():
    return _last_auth_error


def _fetch_omdb_http(title_query, year=None, kind="movie"):
    global _last_auth_error, _last_checked_key, _retry_after
    api_key = _get_api_key()
    if not api_key:
        return None

    if api_key != _last_checked_key:
        _last_checked_key = api_key
        _last_auth_error = None

    if _last_auth_error and time.monotonic() < _retry_after:
        return None

    params = {
        "apikey": api_key,
        "t": title_query,
        "type": kind,
        "plot": "full",
    }
    if year:
        params["y"] = str(year)

    try:
        for attempt in range(2):
            resp = requests.get(OMDB_BASE_URL, params=params, timeout=7)
            try:
                data = resp.json()
            except ValueError:
                data = {}
            reason = str(data.get("Error", "")).lower()
            if resp.status_code == 429 or "limit" in reason or "quota" in reason:
                _last_auth_error = "OMDb request limit reached. Cached posters remain available. Retrying automatically."
                _retry_after = time.monotonic() + 900
                return None
            if "invalid api key" in reason or "no api key" in reason:
                _last_auth_error = "OMDb rejected the key. Check activation and OMDB_API_KEY in Render → Environment."
                _retry_after = time.monotonic() + 300
                return None
            if resp.status_code in (401, 403):
                _last_auth_error = f"OMDb denied access ({resp.status_code}). Retrying automatically."
                _retry_after = time.monotonic() + 300
                return None
            if resp.status_code != 200 or not data:
                return None
            _last_auth_error = None
            if data.get("Response") == "True":
                return data
            if not year or attempt:
                return None
            params.pop("y", None)
    except requests.RequestException:
        return None


def _clean_val(val):
    if not val or str(val).strip() in {"", "N/A"}:
        return None
    return str(val).strip()


def _normalize_omdb(raw, display_title=None):
    if not raw or raw.get("Response") != "True":
        return None

    poster = _clean_val(raw.get("Poster"))
    rating_str = _clean_val(raw.get("imdbRating"))
    try:
        rating = round(float(rating_str), 1) if rating_str else None
    except ValueError:
        rating = None

    genre_str = _clean_val(raw.get("Genre")) or ""
    primary_genre = genre_str.split(",")[0].strip().lower() if genre_str else ""

    language_str = _clean_val(raw.get("Language")) or ""
    primary_language = language_str.split(",")[0].strip() if language_str else ""

    return {
        "title": display_title or _clean_val(raw.get("Title")) or "",
        "omdb_title": _clean_val(raw.get("Title")) or "",
        "year": _clean_val(raw.get("Year")) or "",
        "genre": primary_genre,
        "genres_full": genre_str,
        "language": primary_language,
        "languages_full": language_str,
        "plot": _clean_val(raw.get("Plot")) or "",
        "director": _clean_val(raw.get("Director")) or "",
        "actors": _clean_val(raw.get("Actors")) or "",
        "writer": _clean_val(raw.get("Writer")) or "",
        "runtime": _clean_val(raw.get("Runtime")) or "",
        "rating": rating,
        "imdb_id": _clean_val(raw.get("imdbID")) or "",
        "poster_url": poster,
    }


def fetch_movie(title, year=None, kind="movie"):
    if not title or not is_configured():
        return None

    cache_key = ("" if kind=="movie" else kind+":") + f"{title.strip().lower()}::{year or ''}"
    with _cache_lock:
        if cache_key in _cache["movies"]:
            cached = _cache["movies"][cache_key]
            return cached if cached else None

    # Deduplicate concurrent in-flight lookups for the exact same movie
    owner = False
    with _inflight_lock:
        event = _inflight_events.get(cache_key)
        if event is None:
            event = threading.Event()
            _inflight_events[cache_key] = event
            owner = True

    if not owner:
        event.wait(timeout=10)
        with _cache_lock:
            cached = _cache["movies"].get(cache_key)
            return cached if cached else None

    try:
        hint = OMDB_HINTS.get(title.strip().lower(), {})
        query_title = hint.get("t") or title.strip()
        target_year = year or hint.get("y")

        raw = _fetch_omdb_http(query_title, target_year, kind)
        # Fallback for titles like "'96" vs "96"
        if not raw and query_title != title.strip():
            raw = _fetch_omdb_http(title.strip(), target_year, kind)

        normalized = _normalize_omdb(raw, display_title=title.strip())
        if normalized:
            with _cache_lock:
                _cache["movies"][cache_key] = normalized
                _save_cache()
        return normalized
    finally:
        with _inflight_lock:
            ev = _inflight_events.pop(cache_key, None)
            if ev:
                ev.set()
