from typing import List, Optional
from .models import Book, BookStatus, Loan, Member
from .catalog import Catalog
from .members import MemberRegistry
from datetime import date, timedelta
import uuid

class LoanManager:
    def __init__(self, catalog: Catalog, registry: MemberRegistry):
        self._loans: List[Loan] = []
        self._catalog = catalog
        self._registry = registry

    def checkout(self, isbn: str, member_id: str, days: int = 14) -> Loan:
        # Validate book exists
        book = self._catalog.get_book(isbn)
        if not book:
            raise KeyError(f"Book with ISBN {isbn} not found")
        
        # Validate book is available
        if book.status != BookStatus.AVAILABLE:
            raise ValueError("Book is not available for checkout")
        
        # Validate member exists
        member = self._registry.get_member(member_id)
        if not member:
            raise KeyError(f"Member with ID {member_id} not found")
        
        # Validate member is active
        if not member.active:
            raise ValueError("Member is not active")
        
        # Validate member hasn't exceeded max loans
        active_loans = self.active_loans(member_id)
        if len(active_loans) >= member.max_loans:
            raise ValueError("Member has reached maximum number of active loans")
        
        # Create new loan
        loan_id = f"L{len(self._loans)+1:04d}"
        checkout_date = str(date.today())
        due_date = str(date.today() + timedelta(days=days))
        
        loan = Loan(loan_id, isbn, member_id, checkout_date, due_date)
        self._loans.append(loan)
        
        # Update book status
        self._catalog.update_status(isbn, BookStatus.CHECKED_OUT)
        
        return loan

    def return_book(self, loan_id: str) -> Loan:
        # Find loan
        loan = None
        for l in self._loans:
            if l.loan_id == loan_id:
                loan = l
                break
        
        if not loan:
            raise KeyError(f"Loan with ID {loan_id} not found")
        
        # Set returned date
        loan.returned_date = str(date.today())
        
        # Update book status
        self._catalog.update_status(loan.isbn, BookStatus.AVAILABLE)
        
        return loan

    def active_loans(self, member_id: Optional[str] = None) -> List[Loan]:
        if member_id:
            return [loan for loan in self._loans if loan.member_id == member_id and loan.returned_date is None]
        else:
            return [loan for loan in self._loans if loan.returned_date is None]

    def overdue_loans(self) -> List[Loan]:
        today = date.today()
        return [loan for loan in self._loans if loan.is_overdue]
