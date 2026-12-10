
from embedding import create_embedding
from similarity import cosine_similarity
import os


# Genre files
genre_files = {
    "action": "action.txt",
    "comedy": "comedy.txt",
    "horror": "horror.txt",
    "drama": "drama.txt",
    "sci-Fi": "sci-Fi.txt",
    "animation": "animation.txt",
    "thriller": "thriller.txt",
    "fantasy": "fantasy.txt",
}


# Load documents
def load_documents():

    documents = {}

    for genre, filename in genre_files.items():

        if not os.path.exists(filename):
            print(f"File not found: {filename}")
            continue

        with open(filename, "r", encoding="utf-8") as file:

            documents[filename] = file.read()

    return documents


# Create document embeddings
def create_document_embeddings(documents):

    document_embeddings = {}

    for filename, content in documents.items():

        document_embeddings[filename] = create_embedding(
            content
        )

    return document_embeddings


# Retrieve top 2 documents
def retrieve_documents(question, documents, document_embeddings):

    question_embedding = create_embedding(question)

    scored_docs = []

    # Compare question with all documents
    for filename, embedding in document_embeddings.items():

        score = cosine_similarity(
            question_embedding,
            embedding
        )

        scored_docs.append((score, filename))

    # Sort similarity scores
    scored_docs.sort(reverse=True)

    # Get top 2 documents
    top_documents = scored_docs[:2]

    # Combine document content
    context = ""

    for score, filename in top_documents:

        context += f"\nDocument: {filename}\n"
        context += documents[filename]
        context += "\n\n"

    return context
