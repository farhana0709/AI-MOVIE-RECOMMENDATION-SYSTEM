import json
import os
import re
from urllib.parse import urlparse

from dotenv import load_dotenv
from openai import OpenAI
import requests

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))


def _get_client():
    return OpenAI(
        base_url=os.getenv("BASE_URL", "http://localhost:11434/v1"),
        api_key=os.getenv("API_KEY", "ollama"),
        timeout=60.0,
    )


def _ollama_origin():
    base_url = os.getenv("BASE_URL", "http://localhost:11434/v1")
    parsed = urlparse(base_url)
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}"
    return "http://localhost:11434"


def _clean_llm_output(text):
    if not text:
        return ""
    return re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()


def _call_chat_model(prompt, temperature=0.4):
    model = os.getenv("MODEL", "qwen3:1.7b")
    api_key = (os.getenv("API_KEY") or "ollama").strip().lower()

    # Use Ollama native /api/chat with think=False when talking to Ollama so Qwen3 responds in ~5s on CPU
    if api_key == "ollama" or "11434" in os.getenv("BASE_URL", ""):
        try:
            resp = requests.post(
                f"{_ollama_origin()}/api/chat",
                json={
                    "model": model,
                    "messages": [{"role": "user", "content": prompt}],
                    "stream": False,
                    "think": False,
                    "keep_alive": "10m",
                    "options": {"temperature": temperature, "num_predict": 280},
                },
                timeout=90,
            )
            if resp.status_code == 200:
                content = (resp.json().get("message") or {}).get("content", "")
                if content:
                    return _clean_llm_output(content)
        except requests.RequestException:
            # Fall through to OpenAI-compatible client if needed or raise cleanly
            pass

    client = _get_client()
    response = client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": prompt}],
        temperature=temperature,
    )
    return _clean_llm_output(response.choices[0].message.content)


# Generate AI response (original RAG helper preserved for app.py CLI)
def generate_answer(user_input, context):
    prompt = f"""
Answer the question using only
the following movie information.

Context:
{context}

Question:
{user_input}
"""
    return _call_chat_model(prompt, temperature=0.4)


def generate_web_recommendations(user_input, movie_titles, context):
    """Generate a grounded RAG summary and per-movie explanations in a single Ollama call."""
    titles_list = ", ".join(movie_titles)
    prompt = f"""You are an editorial AI film curator. Answer the user's movie request using ONLY the provided Context below. Do not invent movies outside the Context.
If the user asks for a language, theme, or style not directly present in the Context, honestly note that limitation and explain why the closest retrieved films below fit their mood or request.

Context:
{context}

User Request:
{user_input}

Return ONLY valid raw JSON (no markdown code fences) with this exact shape:
{{
  "summary": "2 concise editorial sentences answering the request strictly from the Context.",
  "explanations": {{
    "<Movie Title>": "1 concise sentence explaining why this film fits the request."
  }}
}}

Include keys in "explanations" for: {titles_list}
"""

    raw = _call_chat_model(prompt, temperature=0.35)
    parsed = _extract_json(raw)

    if isinstance(parsed, dict) and parsed.get("summary"):
        explanations = parsed.get("explanations") or {}
        if isinstance(explanations, dict):
            return {
                "summary": str(parsed["summary"]).strip(),
                "explanations": {str(k): str(v).strip() for k, v in explanations.items()},
            }

    return {
        "summary": raw,
        "explanations": {},
    }


def _extract_json(raw_text):
    if not raw_text:
        return None
    try:
        return json.loads(raw_text)
    except json.JSONDecodeError:
        pass

    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw_text, flags=re.DOTALL)
    if fenced:
        try:
            return json.loads(fenced.group(1))
        except json.JSONDecodeError:
            pass

    braced = re.search(r"\{.*\}", raw_text, flags=re.DOTALL)
    if braced:
        try:
            return json.loads(braced.group(0))
        except json.JSONDecodeError:
            pass

    return None
