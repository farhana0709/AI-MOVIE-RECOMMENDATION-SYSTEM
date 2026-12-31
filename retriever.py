
from embedding import create_embedding
from similarity import cosine_similarity
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Genre files
genre_files = {
    "action": "action.txt",
    "comedy": "comedy.txt",
    "horror": "horror.txt",
    "drama": "drama.txt",
    "sci-Fi": "sci-Fi.txt",
    "animation": "animation.txt",
    "thriller": "Thriller.txt",
    "fantasy": "fantasy.txt",
}


def _resolve_genre_path(filename):
    direct = os.path.join(BASE_DIR, filename)
    if os.path.exists(direct):
        return direct
    lower = os.path.join(BASE_DIR, filename.lower())
    if os.path.exists(lower):
        return lower
    return direct


# Load documents
def load_documents():
    documents = {}

    for genre, filename in genre_files.items():
        filepath = _resolve_genre_path(filename)
        if not os.path.exists(filepath):
            print(f"File not found: {filename}")
            continue

        with open(filepath, "r", encoding="utf-8") as file:
            documents[filename] = file.read()

    return documents


# Create document embeddings
def create_document_embeddings(documents):
    document_embeddings = {}

    for filename, content in documents.items():
        document_embeddings[filename] = create_embedding(content)

    return document_embeddings


# Retrieve top K documents with similarity scores
def retrieve_documents_with_scores(question, documents, document_embeddings, top_k=2):
    question_embedding = create_embedding(question)

    scored_docs = []

    # Compare question with all documents
    for filename, embedding in document_embeddings.items():
        score = cosine_similarity(question_embedding, embedding)
        scored_docs.append((float(score), filename))

    # Sort similarity scores descending
    scored_docs.sort(key=lambda item: item[0], reverse=True)

    return scored_docs[:top_k]


# Retrieve top 2 documents
def retrieve_documents(question, documents, document_embeddings):
    top_documents = retrieve_documents_with_scores(
        question, documents, document_embeddings, top_k=2
    )

    # Combine document content
    context = ""

    for score, filename in top_documents:
        context += f"\nDocument: {filename}\n"
        context += documents[filename]
        context += "\n\n"

    return context

