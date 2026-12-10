
from embedding import create_embedding
from similarity import cosine_similarity

from retriever import (
    load_documents,
    create_document_embeddings,
    retrieve_documents
)

from rag import generate_answer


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

# Load all movies
movies = {}

for genre, filename in genre_files.items():

    try:
        with open(filename, "r", encoding="utf-8") as file:

            for line in file:

                if ":" in line:

                    name, description = line.strip().split(":", 1)

                    movies[name.strip()] = {
                        "description": description.strip(),
                        "genre": genre
                    }

    except FileNotFoundError:
        print(f"File not found: {filename}")


# Create movie embeddings
movie_embeddings = {}

print("\nLoading movie embeddings...")

for name, details in movies.items():

    movie_embeddings[name] = create_embedding(
        details["description"]
    )


# Load all genre documents for RAG
documents = load_documents()

document_embeddings = create_document_embeddings(documents)


print("\n" + "=" * 45)
print("     AI MOVIE RECOMMENDATION SYSTEM")
print("=" * 45)


while True:

    user_input = input("\nYou: ")

    if user_input.lower() == "quit":

        print("\nAI: Goodbye! Have a great day.")
        break


    # Create user embedding
    user_embedding = create_embedding(user_input)

    scores = {}


    # Calculate movie similarity
    for name, embedding in movie_embeddings.items():

        score = cosine_similarity(
            user_embedding,
            embedding
        )

        scores[name] = score


    # Get top 3 movie recommendations
    recommendations = sorted(
        scores.items(),
        key=lambda x: x[1],
        reverse=True
    )[:3]


    print("\nRecommended Movies:")
    print("-" * 45)

    # Store recommended movies
    movie_context = ""

    for name, score in recommendations:

        print("Movie:", name)
        print("Genre:", movies[name]["genre"])
        print("Description:", movies[name]["description"])
        print("Similarity Score:", round(float(score), 3))
        print("-" * 45)

        movie_context += f"""
Movie: {name}
Genre: {movies[name]["genre"]}
Description: {movies[name]["description"]}
"""


    # RAG: Compare question with all 8 genre files
    context = retrieve_documents(
        user_input,
        documents,
        document_embeddings
    )


    # Combine movie recommendations and retrieved documents
    final_context = f"""
Recommended Movies:
{movie_context}

Retrieved Genre Documents:
{context}
"""


    # Generate AI response
    answer = generate_answer(
        user_input,
        final_context
    )


    print("\nAI Assistant:")
    print("-" * 45)
    print(answer)
    print("-" * 45)
