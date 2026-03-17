# Library management system package

__version__ = '0.1.0'

# Explicitly expose core components for easier imports
from .models import Book, BookStatus, Member, Loan
from .catalog import Catalog
from .members import MemberRegistry
from .loans import LoanManager
from .search import search_books, search_by_tag, advanced_search
from .reports import collection_summary, member_report, popular_books
from .validators import validate_isbn, validate_email, validate_year, sanitize_title

# Make sure the package is properly initialized
try:
    import sys
    sys.path.insert(0, '.')
except Exception:
    pass
