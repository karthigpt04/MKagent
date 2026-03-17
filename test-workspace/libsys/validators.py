def validate_isbn(isbn: str) -> bool:
    """Validate ISBN-13: exactly 13 digits, last digit is check digit."""
    if not isinstance(isbn, str) or len(isbn) != 13 or not isbn.isdigit():
        return False
    
    # Calculate check digit
    total = 0
    for i in range(12):
        digit = int(isbn[i])
        if i % 2 == 0:
            total += digit
        else:
            total += digit * 3
    
    # Calculate expected check digit
    check_digit = (10 - (total % 10)) % 10
    
    # Compare with actual check digit
    return check_digit == int(isbn[12])

def validate_email(email: str) -> str:
    """Validate email format and return normalized lowercase version."""
    if not isinstance(email, str) or email.count('@') != 1:
        raise ValueError("Invalid email format")
    
    local, domain = email.split('@')
    if not local or not domain or '.' not in domain:
        raise ValueError("Invalid email format")
    
    return email.lower()

def validate_year(year: int) -> int:
    """Validate year is between 1450 and current year."""
    from datetime import datetime
    current_year = datetime.now().year
    if not isinstance(year, int) or year < 1450 or year > current_year:
        raise ValueError(f"Year must be between 1450 and {current_year}")
    return year

def sanitize_title(title: str) -> str:
    """Strip whitespace, collapse multiple spaces, title case."""
    if not isinstance(title, str):
        title = str(title)
    
    # Strip leading/trailing whitespace and collapse multiple spaces
    import re
    cleaned = re.sub(r'\s+', ' ', title.strip())
    
    # Title case each word
    return ' '.join(word.capitalize() for word in cleaned.split())
