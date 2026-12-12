/**
 * D1 Implementation: window.board.sources API
 * Enables generated experiences to query complete source files
 * 
 * This module implements the missing D1 requirement:
 * "Generated experience can securely read/query/filter/aggregate complete authorized dataset"
 * 
 * The API provides:
 * - window.board.sources.files() - list available source files
 * - window.board.sources.read(name) - read complete file content
 * - window.board.sources.query(pattern) - search across files
 * - window.board.sources.csv() - parse CSV files into structured data
 */

export function createSourcesAPI(sourceFiles = [], readSource = file => Promise.resolve(file)) {
  const loaded = new Map();
  const getFile = file => {
    if (!loaded.has(file.name)) loaded.set(file.name, Promise.resolve().then(() => readSource(file)).then(content => ({...content, name:file.name, type:content.type||file.type||'text/plain', sourceBytes:content.sourceBytes??file.sourceBytes})));
    return loaded.get(file.name);
  };
  const parseCsvData = (name, options = {}) => {
    const file = sourceFiles.find(f => f.name === name);
    if (!file) throw new Error(`File not found: ${name}`);
    if (!file.type?.includes('csv') && !name.endsWith('.csv')) {
      throw new Error(`${name} does not appear to be a CSV file`);
    }

    return getFile(file).then(content => parseCsvText(content.text||'', options));
  };
  const parseCsvText = (text, options = {}) => {
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i], next = text[i + 1];
      if (quoted && char === '"' && next === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = !quoted;
      else if (!quoted && char === ',') { row.push(cell); cell = ''; }
      else if (!quoted && (char === '\n' || char === '\r')) {
        if (char === '\r' && next === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(value => value !== '')) rows.push(row);
        row = [];
      } else cell += char;
    }
    row.push(cell);
    if (row.some(value => value !== '')) rows.push(row);
    if (quoted) throw new Error('CSV has an unterminated quoted field');
    if (rows.length === 0) return [];
    const headers = rows[0].map(header => header.trim());
    if (headers.some(header => !header)) throw new Error('CSV headers must not be empty');
    const records = [];

    const limit = options.limit == null ? Infinity : Math.max(0, Number(options.limit));
    for (let i = 1; i < rows.length && records.length < limit; i++) {
      const values = rows[i];
      const record = {};
      headers.forEach((header, index) => {
        record[header] = values[index] || '';
      });
      records.push(record);
    }

    return records;
  };

  return Object.freeze({
    files: async () => sourceFiles.map(file => ({
      name: file.name,
      type: file.type || 'text/plain',
      size: file.sourceBytes ?? (typeof file.text==='string'?new TextEncoder().encode(file.text).length:null),
      hasPages: Boolean(file.hasPages||Array.isArray(file.pages) && file.pages.length)
    })),

    read: async (name) => {
      const file = sourceFiles.find(f => f.name === name);
      if (!file) throw new Error(`File not found: ${name}`);
      const content=await getFile(file);
      return {...content,pages:content.pages?content.pages.map(page=>({...page})):null};
    },

    query: async (pattern, options = {}) => {
      const limit = options.limit == null ? Infinity : Math.max(0, Number(options.limit));
      const results = [];
      const regex = typeof pattern === 'string'
        ? new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
        : pattern instanceof RegExp ? new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g') : null;
      if (!regex) throw new TypeError('Query pattern must be a string or RegExp');

      for (const file of sourceFiles) {
        const {text=''} = await getFile(file);
        let match;
        const matches = [];
        
        while ((match = regex.exec(text)) !== null) {
          const start = Math.max(0, match.index - 100);
          const end = Math.min(text.length, match.index + match[0].length + 100);
          const excerpt = text.slice(start, end);
          
          matches.push({
            file: file.name,
            excerpt,
            matchIndex: match.index,
            matchText: match[0]
          });
          if (!match[0].length) regex.lastIndex++;
        }

        results.push(...matches);
        if (results.length >= limit) break;
      }

      return results.slice(0, limit);
    },

    csv: async (name, options = {}) => parseCsvData(name, options),

    aggregate: async (csvName, field, operation = 'COUNT', options = {}) => {
      const records = await parseCsvData(csvName, options);
      
      if (operation === 'COUNT') {
        return records.length;
      }

      if (!field) throw new Error('Field required for this operation');

      const values = records
        .map(r => Number(r[field]))
        .filter(v => !isNaN(v));

      if (values.length === 0) return null;

      switch (operation.toUpperCase()) {
        case 'SUM':
          return values.reduce((a, b) => a + b, 0);
        case 'AVG':
          return values.reduce((a, b) => a + b, 0) / values.length;
        case 'MIN':
          return values.reduce((min, value) => Math.min(min, value), Infinity);
        case 'MAX':
          return values.reduce((max, value) => Math.max(max, value), -Infinity);
        default:
          throw new Error(`Unknown operation: ${operation}`);
      }
    },

    filter: async (csvName, predicate, options = {}) => {
      const records = await parseCsvData(csvName, options);
      const matches = records.filter(predicate);
      return options.limit == null ? matches : matches.slice(0, Math.max(0, Number(options.limit)));
    }
  });
}

export function sourcesBootstrap(sourceFiles = [], {remote=false} = {}) {
  const serialized = JSON.stringify(sourceFiles).replace(/</g, '\\u003c');
  const reader=remote?'async file=>window.infiniteBoardWorkspace.source(file.storageKey)':'undefined';
  return '(' + createSourcesAPI.toString() + ')(JSON.parse(' + JSON.stringify(serialized) + '),'+reader+')';
}
