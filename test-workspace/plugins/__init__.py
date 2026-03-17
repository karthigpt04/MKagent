# Plugin system for Project Management System

# This module initializes the plugin system
# Plugins can extend functionality of the project management system

PLUGIN_REGISTRY = {}

def register_plugin(name, plugin_class):
    PLUGIN_REGISTRY[name] = plugin_class


def get_plugin(name):
    return PLUGIN_REGISTRY.get(name)


def load_plugins():
    # This function would load all available plugins
    # For now, we just return the registry
    return PLUGIN_REGISTRY
