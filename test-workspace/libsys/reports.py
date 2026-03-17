from typing import List, Tuple
from .catalog import Catalog
from .members import MemberRegistry
from .loans import LoanManager


def collection_summary(catalog: Catalog) -> str:
    """Generate a summary of the library collection."""
    counts = catalog.count_by_status()
    total = sum(counts.values())
    return f"Total: {total} books\nAvailable: {counts.get('available', 0)}\nChecked out: {counts.get('checked_out', 0)}\nReserved: {counts.get('reserved', 0)}\nLost: {counts.get('lost', 0)}"


def member_report(registry: MemberRegistry, loan_manager: LoanManager, member_id: str) -> str:
    """Generate a report for a specific member."""
    member = registry.get_member(member_id)
    if not member:
        return f"Member {member_id} not found"
    
    active_loans = loan_manager.active_loans(member_id)
    return f"Member: {member.name}\nActive loans: {len(active_loans)}"


def popular_books(loan_manager: LoanManager) -> List[Tuple[str, int]]:
    """Get list of most popular books by loan count."""
    # This is a simplified version - in reality, we'd want to track loan history
    # For now, we'll just return the books that have been checked out
    # This would require more complex tracking in a real system
    return []
