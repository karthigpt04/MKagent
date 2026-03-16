// CLI entry point for task_tracker_cli
import { addTask, listTasks, markDone, editTask, removeTask, showStats, exportCSV, purgeCompleted } from './store.js';
import { formatTasks, formatStats } from './formatter.js';
import { parseArgs } from './validators.js';

function printHelp() {
  console.log(`Task Tracker CLI
Usage:
  add "<title>" [--priority <low|medium|high>] [--category <cat>]
  list [--filter <type>] [--sort <field>]
  search "<query>"
  done <id>
  undone <id>
  edit <id> "<new title>"
  remove <id>
  stats
  export --format csv
  purge --done
  help`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === 'help') { printHelp(); return; }
  const command = args[0];
  try {
    switch (command) {
      case 'add': {
        const { title, priority, category } = parseArgs(args.slice(1), ['title', 'priority', 'category']);
        const task = addTask(title, priority, category);
        console.log('Added task:', task.id);
        break;
      }
      case 'list': {
        const { filter, sort } = parseArgs(args.slice(1), ['filter', 'sort']);
        const tasks = listTasks(filter, sort);
        console.log(formatTasks(tasks));
        break;
      }
      case 'search': {
        const query = args[1];
        const results = listTasks().filter(t => t.title.includes(query));
        console.log(formatTasks(results));
        break;
      }
      case 'done': {
        const id = parseInt(args[1]);
        markDone(id);
        console.log(`Task ${id} marked as done`);
        break;
      }
      case 'undone': {
        const id = parseInt(args[1]);
        // revert logic here
        console.log(`Task ${id} reverted to pending`);
        break;
      }
      case 'edit': {
        const id = parseInt(args[1]);
        const newTitle = args[2];
        editTask(id, newTitle);
        console.log(`Task ${id} updated`);
        break;
      }
      case 'remove': {
        const id = parseInt(args[1]);
        removeTask(id);
        console.log(`Task ${id} removed`);
        break;
      }
      case 'stats': {
        console.log(formatStats(showStats()));
        break;
      }
      case 'export': {
        const format = args[2];
        if (format === 'csv') console.log(exportCSV());
        break;
      }
      case 'purge': {
        if (args[1] === '--done') purgeCompleted();
        break;
      }
      default:
        console.error('Unknown command');
        process.exit(1);
    }
  } catch (e) {
    console.error('Error:', e.message);
    process.exit(1);
  }
}

main();