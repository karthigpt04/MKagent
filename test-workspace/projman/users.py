from .models import User
from .storage import JSONStorage
from .exceptions import UserNotFoundError
from typing import List, Optional


class UserManager:
    def __init__(self, storage: JSONStorage):
        self.storage = storage
        
    def create(self, username: str, email: str, role: str = "developer") -> User:
        # Generate user ID
        users = self.storage.load("users", User)
        user_ids = [u.user_id for u in users]
        if not user_ids:
            next_id = "USR-001"
        else:
            max_id = max(user_ids, key=lambda x: int(x.split("-")[1]))
            next_id = f"USR-{int(max_id.split('-')[1]) + 1:03d}"
        
        user = User(
            user_id=next_id,
            username=username,
            email=email,
            role=role,
            created_at=datetime.now()
        )
        
        users.append(user)
        self.storage.save("users", users)
        return user
        
    def get(self, user_id: str) -> User:
        users = self.storage.load("users", User)
        for user in users:
            if user.user_id == user_id:
                return user
        raise UserNotFoundError(f"User with ID {user_id} not found")
        
    def list_all(self, role: Optional[str] = None) -> List[User]:
        users = self.storage.load("users", User)
        if role:
            return [u for u in users if u.role == role]
        return users
        
    def search(self, query: str) -> List[User]:
        users = self.storage.load("users", User)
        query_lower = query.lower()
        return [u for u in users if query_lower in u.username.lower() or query_lower in u.email.lower()]