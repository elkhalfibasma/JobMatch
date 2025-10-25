const sql = require('mssql');

const config = {
  server: 'localhost\\SQLEXPRESS2',
  user: 'JobMatchNodeUser',
  password: 'VotreMotDePasseComplexe123!', // Doit correspondre exactement
  database: 'JobMatch',
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000
  },
  options: {
    trustServerCertificate: true, // Pour les dev
    encrypt: false, // Désactivé en local
    enableArithAbort: true,
    connectTimeout: 30000,
    requestTimeout: 30000
  }
};
// Alternative avec authentification SQL :
// const config = {
//   user: 'sa',
//   password: 'votre_mdp',
//   server: 'localhost\\SQLEXPRESS',
//   database: 'JobMatch'
// };

module.exports = config;