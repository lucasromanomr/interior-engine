const PROJECT_KEY = 'editor-interiores-v2';
const GENERATOR_KEY = 'editor-gerador-v1';

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The editor remains usable when browser storage is unavailable.
  }
}

export const readProject = () => read(PROJECT_KEY);
export const saveProject = (project) => write(PROJECT_KEY, project);

export function readGeneratorOptions(defaults) {
  const options = { ...defaults };
  const saved = read(GENERATOR_KEY);
  for (const key in defaults) {
    if (saved && typeof saved[key] === typeof defaults[key]) options[key] = saved[key];
  }
  return options;
}

export const saveGeneratorOptions = (options) => write(GENERATOR_KEY, options);
