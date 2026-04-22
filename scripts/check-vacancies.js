require('dotenv').config();
const { MongoClient } = require('mongodb');

async function check() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db(process.env.MONGODB_DB_NAME || 'sangguniang_bayan');
  
  const all = await db.collection('vacancies').find({}).toArray();
  console.log('Total vacancies:', all.length);
  
  if (all.length > 0) {
    all.forEach((v, i) => {
      console.log(`\n${i + 1}. ${v.jobTitle || 'No title'}`);
      console.log('   Status:', v.status);
      console.log('   Fields:', Object.keys(v).join(', '));
    });
  }
  
  await client.close();
}

check().catch(console.error);
