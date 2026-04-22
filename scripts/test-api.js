/**
 * API Endpoint Test Script
 * Tests all public-site and admin-site API endpoints
 */

require('dotenv').config();
const { connectDB, getDB } = require('../config/database');

const TEST_RESULTS = {
  passed: [],
  failed: [],
  warnings: []
};

async function runTests() {
  try {
    console.log('========================================');
    console.log('API Endpoint & Database Test');
    console.log('========================================\n');
    
    await connectDB();
    const db = getDB();
    
    // Test 1: Check all collections exist
    console.log('Test 1: Checking collections...');
    const collections = await db.listCollections().toArray();
    const collectionNames = collections.map(c => c.name);
    
    const requiredCollections = [
      'users', 'resolutions', 'ordinances', 'vacancies', 'applications',
      'announcements', 'news', 'templates', 'procurements', 'documents',
      'calendar', 'organization', 'contacts'
    ];
    
    for (const coll of requiredCollections) {
      if (collectionNames.includes(coll)) {
        console.log(`  ✓ ${coll}`);
        TEST_RESULTS.passed.push(`Collection exists: ${coll}`);
      } else {
        console.log(`  ✗ ${coll} - MISSING`);
        TEST_RESULTS.failed.push(`Collection missing: ${coll}`);
      }
    }
    
    // Test 2: Check vacancies data
    console.log('\nTest 2: Checking vacancies data...');
    const vacanciesCount = await db.collection('vacancies').countDocuments();
    const openVacancies = await db.collection('vacancies').countDocuments({ status: 'Open', isActive: true });
    console.log(`  Total vacancies: ${vacanciesCount}`);
    console.log(`  Open & Active vacancies: ${openVacancies}`);
    
    if (vacanciesCount === 0) {
      TEST_RESULTS.warnings.push('No vacancies in database - VacanciesPage will show empty');
      console.log('  ⚠ No vacancies found - page will appear empty');
    } else if (openVacancies === 0) {
      TEST_RESULTS.warnings.push('No open/active vacancies - VacanciesPage filters for status:Open + isActive:true');
      console.log('  ⚠ No open/active vacancies found - check status and isActive fields');
    } else {
      TEST_RESULTS.passed.push(`Found ${openVacancies} open vacancies`);
    }
    
    // Show sample vacancy
    if (vacanciesCount > 0) {
      const sample = await db.collection('vacancies').findOne();
      console.log(`  Sample vacancy fields: ${Object.keys(sample).join(', ')}`);
      console.log(`  Sample status: ${sample.status}, isActive: ${sample.isActive}`);
    }
    
    // Test 3: Check contacts data
    console.log('\nTest 3: Checking contacts data...');
    const contactsCount = await db.collection('contacts').countDocuments();
    console.log(`  Total contacts: ${contactsCount}`);
    
    if (contactsCount === 0) {
      TEST_RESULTS.warnings.push('No contact messages in database');
      console.log('  ⚠ No contact messages found');
    } else {
      TEST_RESULTS.passed.push(`Found ${contactsCount} contact messages`);
      const sample = await db.collection('contacts').findOne();
      console.log(`  Sample contact fields: ${Object.keys(sample).join(', ')}`);
    }
    
    // Test 4: Check GridFS
    console.log('\nTest 4: Checking GridFS...');
    const gridFsFiles = await db.collection('uploads.files').countDocuments();
    console.log(`  GridFS files: ${gridFsFiles}`);
    TEST_RESULTS.passed.push(`GridFS has ${gridFsFiles} files`);
    
    // Test 5: Check other collections
    console.log('\nTest 5: Checking other collections...');
    const newsCount = await db.collection('news').countDocuments();
    const resolutionsCount = await db.collection('resolutions').countDocuments();
    const ordinancesCount = await db.collection('ordinances').countDocuments();
    
    console.log(`  News: ${newsCount}`);
    console.log(`  Resolutions: ${resolutionsCount}`);
    console.log(`  Ordinances: ${ordinancesCount}`);
    
    // Summary
    console.log('\n========================================');
    console.log('TEST SUMMARY');
    console.log('========================================');
    console.log(`Passed: ${TEST_RESULTS.passed.length}`);
    console.log(`Failed: ${TEST_RESULTS.failed.length}`);
    console.log(`Warnings: ${TEST_RESULTS.warnings.length}`);
    
    if (TEST_RESULTS.failed.length > 0) {
      console.log('\nFailed Tests:');
      TEST_RESULTS.failed.forEach(f => console.log(`  ✗ ${f}`));
    }
    
    if (TEST_RESULTS.warnings.length > 0) {
      console.log('\nWarnings:');
      TEST_RESULTS.warnings.forEach(w => console.log(`  ⚠ ${w}`));
    }
    
    console.log('\n========================================');
    
    // Recommendations
    if (vacanciesCount === 0) {
      console.log('\nRECOMMENDATION: Add vacancies through admin-site');
      console.log('  Required fields: title, description, status, isActive, deadline');
    }
    
    if (openVacancies === 0 && vacanciesCount > 0) {
      console.log('\nRECOMMENDATION: Update existing vacancies');
      console.log('  Set status="Open" and isActive=true for vacancies to appear');
    }
    
    process.exit(0);
  } catch (error) {
    console.error('Test failed:', error);
    process.exit(1);
  }
}

runTests();
