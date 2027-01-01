import os
import threading
from urllib.parse import urlparse

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request
import requests

import omdb_client
import tmdb_client
from recommender import MovieRecommenderService, OllamaUnavailableError

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
)

from community import community
app.register_blueprint(community)

recommender = MovieRecommenderService()


def _warmup_embeddings():
    try:
        recommender.ensure_embeddings()
    except OllamaUnavailableError:
        pass


def _ollama_origin():
    base_url = os.getenv("BASE_URL", "http://localhost:11434/v1")
    parsed = urlparse(base_url)
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}"
    return "http://localhost:11434"


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/health", methods=["GET"])
def api_health():
    ollama_connected = False
    installed_models = []
    chat_model = os.getenv("MODEL", "qwen3:1.7b")
    embed_model = os.getenv("EMBEDDING_MODEL", "nomic-embed-text")
    ollama_error = None

    try:
        resp = requests.get(f"{_ollama_origin()}/api/tags", timeout=3)
        if resp.status_code == 200:
            ollama_connected = True
            data = resp.json()
            installed_models = [m.get("name", "") for m in data.get("models", [])]
    except requests.RequestException as exc:
        ollama_error = str(exc)

    has_chat = any(chat_model in m or m.startswith(chat_model.split(":")[0]) for m in installed_models)
    has_embed = any(embed_model in m for m in installed_models)

    return jsonify(
        {
            "status": "ok",
            "ollama_connected": ollama_connected,
            "ollama_url": os.getenv("BASE_URL", "http://localhost:11434/v1"),
            "chat_model": chat_model,
            "embedding_model": embed_model,
            "has_chat_model": has_chat,
            "has_embedding_model": has_embed,
            "installed_models": installed_models,
            "ollama_error": ollama_error,
            "omdb_configured": omdb_client.is_configured(),
            "tmdb_configured": tmdb_client.configured(),
            "omdb_error": omdb_client.get_auth_error(),
            "catalog_count": len(recommender.movies),
            "genre_count": len(recommender.documents),
        }
    )


@app.route("/api/genres", methods=["GET"])
def api_genres():
    return jsonify(recommender.get_genres_and_languages())


@app.route("/api/movies", methods=["GET"])
def api_movies():
    genre = request.args.get("genre", "all")
    language = request.args.get("language", "all")
    query = request.args.get("q", "").strip()
    movies = recommender.get_catalog(genre=genre, language=language, query=query)
    return jsonify(
        {
            "movies": movies,
            "count": len(movies),
            "omdb_configured": omdb_client.is_configured(),
        }
    )


@app.route("/api/featured", methods=["GET"])
def api_featured():
    limit = request.args.get("limit", default=7, type=int)
    limit = max(1, min(limit, 10))
    return jsonify(recommender.get_featured(limit=limit))


@app.route("/api/archive", methods=["GET"])
def api_archive():
    limit = request.args.get("limit", default=10, type=int)
    limit = max(1, min(limit, 20))
    return jsonify(recommender.get_archive_picks(limit=limit))


@app.route("/api/trending", methods=["GET"])
def api_trending():
    limit = request.args.get("limit", default=10, type=int)
    limit = max(1, min(limit, 20))
    return jsonify(recommender.get_archive_picks(limit=limit))


SERIES = {
    "English": "Breaking Bad|2008|Crime;Dark Matter|2024|Sci-Fi;The Bear|2022|Drama;Sherlock|2010|Mystery;Stranger Things|2016|Fantasy",
    "Korean": "Crash Landing on You|2019|Romance;Signal|2016|Crime;Kingdom|2019|Horror;Reply 1988|2015|Drama;Extraordinary Attorney Woo|2022|Drama",
    "Chinese": "Hidden Love|2023|Romance;Reset|2022|Thriller;The Untamed|2019|Fantasy;When I Fly Towards You|2023|Romance;The Bad Kids|2020|Crime",
    "Japanese": "Alice in Borderland|2020|Thriller;First Love|2022|Romance;Death Note|2006|Animation;Midnight Diner|2009|Drama;Erased|2016|Mystery",
    "Hindi": "Panchayat|2020|Comedy;The Family Man|2019|Thriller;Delhi Crime|2019|Crime;Kota Factory|2019|Drama;Farzi|2023|Crime",
    "Tamil": "Suzhal - The Vortex|2022|Mystery;Vadhandhi: The Fable of Velonie|2022|Crime;Vilangu|2022|Thriller;Ayali|2023|Drama;Modern Love Chennai|2023|Romance",
}


@app.get("/api/series/<language>")
def series(language):
    if language not in SERIES:
        return jsonify([]), 404
    shows = []
    for row in SERIES[language].split(";"):
        title, year, genre = row.split("|")
        shows.append(dict(title=title, year=year, genre=genre, language=language, kind="series"))
    return jsonify(recommender._enrich_batch(shows))


@app.route("/api/cinema/tamil", methods=["GET"])
def api_tamil_cinema():
    limit = request.args.get("limit", default=9, type=int)
    limit = max(1, min(limit, 37))
    return jsonify(recommender.get_tamil_cinema(limit=limit))


@app.route("/api/cinema/hollywood", methods=["GET"])
def api_hollywood_picks():
    limit = request.args.get("limit", default=10, type=int)
    limit = max(1, min(limit, 20))
    return jsonify(recommender.get_hollywood_picks(limit=limit))


@app.route("/api/recommend", methods=["POST"])
def api_recommend():
    payload = request.get_json(silent=True) or {}
    query = (payload.get("query") or "").strip()
    mood = payload.get("mood")
    genre = payload.get("genre")
    language = payload.get("language")
    favorite_movie = payload.get("favorite_movie")
    top_k = payload.get("top_k", 6)

    try:
        top_k = max(1, min(int(top_k), 12))
    except (TypeError, ValueError):
        top_k = 6

    try:
        result = recommender.recommend(
            user_query=query,
            mood=mood,
            genre=genre,
            language=language,
            favorite_movie=favorite_movie,
            top_k=top_k,
        )
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc), "code": "INVALID_INPUT"}), 400
    except OllamaUnavailableError as exc:
        return (
            jsonify(
                {
                    "error": "Unable to reach local Ollama AI engine.",
                    "code": "OLLAMA_UNAVAILABLE",
                    "details": str(exc),
                    "hint": (
                        "Make sure Ollama is running locally (http://localhost:11434) "
                        "and both 'qwen3:1.7b' and 'nomic-embed-text' models are installed."
                    ),
                }
            ),
            503,
        )
    except Exception as exc:
        return (
            jsonify(
                {
                    "error": "An unexpected error occurred while generating recommendations.",
                    "code": "INTERNAL_ERROR",
                    "details": str(exc),
                }
            ),
            500,
        )


if __name__ == "__main__":
    threading.Thread(target=_warmup_embeddings, daemon=True).start()
    port = int(os.getenv("PORT", "5000"))
    print(f"Starting CineMind AI at http://127.0.0.1:{port}")
    app.run(host="127.0.0.1", port=port, debug=False)
