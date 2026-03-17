from typing import Dict, List
from .models import Member
from .validators import validate_email

class MemberRegistry:
    def __init__(self):
        self._members: Dict[str, Member] = {}

    def register(self, member: Member) -> None:
        if member.member_id in self._members:
            raise ValueError(f"Member with ID {member.member_id} already exists.")
        
        # Validate email
        try:
            validated_email = validate_email(member.email)
            # Update member's email to normalized version
            member.email = validated_email
        except ValueError as e:
            raise ValueError(f"Invalid email for member {member.member_id}: {e}")
        
        self._members[member.member_id] = member

    def get_member(self, member_id: str) -> Member | None:
        return self._members.get(member_id)

    def deactivate(self, member_id: str) -> bool:
        member = self._members.get(member_id)
        if member is None:
            return False
        member.active = False
        return True

    def active_members(self) -> List[Member]:
        return sorted([m for m in self._members.values() if m.active], key=lambda m: m.name)

    def find_by_email(self, email: str) -> Member | None:
        normalized_email = email.lower()
        for member in self._members.values():
            if member.email.lower() == normalized_email:
                return member
        return None
