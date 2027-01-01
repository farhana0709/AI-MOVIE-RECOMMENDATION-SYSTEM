"""Server-only TMDB lookups. Cache successful matches and coalesce repeated requests."""
import os
import threading
import time
from functools import lru_cache

import requests

from omdb_client import OMDB_HINTS

_movie_ids = {"insidious": "tt1591095", "blade runner 2049": "tt1856101",
              "ghilli": "tt0422320", "boss engira bhaskaran": "tt1606183"}
_slots = threading.BoundedSemaphore(10)
_locks = [threading.Lock() for _ in range(97)]
_local = threading.local()
_backoff = 0
_languages = dict(Tamil="ta", Malayalam="ml", English="en", Telugu="te", Hindi="hi",
                  Korean="ko", Chinese="zh", Japanese="ja")


def configured():
    return bool(os.getenv("TMDB_API_KEY", "").strip())


def _get(path, **params):
    global _backoff
    if time.monotonic() < _backoff:
        raise requests.RequestException()
    if not hasattr(_local, "session"):
        _local.session = requests.Session()
    response = _local.session.get("https://api.themoviedb.org/3/" + path,
        params=dict(params, api_key=os.environ["TMDB_API_KEY"].strip()), timeout=4)
    if response.status_code in (401, 403, 429):
        _backoff = time.monotonic() + 60
    response.raise_for_status()
    return response.json()


@lru_cache(maxsize=512)
def _lookup(title, year, kind, language):
    tv = kind == "tv"
    query = {"query": title, "include_adult": "false"}
    if year:
        query["first_air_date_year" if tv else "primary_release_year"] = year
    imdb = _movie_ids.get(title.casefold()) if not tv else None
    if imdb:
        results = _get("find/" + imdb, external_source="imdb_id").get("movie_results", [])
    else:
        results = _get("search/" + kind, **query).get("results", [])
    field = "name" if tv else "title"
    matches = [r for r in results if not r.get("adult") and r.get("poster_path")]
    if not matches:
        return None
    def score(r):
        return (r.get("original_language") == language,
                r.get(field, "").casefold() == title.casefold(), r.get("vote_count", 0))
    hit = max(matches, key=score)
    movie = dict(poster_url="https://image.tmdb.org/t/p/w500" + hit["poster_path"],
                 rating=round(hit.get("vote_average") or 0, 1) or None,
                 rating_source="TMDB", plot=hit.get("overview"),
                 year=(hit.get("first_air_date" if tv else "release_date") or "")[:4])
    try:
        details = _get(f"{kind}/{int(hit['id'])}", append_to_response="credits,external_ids")
    except (ValueError, requests.RequestException):
        return movie
    credits = details.get("credits", {})
    cast = credits.get("cast", [])[:4]
    def crew(jobs):
        return ", ".join(dict.fromkeys(x["name"] for x in credits.get("crew", []) if x["job"] in jobs))
    minutes = (details.get("episode_run_time") or [None])[0] if tv else details.get("runtime")
    movie.update(actors=", ".join(x["name"] for x in cast),
        portraits={x["name"]: [x["profile_path"], x["id"]] for x in cast if x.get("profile_path")},
        director=crew({"Director"}), writer=crew({"Writer", "Screenplay", "Story"}),
        runtime=f"{minutes} min" if minutes else "",
        imdb_id=details.get("external_ids", {}).get("imdb_id") or details.get("imdb_id"),
        genres_full=", ".join(g["name"] for g in details.get("genres", [])))
    return movie


def lookup(item):
    if not configured():
        return None
    title = item["title"].strip()
    hint = OMDB_HINTS.get(title.lower(), {})
    key = (hint.get("t", title), item.get("year") or hint.get("y"),
           "tv" if item.get("kind") == "series" else "movie", _languages.get(item.get("language")))
    try:
        with _locks[hash(key) % len(_locks)], _slots:
            return _lookup(*key)
    except (ValueError, KeyError, TypeError, requests.RequestException):
        return None
