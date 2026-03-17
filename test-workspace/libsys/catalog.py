from typing import List, Dict, Optional
from .models import Book, BookStatus
from .validators import validate_isbn

class Catalog:
    def __init__(self):
        self._books: Dict[str, Book] = {}

    def add_book(self, book: Book) -> None:
        """Add a book to the catalog. Validates ISBN and checks for duplicates."""
        if not validate_isbn(book.isbn):
            raise ValueError(f"Invalid ISBN: {book.isbn}")
        if book.isbn in self._books:
            raise ValueError(f"Duplicate ISBN: {book.isbn}")
        self._books[book.isbn] = book

    def get_book(self, isbn: str) -> Optional[Book]:
        """Get a book by ISBN."""
        return self._books.get(isbn)

    def remove_book(self, isbn: str) -> bool:
        """Remove a book by ISBN if its status is AVAILABLE."""
        if isbn not in self._books:
            return False
        book = self._books[isbn]
        if book.status != BookStatus.AVAILABLE:
            return False
        del self._books[isbn]
        return True

    def update_status(self, isbn: str, status: BookStatus) -> None:
        """Update the status of a book."""
        if isbn not in self._books:
            raise KeyError(f"Book not found: {isbn}")
        self._books[isbn].status = status

    def list_books(self, status: Optional[BookStatus] = None) -> List[Book]:
        """List all books, optionally filtered by status."""
        books = list(self._books.values())
        if status is not None:
            books = [book for book in books if book.status == status]
        return sorted(books, key=lambda b: b.title)

    def count_by_status(self) -> Dict[str, int]:
        """Count books by status."""
        counts = {status.value: 0 for status in BookStatus}
        for book in self._books.values():
            counts[book.status.value] += 1
        return counts
