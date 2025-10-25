const sql = require('mssql');
require('dotenv').config();

// Test different connection configurations
const configs = [
  {
    name: 'Config 1: Using .env (current)',
    config: {
      server: process.env.DB_SERVER || 'localhost\\SQLEXPRESS2',
      database: process.env.DB_NAME || 'JobMatch',
      user: process.env.DB_USER || 'sa',
      password: process.env.DB_PASSWORD || 'MotDePasseComplexe123!',
      options: {
        encrypt: false,
        enableArithAbort: true,
        trustServerCertificate: true,
      }
    }
  },
  {
    name: 'Config 2: localhost\\SQLEXPRESS (common default)',
    config: {
      server: 'localhost\\SQLEXPRESS',
      database: 'JobMatch',
      user: 'sa',
      password: 'MotDePasseComplexe123!',
      options: {
        encrypt: false,
        enableArithAbort: true,
        trustServerCertificate: true,
      }
    }
  },
  {
    name: 'Config 3: .\\SQLEXPRESS',
    config: {
      server: '.\\SQLEXPRESS',
      database: 'JobMatch',
      user: 'sa',
      password: 'MotDePasseComplexe123!',
      options: {
        encrypt: false,
        enableArithAbort: true,
        trustServerCertificate: true,
      }
    }
  },
  {
    name: 'Config 4: localhost (default instance)',
    config: {
      server: 'localhost',
      database: 'JobMatch',
      user: 'sa',
      password: 'MotDePasseComplexe123!',
      options: {
        encrypt: false,
        enableArithAbort: true,
        trustServerCertificate: true,
      }
    }
  },
  {
    name: 'Config 5: localhost with port 1433',
    config: {
      server: 'localhost',
      port: 1433,
      database: 'JobMatch',
      user: 'sa',
      password: 'MotDePasseComplexe123!',
      options: {
        encrypt: false,
        enableArithAbort: true,
        trustServerCertificate: true,
      }
    }
  }
];

async function testConnection(name, config) {
  try {
    console.log(`\n🔍 Testing: ${name}`);
    console.log('Config:', JSON.stringify(config, null, 2).replace(/"password":\s*"[^"]*"/, '"password": "***"'));
    
    const pool = await sql.connect(config);
    const result = await pool.request().query('SELECT @@VERSION AS version, @@SERVERNAME AS serverName, DB_NAME() AS dbName');
    
    console.log('✅ CONNECTION SUCCESSFUL!');
    console.log('Server Info:', result.recordset[0]);
    
    await pool.close();
    return true;
  } catch (err) {
    console.log('❌ Connection failed:', err.message);
    return false;
  }
}

async function testAllConfigs() {
  console.log('='.repeat(60));
  console.log('SQL Server Connection Test');
  console.log('='.repeat(60));
  
  for (const { name, config } of configs) {
    const success = await testConnection(name, config);
    if (success) {
      console.log('\n✅ FOUND WORKING CONFIGURATION!');
      console.log('Update your .env file with these values:');
      console.log(`DB_SERVER=${config.server}${config.port ? ` (port: ${config.port})` : ''}`);
      console.log(`DB_NAME=${config.database}`);
      console.log(`DB_USER=${config.user}`);
      console.log(`DB_PASSWORD=***`);
      break;
    }
    // Small delay between attempts
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  console.log('\n='.repeat(60));
  console.log('Test Complete');
  console.log('='.repeat(60));
}

testAllConfigs().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
