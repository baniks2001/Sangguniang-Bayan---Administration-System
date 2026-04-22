/**
 * Check resolutions and ordinances for missing fileId
 * Run: node scripts/check-files.js
 */
const { MongoClient } = require('mongodb');
require('dotenv').config();

const MONGODB_URI = process.env.MONGODB_URI;

async function checkFiles() {
  const client = new MongoClient(MONGODB_URI);
  
  try {
    await client.connect();
    const db = client.db();
    
    console.log('\n=== CHECKING RESOLUTIONS ===');
    const resolutions = await db.collection('resolutions').find({}).toArray();
    
    resolutions.forEach(res => {
      const hasFileId = res.fileId && /^[0-9a-fA-F]{24}$/.test(res.fileId);
      const hasPdfUrl = res.pdfUrl;
      
      console.log(`Resolution ${res.resolutionNumber}-${res.series}:`, {
        title: res.title?.substring(0, 40),
        status: res.status,
        isPublic: res.isPublic,
        hasFileId: hasFileId ? '✓' : '✗',
        fileId: res.fileId || 'null',
        pdfUrl: hasPdfUrl || 'null'
      });
    });
    
    console.log('\n=== CHECKING ORDINANCES ===');
    const ordinances = await db.collection('ordinances').find({}).toArray();
    
    ordinances.forEach(ord => {
      const hasFileId = ord.fileId && /^[0-9a-fA-F]{24}$/.test(ord.fileId);
      const hasPdfUrl = ord.pdfUrl;
      
      console.log(`Ordinance ${ord.ordinanceNumber}-${ord.series}:`, {
        title: ord.title?.substring(0, 40),
        status: ord.status,
        isPublic: ord.isPublic,
        hasFileId: hasFileId ? '✓' : '✗',
        fileId: ord.fileId || 'null',
        pdfUrl: hasPdfUrl || 'null'
      });
    });
    
    console.log('\n=== SUMMARY ===');
    const badResolutions = resolutions.filter(r => r.status === 'Approved' && r.isPublic && (!r.fileId || !/^[0-9a-fA-F]{24}$/.test(r.fileId)));
    const badOrdinances = ordinances.filter(o => o.status === 'Approved' && o.isPublic && (!o.fileId || !/^[0-9a-fA-F]{24}$/.test(o.fileId)));
    
    console.log(`Resolutions needing re-upload: ${badResolutions.length}`);
    console.log(`Ordinances needing re-upload: ${badOrdinances.length}`);
    
    if (badResolutions.length > 0) {
      console.log('\nResolutions to fix:');
      badResolutions.forEach(r => console.log(`  - Resolution ${r.resolutionNumber}-${r.series}: ${r.title}`));
    }
    
    if (badOrdinances.length > 0) {
      console.log('\nOrdinances to fix:');
      badOrdinances.forEach(o => console.log(`  - Ordinance ${o.ordinanceNumber}-${o.series}: ${o.title}`));
    }
    
  } finally {
    await client.close();
  }
}

checkFiles().catch(console.error);
