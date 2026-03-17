"""
Priority Matrix Plugin for Project Management System

This plugin implements a priority matrix that helps categorize tasks based on urgency and importance.
"""

from projman.models import Task
from projman.plugins import register_plugin


class PriorityMatrix:
    """Handles priority matrix calculations for tasks."""
    
    @staticmethod
    def calculate_priority(task: Task) -> str:
        """Calculate priority level based on task attributes."""
        # Simple heuristic: high priority if urgent and important
        if task.priority >= 4 and task.estimated_hours > 0:
            return "High"
        elif task.priority >= 3 and task.estimated_hours <= 0:
            return "Medium"
        else:
            return "Low"
    
    @staticmethod
    def get_priority_color(priority: str) -> str:
        """Get color representation for priority level."""
        colors = {
            "High": "red",
            "Medium": "yellow",
            "Low": "green"
        }
        return colors.get(priority, "gray")


def plugin_init():
    """Initialize the priority matrix plugin."""
    register_plugin("priority_matrix", PriorityMatrix)
    print("Priority Matrix plugin loaded successfully.")


# Initialize the plugin when imported
plugin_init()
