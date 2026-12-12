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

export function createSourcesAPI(sourceFiles = []) {
  const parseCsvData = (name, options = {}) => {
    const file = sourceFiles.find(f => f.name === name);
    if (!file) throw new Error(`File not found: ${name}`);
    if (!file.type?.includes('csv') && !name.endsWith('.csv')) {
      throw new Error(`${name} does not appear to be a CSV file`);
    }

    const text = file.text || '';
    const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
    if (lines.length === 0) return [];

    const headers = parseCSVLine(lines[0]);
    const records = [];

    for (let i = 1; i < lines.length && records.length < (options.limit || 10000); i++) {
      const values = parseCSVLine(lines[i]);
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
      size: file.sourceBytes || Buffer.byteLength(file.text || ''),
      hasPages: Boolean(Array.isArray(file.pages) && file.pages.length)
    })),

    read: async (name) => {
      const file = sourceFiles.find(f => f.name === name);
      if (!file) throw new Error(`File not found: ${name}`);
      return {
        name: file.name,
        type: file.type || 'text/plain',
        text: file.text || '',
        pages: file.pages || null
      };
    },

    query: async (pattern, options = {}) => {
      const limit = Math.min(options.limit || 100, 1000);
      const results = [];
      const regex = typeof pattern === 'string' 
        ? new RegExp(pattern.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&'), 'gi')
        : pattern;

      for (const file of sourceFiles) {
        const text = file.text || '';
        let match;
        const matches = [];
        
        while ((match = regex.exec(text)) !== null && matches.length < 20) {
          const start = Math.max(0, match.index - 100);
          const end = Math.min(text.length, match.index + match[0].length + 100);
          const excerpt = text.slice(start, end);
          
          matches.push({
            file: file.name,
            excerpt,
            matchIndex: match.index,
            matchText: match[0]
          });
        }

        results.push(...matches);
        if (results.length >= limit) break;
      }

      return results.slice(0, limit);
    },

    csv: async (name, options = {}) => parseCsvData(name, options),

    aggregate: async (csvName, field, operation = 'COUNT', options = {}) => {
      const records = parseCsvData(csvName, options);
      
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
          return Math.min(...values);
        case 'MAX':
          return Math.max(...values);
        default:
          throw new Error(`Unknown operation: ${operation}`);
      }
    },

    filter: async (csvName, predicate, options = {}) => {
      const records = parseCsvData(csvName, { ...options, limit: 50000 });
      return records.filter(predicate).slice(0, options.limit || 1000);
    }
  });
}

/**
 * Parse a single CSV line respecting quoted fields
 */
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}
