import os
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "nomic-embed-text")


def _get_client():
    return OpenAI(
        base_url=os.getenv("BASE_URL", "http://localhost:11434/v1"),
        api_key=os.getenv("API_KEY", "ollama"),
        timeout=30.0,
    )


def create_embedding(content):
    client = _get_client()
    response = client.embeddings.create(
        model=os.getenv("EMBEDDING_MODEL", EMBEDDING_MODEL),
        input=content,
    )
    return response.data[0].embedding
