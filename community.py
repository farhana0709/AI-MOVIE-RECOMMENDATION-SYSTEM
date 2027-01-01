"""Shared comments and optional Indian streaming listings."""
import os
import re
import sqlite3
import time
from contextlib import closing
from functools import lru_cache
import requests
from flask import Blueprint, request, jsonify

community = Blueprint("community", __name__)
DB = os.getenv("COMMENTS_DB", ".cache/discussion.sqlite3")
os.makedirs(os.path.dirname(os.path.abspath(DB)), exist_ok=True)
with closing(sqlite3.connect(DB)) as db:
    db.execute("""CREATE TABLE IF NOT EXISTS notes(
        id INTEGER PRIMARY KEY, film TEXT, body TEXT, spoiler INTEGER,
        created INTEGER, hidden INTEGER DEFAULT 0)""")
    db.execute("CREATE INDEX IF NOT EXISTS by_film ON notes(film,hidden,id)")


@community.route("/api/comments", methods=["GET", "POST"])
def comments():
    film = request.args.get("film", "").strip().casefold()
    if not 1 <= len(film) <= 150:
        return jsonify(error="Invalid film"), 400
    with closing(sqlite3.connect(DB)) as db, db:
        if request.method == "POST":
            if not request.is_json or not request.content_length or request.content_length > 4096:
                return jsonify(error="Invalid message"), 400
            data = request.get_json(silent=True)
            if not isinstance(data, dict):
                return jsonify(error="Invalid comment"), 400
            if isinstance(data.get("report"), int) and 0 < data["report"] < 2**63:
                db.execute("UPDATE notes SET hidden=1 WHERE film=? AND id=?", (film, data["report"]))
            else:
                body = data.get("text")
                if not isinstance(body, str) or not 1 <= len(body.strip()) <= 350 or re.search(r'https?://|www\.|@|\d{7}', body, re.I):
                    return jsonify(error="Use 1–350 characters without links or contact details."), 400
                now = int(time.time())
                db.execute("BEGIN IMMEDIATE")
                if db.execute("SELECT 1 FROM notes WHERE film=? AND (created>? OR (body=? AND created>?))",
                              (film, now-3, body.strip(), now-300)).fetchone():
                    return jsonify(error="Please wait before posting again."), 429
                db.execute("INSERT INTO notes(film,body,spoiler,created) VALUES(?,?,?,?)",
                           (film, body.strip(), bool(data.get("spoiler")), now))
        db.row_factory = sqlite3.Row
        return jsonify([dict(row) for row in db.execute(
            "SELECT id,body,spoiler FROM notes WHERE film=? AND hidden=0 ORDER BY id DESC LIMIT 30", (film,))])


@lru_cache(maxsize=256)
def providers(imdb, hour):
    def fetch(path, **params):
        r = requests.get("https://api.themoviedb.org/3/" + path,
                         params=dict(params, api_key=os.environ["TMDB_API_KEY"]), timeout=4)
        r.raise_for_status()
        return r.json()
    films = fetch("find/" + imdb, external_source="imdb_id")
    kind = "movie" if films.get("movie_results") else "tv"
    films = films.get(kind + "_results", [])
    if not films:
        return {}
    india = fetch(f"{kind}/{int(films[0]['id'])}/watch/providers").get("results", {}).get("IN", {})
    result = {label: [item["provider_name"] for item in india[key]]
            for key, label in [("flatrate","Subscription"),("free","Free"),("ads","With ads"),("rent","Rent"),("buy","Buy")]
            if india.get(key)}
    result["logos"] = {item["provider_name"]: item["logo_path"] for key in ("flatrate","free","ads","rent") for item in india.get(key, []) if item.get("logo_path")}
    return result


@community.get("/api/watch/<imdb>")
def watch(imdb):
    if re.fullmatch(r"tt[0-9]{5,12}", imdb) and os.getenv("TMDB_API_KEY"):
        try:
            return jsonify(providers(imdb, int(time.time() // 3600)))
        except (requests.RequestException, ValueError, KeyError, TypeError):
            pass
    return jsonify({})
