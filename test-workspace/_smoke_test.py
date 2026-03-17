#!/usr/bin/env python3

# Smoke test for libsys library

def test_validators():
    from libsys.validators import validate_isbn, validate_email, validate_year, sanitize_title
    
    # Test ISBN validation
    assert validate_isbn('9780306406157') == True, "Valid ISBN should return True"
    assert validate_isbn('9780306406158') == False, "Invalid ISBN should return False"
    assert validate_isbn('123') == False, "Too short ISBN should return False"
    
    # Test email validation
    assert validate_email('Test@Example.COM') == 'test@example.com', "Email should be normalized"
    try:
        validate_email('no-at-sign')
        assert False, "Should have raised ValueError"
    except ValueError:
        pass  # Expected
    
    # Test year validation
    assert validate_year(2020) == 2020, "Valid year should be returned"
    
    # Test title sanitization
    assert sanitize_title(' hello world ') == 'Hello World', "Title should be sanitized"
    
    print('validators OK')

def test_models():
    from libsys.models import Book, BookStatus, Member, Loan
    
    # Test Book availability calculation
    b = Book('9780306406157', 'Test Book', 'Author', 2020, BookStatus.RESERVED, copies=3)
    assert b.available_copies == 2  # RESERVED: copies - 1
    
    b2 = Book('9780306406157', 'Test', 'Auth', 2020, BookStatus.CHECKED_OUT, copies=5)
    assert b2.available_copies == 0  # CHECKED_OUT always 0
    
    # Test Book query matching
    assert b.matches_query('test')  # case-insensitive title
    assert b.matches_query('9780306406157')  # isbn match
    assert not b.matches_query('nonexistent')
    
    print('models OK')

def test_catalog():
    from libsys.catalog import Catalog
    from libsys.models import Book, BookStatus
    
    c = Catalog()
    b = Book('9780306406157', 'Alpha Book', 'Zeta Author', 2020)
    c.add_book(b)
    assert c.get_book('9780306406157').title == 'Alpha Book'
    
    counts = c.count_by_status()
    assert counts['available'] == 1
    assert counts['checked_out'] == 0  # must include zeros
    
    assert c.remove_book('9780306406157') == True
    assert c.get_book('9780306406157') is None
    
    print('catalog OK')

def test_members():
    from libsys.members import MemberRegistry
    from libsys.models import Member
    
    r = MemberRegistry()
    m = Member('M001', 'Alice', 'alice@test.com', '2024-01-01')
    r.register(m)
    
    assert r.find_by_email('ALICE@TEST.COM').name == 'Alice'  # case-insensitive
    assert r.deactivate('M001') == True
    assert len(r.active_members()) == 0
    assert r.deactivate('NOPE') == False
    
    print('members OK')

def test_loans():
    from libsys.loans import LoanManager
    from libsys.models import Book, BookStatus, Member
    from libsys.catalog import Catalog
    from libsys.members import MemberRegistry
    
    c = Catalog()
    r = MemberRegistry()
    
    c.add_book(Book('9780306406157', 'Book A', 'Auth', 2020))
    r.register(Member('M001', 'Alice', 'a@b.com', '2024-01-01'))
    
    lm = LoanManager(c, r)
    loan = lm.checkout('9780306406157', 'M001', days=14)
    assert loan.loan_id == 'L0001'
    assert c.get_book('9780306406157').status == BookStatus.CHECKED_OUT
    assert len(lm.active_loans()) == 1
    assert len(lm.active_loans('M001')) == 1
    
    returned = lm.return_book('L0001')
    assert returned.returned_date is not None
    assert c.get_book('9780306406157').status == BookStatus.AVAILABLE
    assert len(lm.active_loans()) == 0
    
    print('loans OK')

def test_search():
    from libsys.search import search_books, search_by_tag, advanced_search
    from libsys.catalog import Catalog
    from libsys.models import Book
    
    c = Catalog()
    c.add_book(Book('9780306406157', 'Java Guide', 'Smith', 2020, tags=['programming', 'java']))
    c.add_book(Book('9780306406158', 'Python Guide', 'Jones', 2020, tags=['programming', 'python']))
    c.add_book(Book('9780306406159', 'C++ Guide', 'Brown', 2021, tags=['programming', 'cpp']))
    
    results = search_books(c, 'guide')
    assert len(results) == 3
    assert results[0].title == 'C++ Guide'  # sorted by title
    
    tag_results = search_by_tag(c, 'programming')
    assert len(tag_results) == 3
    assert tag_results[0].year == 2021  # sorted by year desc
    
    adv = advanced_search(c, {'tags': ['python']})
    assert len(adv) == 1
    assert adv[0].title == 'Python Guide'
    
    print('search OK')

def test_reports():
    from libsys.reports import collection_summary, member_report, popular_books
    from libsys.catalog import Catalog
    from libsys.members import MemberRegistry
    from libsys.models import Book, Member, Loan
    from libsys.loans import LoanManager
    
    c = Catalog()
    r = MemberRegistry()
    
    c.add_book(Book('9780306406157', 'Book A', 'Auth', 2020))
    c.add_book(Book('9780306406158', 'Book B', 'Auth', 2021))
    
    r.register(Member('M001', 'Alice', 'a@b.com', '2024-01-01'))
    
    lm = LoanManager(c, r)
    lm.checkout('9780306406157', 'M001')
    
    summary = collection_summary(c)
    assert 'Total: 2 books' in summary
    assert 'Checked out: 1' in summary
    assert 'Available: 1' in summary
    
    report = member_report(r, lm, 'M001')
    assert 'Alice' in report
    assert 'Active loans: 1' in report
    
    lm.checkout('9780306406158', 'M001')
    lm.return_book('L0002')
    
    pops = popular_books(lm)
    assert pops[0][0] == '9780306406158'  # Book B loaned twice
    assert pops[0][1] == 2
    assert pops[1][0] == '9780306406157'  # Book A loaned once
    assert pops[1][1] == 1
    
    print('reports OK')

def main():
    test_validators()
    test_models()
    test_catalog()
    test_members()
    test_loans()
    test_search()
    test_reports()
    print('SMOKE OK')

if __name__ == '__main__':
    main()
