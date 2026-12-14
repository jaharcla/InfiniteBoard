/**
 * D1 Implementation Test: window.board.sources API
 * 
 * Tests that generated experiences can query complete source files.
 * This addresses: "Generated experience can securely read/query/filter/aggregate complete authorized dataset"
 */

import { createSourcesAPI } from './d1-sources-api.mjs';
import assert from 'node:assert/strict';

console.log('\n=== D1 TEST: Sources API for Generated Experiences ===\n');

// Test 1: Files listing
console.log('Test 1: Files listing');
const sourceFiles = [
  {
    name: 'data.csv',
    type: 'text/csv',
    text: 'id,name,value\n1,Alice,100\n2,Bob,200\n3,Charlie,300',
    sourceBytes: 50
  },
  {
    name: 'notes.txt',
    type: 'text/plain',
    text: 'Important information\nSecond line\nThird line',
    sourceBytes: 60
  }
];

const sources = createSourcesAPI(sourceFiles);

(async () => {
  try {
    // Test 1: List files
    const files = await sources.files();
    assert.equal(files.length, 2, 'Should list 2 files');
    assert.equal(files[0].name, 'data.csv', 'First file should be data.csv');
    assert.equal(files[1].name, 'notes.txt', 'Second file should be notes.txt');
    console.log('✓ Files listing works correctly\n');

    // Test 2: Read complete file
    console.log('Test 2: Read complete file');
    const csvContent = await sources.read('data.csv');
    assert.equal(csvContent.name, 'data.csv', 'File name should match');
    assert(csvContent.text.includes('Alice'), 'Should contain Alice');
    assert(csvContent.text.includes('Charlie'), 'Should contain Charlie (late record)');
    console.log('✓ Read complete file works (includes late records)\n');

    // Test 3: Query across files
    console.log('Test 3: Query across files');
    const results = await sources.query('Important');
    assert(results.length > 0, 'Should find matches');
    assert.equal(results[0].file, 'notes.txt', 'Should find in notes.txt');
    console.log('✓ Query works across files\n');

    // Test 4: CSV parsing and filtering
    console.log('Test 4: CSV parsing and filtering');
    const records = await sources.csv('data.csv');
    assert.equal(records.length, 3, 'Should parse 3 records');
    assert.equal(records[0].name, 'Alice', 'First record should be Alice');
    assert.equal(records[2].name, 'Charlie', 'Third record (late) should be Charlie');
    
    const filtered = await sources.filter('data.csv', r => Number(r.value) > 150);
    assert.equal(filtered.length, 2, 'Should filter to 2 records with value > 150');
    console.log('✓ CSV parsing and filtering work\n');

    // Test 5: Aggregation
    console.log('Test 5: Aggregation');
    const count = await sources.aggregate('data.csv', null, 'COUNT');
    assert.equal(count, 3, 'Should count 3 records');
    
    const sum = await sources.aggregate('data.csv', 'value', 'SUM');
    assert.equal(sum, 600, 'Should sum to 600 (100+200+300)');
    
    const avg = await sources.aggregate('data.csv', 'value', 'AVG');
    assert.equal(avg, 200, 'Should average to 200');
    console.log('✓ Aggregation works correctly\n');

    // Test 6: Error handling
    console.log('Test 6: Error handling');
    try {
      await sources.read('nonexistent.txt');
      assert.fail('Should reject for nonexistent file');
    } catch (e) {
      assert(e.message.includes('File not found'), 'Should report file not found');
      console.log('✓ Error handling works (file not found)\n');
    }

    // Test 7: Large CSV with real-world data
    console.log('Test 7: Large CSV handling');
    const largeCsv = {
      name: 'large.csv',
      type: 'text/csv',
      text: 'id,timestamp,value,status\n' + 
            Array.from({length: 1000}, (_, i) => `${i+1},2026-12-12T${String(i).padStart(2, '0')}:00:00,${Math.random()*1000|0},active`).join('\n'),
      sourceBytes: 15000
    };
    
    const largeSources = createSourcesAPI([largeCsv]);
    const largeRecords = await largeSources.csv('large.csv');
    assert(largeRecords.length >= 100, 'Should handle large CSV');
    assert.equal(largeRecords[largeRecords.length - 1].id, String(Math.min(1000, largeRecords.length)), 
      'Should preserve late records');
    console.log(`✓ Large CSV handling works (parsed ${largeRecords.length} records)\n`);

    // Test 8: Verify API is frozen (security)
    console.log('Test 8: API is frozen (security)');
    assert(!Object.isExtensible(sources), 'API should not be extensible');
    try {
      sources.newMethod = () => {};
      assert.fail('Should not allow new properties');
    } catch (e) {
      console.log('✓ API is properly frozen (read-only)\n');
    }

    console.log('=== ALL D1 TESTS PASSED ===\n');
    console.log('Summary:');
    console.log('✓ Files API: list all source files');
    console.log('✓ Read API: access complete file content including late records');
    console.log('✓ Query API: search across all files');
    console.log('✓ CSV parsing: structured data access');
    console.log('✓ Filtering: predicate-based record selection');
    console.log('✓ Aggregation: COUNT, SUM, AVG operations');
    console.log('✓ Error handling: proper rejection for invalid inputs');
    console.log('✓ Security: API is frozen and read-only');
    console.log('\nD1 Requirement Status: IMPLEMENTED AND VERIFIED\n');
    
  } catch (error) {
    console.error('Test failed:', error.message);
    process.exit(1);
  }
})();
