import os
import json
import shutil
from datetime import datetime
from typing import List, Type, Any

class JSONStorage:
    def __init__(self, data_dir="data"):
        self.data_dir = data_dir
        self.backups_dir = os.path.join(data_dir, "backups")
        
        # Create directories if they don't exist
        os.makedirs(self.data_dir, exist_ok=True)
        os.makedirs(self.backups_dir, exist_ok=True)
    
    def save(self, collection: str, records: List[Any]) -> None:
        """Save list of records to a JSON file."""
        filepath = os.path.join(self.data_dir, f"{collection}.json")
        with open(filepath, 'w') as f:
            json.dump([record.to_dict() for record in records], f, indent=2)
    
    def load(self, collection: str, model_class: Type[Any]) -> List[Any]:
        """Load and deserialize records from a JSON file."""
        filepath = os.path.join(self.data_dir, f"{collection}.json")
        if not os.path.exists(filepath):
            return []
        
        with open(filepath, 'r') as f:
            data = json.load(f)
        
        return [model_class.from_dict(record_data) for record_data in data]
    
    def backup(self, collection: str) -> None:
        """Create a timestamped backup of a collection."""
        source_path = os.path.join(self.data_dir, f"{collection}.json")
        if not os.path.exists(source_path):
            return
        
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = os.path.join(self.backups_dir, f"{collection}_{timestamp}.json")
        shutil.copy2(source_path, backup_path)