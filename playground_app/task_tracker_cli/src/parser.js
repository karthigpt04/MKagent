// src/parser.js
export function parseArgs(argv) {
  const args = { command: null, options: {} };
  if (!argv.length) return args;
  args.command = argv[0];
  let i = 1;
  while (i < argv.length) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      if (key === 'priority' || key === 'category') {
        args.options[key] = argv[i + 1];
        i += 2;
      } else if (key === 'filter' || key === 'sort' || key === 'format') {
        args.options[key] = argv[i + 1];
        i += 2;
      } else if (key === 'done' || key === 'undone' || key === 'remove' || key === 'edit') {
        args.options[key] = argv[i + 1];
        i += 2;
      } else {
        i++;
      }
    } else if (token.startsWith('"') && token.endsWith('"')) {
      args.options.title = token.slice(1, -1);
      i++;
    } else {
      i++;
    }
  }
  return args;
}