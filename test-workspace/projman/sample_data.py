"""
Sample data generation utilities for Project Management System
"""

from projman.models import User, Project, Task, Sprint, TimeEntry
from datetime import datetime, timedelta
import random


def generate_sample_users() -> list:
    """Generate sample user data"""
    return [
        User("USR-001", "alice", "alice@example.com", "admin", datetime.now()),
        User("USR-002", "bob", "bob@example.com", "manager", datetime.now()),
        User("USR-003", "charlie", "charlie@example.com", "developer", datetime.now()),
        User("USR-004", "diana", "diana@example.com", "developer", datetime.now())
    ]


def generate_sample_projects() -> list:
    """Generate sample project data"""
    users = generate_sample_users()
    return [
        Project("PRJ-001", "Website Redesign", "Redesign company website", users[0].user_id, "active", datetime.now(), ["web", "design"]),
        Project("PRJ-002", "Mobile App", "Develop mobile application", users[1].user_id, "active", datetime.now(), ["mobile", "app"]),
        Project("PRJ-003", "API Integration", "Integrate third-party APIs", users[2].user_id, "archived", datetime.now(), ["api", "integration"])
    ]


def generate_sample_tasks() -> list:
    """Generate sample task data"""
    projects = generate_sample_projects()
    users = generate_sample_users()
    return [
        Task("TASK-001", projects[0].project_id, "Design homepage", "Create wireframes for homepage", users[1].user_id, "todo", 4, 2.5, 0.0, datetime.now(), None, []),
        Task("TASK-002", projects[0].project_id, "Implement header", "Code the header component", users[2].user_id, "in_progress", 3, 3.0, 1.5, datetime.now(), datetime.now() + timedelta(days=2), []),
        Task("TASK-003", projects[1].project_id, "Setup project", "Initialize mobile app project", users[3].user_id, "done", 5, 4.0, 4.0, datetime.now(), None, [])
    ]


def generate_sample_sprints() -> list:
    """Generate sample sprint data"""
    projects = generate_sample_projects()
    return [
        Sprint("SPR-001", projects[0].project_id, "Sprint 1", datetime.now(), datetime.now() + timedelta(weeks=2), "Complete homepage design", "active"),
        Sprint("SPR-002", projects[1].project_id, "Sprint 2", datetime.now(), datetime.now() + timedelta(weeks=3), "Setup initial app structure", "planning")
    ]


def generate_sample_time_entries() -> list:
    """Generate sample time entry data"""
    tasks = generate_sample_tasks()
    users = generate_sample_users()
    return [
        TimeEntry("TE-001", tasks[1].task_id, users[2].user_id, 2.0, "Working on header component", datetime.now().date()),
        TimeEntry("TE-002", tasks[1].task_id, users[2].user_id, 1.5, "Debugging issues", datetime.now().date())
    ]
