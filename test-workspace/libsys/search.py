from typing import List
from .models import Book
from .catalog import Catalog


def search_books(catalog: Catalog, query: str) -> List[Book]:
    """Search books by title, author, ISBN, or tags (case-insensitive)."""
    results = []
    for book in catalog.list_books():
        if book.matches_query(query):
            results.append(book)
    # Sort by title
    return sorted(results, key=lambda b: b.title)


def search_by_tag(catalog: Catalog, tag: str) -> List[Book]:
    """Find books by tag, sorted by year descending."""
    results = []
    for book in catalog.list_books():
        if any(t.lower() == tag.lower() for t in book.tags):
            results.append(book)
    # Sort by year descending
    return sorted(results, key=lambda b: b.year, reverse=True)


def advanced_search(catalog: Catalog, title=None, author=None, tags=None, year=None) -> List[Book]:
    """Advanced search with multiple criteria."""
    results = []
    
    for book in catalog.list_books():
        # Check title
        if title and title.lower() not in book.title.lower():
            continue
        
        # Check author
        if author and author.lower() not in book.author.lower():
            continue
        
        # Check year
        if year and year != book.year:
            continue
        
        # Check tags
        if tags:
            if not any(t.lower() in [tag.lower() for tag in book.tags] for t in tags):
                continue
        
        results.append(book)
    
    return sorted(results, key=lambda b: b.title)