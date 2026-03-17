"""
CLI interface for Project Management System
"""

import argparse
from .users import UserManager
from .projects import ProjectManager
from .tasks import TaskManager
from .time_tracking import TimeTracker
from .sprints import SprintManager
from .reports import ReportGenerator
from .storage import JSONStorage
from .sample_data import generate_sample_data


def main():
    parser = argparse.ArgumentParser(description="Project Management System CLI")
    subparsers = parser.add_subparsers(dest="command", help="Available commands")

    # Sample data command
    sample_parser = subparsers.add_parser("sample-data", help="Generate sample data")
    sample_parser.add_argument("--count", type=int, default=5, help="Number of sample items to generate")

    # Users commands
    user_parser = subparsers.add_parser("users", help="User management")
    user_subparsers = user_parser.add_subparsers(dest="user_command", help="User commands")

    user_create = user_subparsers.add_parser("create", help="Create a new user")
    user_create.add_argument("username", help="Username")
    user_create.add_argument("email", help="Email address")
    user_create.add_argument("--role", default="developer", choices=["admin", "manager", "developer"], help="User role")

    user_list = user_subparsers.add_parser("list", help="List all users")
    user_list.add_argument("--role", help="Filter by role")

    # Projects commands
    project_parser = subparsers.add_parser("projects", help="Project management")
    project_subparsers = project_parser.add_subparsers(dest="project_command", help="Project commands")

    project_create = project_subparsers.add_parser("create", help="Create a new project")
    project_create.add_argument("name", help="Project name")
    project_create.add_argument("description", help="Project description")
    project_create.add_argument("owner_id", help="Owner user ID")
    project_create.add_argument("--tags", nargs="*", help="Project tags")

    project_list = project_subparsers.add_parser("list", help="List all projects")
    project_list.add_argument("--status", choices=["active", "archived"], help="Filter by status")

    # Tasks commands
    task_parser = subparsers.add_parser("tasks", help="Task management")
    task_subparsers = task_parser.add_subparsers(dest="task_command", help="Task commands")

    task_create = task_subparsers.add_parser("create", help="Create a new task")
    task_create.add_argument("project_id", help="Project ID")
    task_create.add_argument("title", help="Task title")
    task_create.add_argument("description", help="Task description")
    task_create.add_argument("assignee_id", help="Assignee user ID")
    task_create.add_argument("--priority", type=int, default=3, help="Task priority (1-5)")
    task_create.add_argument("--estimated-hours", type=float, default=0, help="Estimated hours")
    task_create.add_argument("--due-date", help="Due date (YYYY-MM-DD)")

    task_update = task_subparsers.add_parser("update-status", help="Update task status")
    task_update.add_argument("task_id", help="Task ID")
    task_update.add_argument("status", choices=["todo", "in_progress", "review", "done", "blocked"], help="New status")

    # Reports commands
    report_parser = subparsers.add_parser("reports", help="Generate reports")
    report_subparsers = report_parser.add_subparsers(dest="report_command", help="Report commands")

    report_dashboard = report_subparsers.add_parser("dashboard", help="Project dashboard")
    report_dashboard.add_argument("project_id", help="Project ID")

    report_workload = report_subparsers.add_parser("workload", help="Team workload report")
    report_workload.add_argument("--user-ids", nargs="*", help="Filter by user IDs")

    args = parser.parse_args()

    # Initialize storage and managers
    storage = JSONStorage()
    user_manager = UserManager(storage)
    project_manager = ProjectManager(storage, user_manager)
    task_manager = TaskManager(storage, project_manager, user_manager)
    time_tracker = TimeTracker(storage, task_manager)
    sprint_manager = SprintManager(storage, project_manager, task_manager)
    report_generator = ReportGenerator(user_manager, project_manager, task_manager)

    if args.command == "sample-data":
        generate_sample_data(args.count)
        print(f"Generated {args.count} sample items")

    elif args.command == "users":
        if args.user_command == "create":
            user = user_manager.create(args.username, args.email, args.role)
            print(f"Created user: {user.username} ({user.user_id})")
        elif args.user_command == "list":
            users = user_manager.list_all(args.role)
            for user in users:
                print(f"{user.user_id}: {user.username} <{user.email}> ({user.role})")

    elif args.command == "projects":
        if args.project_command == "create":
            project = project_manager.create(args.name, args.description, args.owner_id, args.tags)
            print(f"Created project: {project.name} ({project.project_id})")
        elif args.project_command == "list":
            projects = project_manager.list_all(args.status)
            for project in projects:
                print(f"{project.project_id}: {project.name} ({project.status})")

    elif args.command == "tasks":
        if args.task_command == "create":
            task = task_manager.create(
                args.project_id,
                args.title,
                args.description,
                args.assignee_id,
                args.priority,
                args.estimated_hours,
                args.due_date
            )
            print(f"Created task: {task.title} ({task.task_id})")
        elif args.task_command == "update-status":
            task_manager.update_status(args.task_id, args.status)
            print(f"Updated task {args.task_id} status to {args.status}")

    elif args.command == "reports":
        if args.report_command == "dashboard":
            dashboard = report_generator.project_dashboard(args.project_id)
            print("Project Dashboard:")
            print(f"Tasks by status: {dashboard['tasks_by_status']}")
            print(f"Total tasks: {dashboard['total_tasks']}")
            print(f"Completion percentage: {dashboard['completion_pct']}%")
        elif args.report_command == "workload":
            workload = report_generator.team_workload(args.user_ids)
            print("Team Workload Report:")
            for item in workload:
                print(f"{item['username']}: {item['task_count']} tasks")

    else:
        parser.print_help()


if __name__ == "__main__":
    main()