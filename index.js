const express = require('express');
const sql = require('mssql');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const router = express.Router();
const cors = require('cors');
require('dotenv').config();
const app = express();


// Middleware
app.use(cors({
  origin: 'http://localhost:3000',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  credentials: true,
  optionsSuccessStatus: 200
}));
app.use(express.json({ limit: '50mb' }));

const config = {
  server: process.env.DB_SERVER || 'localhost\\SQLEXPRESS2',
  database: process.env.DB_NAME || 'JobMatch',
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || 'MotDePasseComplexe123!',
  options: {
    encrypt: false,
    enableArithAbort: true,
    trustServerCertificate: true,
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

// Database connection function
const connectDB = async () => {
  try {
    console.log('Tentative de connexion avec:', {
      server: config.server,
      database: config.database,
      user: config.user,
    });
    const pool = await sql.connect(config);
    console.log('Connecté à SQL Server');
    const result = await pool.request().query('SELECT SUSER_NAME() AS userName, @@SERVERNAME AS serverName, DB_NAME() AS dbName');
    console.log('Utilisateur connecté:', result.recordset[0]);
    return pool;
  } catch (err) {
    console.error('Échec de connexion détaillé:', {
      message: err.message,
      code: err.code,
      originalError: err.originalError,
      stack: err.stack,
    });
    return null;
  }
};

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    console.log('authenticateToken: No token provided for route:', req.path);
    return res.status(401).json({ success: false, error: 'Token manquant', route: req.path });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'votre_secret_securise', (err, decoded) => {
    if (err) {
      console.log('authenticateToken: Invalid token for route:', req.path, { error: err.message, name: err.name });
      return res.status(401).json({ success: false, error: 'Token invalide', details: err.name, route: req.path });
    }
    req.user = { userId: decoded.userId, email: decoded.email, role: decoded.role };
    next();
  });
};
// Get user profile by ID (generic route)
app.get('/api/users/:userId', authenticateToken, async (req, res) => {
  let pool;
  try {
    const userId = parseInt(req.params.userId, 10);
    if (isNaN(userId)) {
      return res.status(400).json({ success: false, error: 'ID utilisateur invalide' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('userId', sql.Int, userId)
      .query(`
        SELECT 
          u.id,
          u.name, 
          u.email, 
          u.phone, 
          u.bio, 
          u.skills, 
          u.photo, 
          u.cv,
          u.location,
          u.experience,
          u.role
        FROM users u 
        WHERE u.id = @userId
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    const profile = result.recordset[0];
    if (profile.cv) {
      profile.cv = {
        name: 'cv.pdf',
        data: profile.cv
      };
    }

    // Autoriser l'utilisateur connecté ou les recruteurs à voir le profil
    if (req.user.userId !== userId && req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès non autorisé' });
    }

    res.json({ success: true, profile });
  } catch (err) {
    console.error('Erreur récupération profil utilisateur:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});
// Sign-up route
app.post('/api/signup', async (req, res) => {
  let pool;
  try {
    const { name, email, password, role, recruiterRole, company } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ success: false, error: 'Tous les champs sont requis, y compris le rôle' });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, error: 'Le mot de passe doit contenir au moins 6 caractères' });
    }
    if (!['candidat', 'recruteur'].includes(role)) {
      return res.status(400).json({ success: false, error: 'Rôle invalide, doit être "candidat" ou "recruteur"' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('users') AND name = 'UQ_users_email')
      ALTER TABLE users ADD CONSTRAINT UQ_users_email UNIQUE (email);
    `);

    const emailCheck = await pool.request()
      .input('email', sql.NVarChar(100), email)
      .query('SELECT id FROM users WHERE email = @email');
    if (emailCheck.recordset.length > 0) {
      return res.status(409).json({ success: false, error: 'Email déjà utilisé' });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const result = await pool.request()
      .input('name', sql.NVarChar(100), name)
      .input('email', sql.NVarChar(100), email)
      .input('password', sql.NVarChar(255), hashedPassword)
      .input('role', sql.NVarChar(50), role)
      .input('recruiterRole', sql.NVarChar(100), recruiterRole || null)
      .input('company', sql.NVarChar(100), company || null)
      .query(
        `INSERT INTO users (name, email, password, role, recruiterRole, company, created_at) 
         OUTPUT INSERTED.id, INSERTED.name, INSERTED.email, INSERTED.role, INSERTED.recruiterRole, INSERTED.company
         VALUES (@name, @email, @password, @role, @recruiterRole, @company, GETDATE())`
      );

    const user = result.recordset[0];
    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || 'votre_secret_securise',
      { expiresIn: '24h' }
    );

    res.status(201).json({
      success: true,
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, recruiterRole: user.recruiterRole, company: user.company },
    });
  } catch (err) {
    console.error('Erreur inscription:', err);
    res.status(500).json({ success: false, error: err.message || 'Erreur serveur' });
  } finally {
    if (pool) pool.close();
  }
});

// Login route
app.post('/api/login', async (req, res) => {
  let pool;
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email et mot de passe requis' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('email', sql.NVarChar(100), email)
      .query('SELECT * FROM users WHERE email = @email');

    if (result.recordset.length === 0) {
      return res.status(401).json({ success: false, error: 'Identifiants incorrects' });
    }

    const user = result.recordset[0];
    const validPassword = await bcrypt.compare(password, user.password);

    if (!validPassword) {
      return res.status(401).json({ success: false, error: 'Identifiants incorrects' });
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || 'votre_secret_securise',
      { expiresIn: '24h' }
    );

    res.json({
      success: true,
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, recruiterRole: user.recruiterRole, company: user.company },
    });
  } catch (err) {
    console.error('Erreur connexion:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur' });
  } finally {
    if (pool) pool.close();
  }
});
// Add feedback by recruiter
// Route pour envoyer un feedback à un candidat
// Add feedback by recruiter
app.post('/api/recruiter/feedback', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux recruteurs' });
    }

    const { applicationId, recruiterId, comment } = req.body;

    if (!applicationId || !recruiterId || !comment) {
      return res.status(400).json({ success: false, error: 'Tous les champs sont requis' });
    }

    if (req.user.userId !== recruiterId) {
      return res.status(403).json({ success: false, error: 'Vous ne pouvez pas envoyer un feedback pour un autre recruteur' });
    }

    pool = await connectDB();

    // Vérifier que l'application existe et appartient au recruteur
    const applicationCheck = await pool.request()
      .input('applicationId', sql.Int, applicationId)
      .input('recruiterId', sql.Int, req.user.userId)
      .query(`
        SELECT a.id
        FROM applications a
        JOIN jobs j ON a.jobId = j.id
        WHERE a.id = @applicationId AND j.recruiterId = @recruiterId
      `);

    if (applicationCheck.recordset.length === 0) {
      return res.status(404).json({ success: false, error: 'Application non trouvée ou non autorisée' });
    }

    const result = await pool.request()
      .input('applicationId', sql.Int, applicationId)
      .input('recruiterId', sql.Int, recruiterId)
      .input('comment', sql.NVarChar(sql.MAX), comment)
      .query(`
        INSERT INTO feedbacks (applicationId, recruiterId, comment, created_at)
        OUTPUT INSERTED.id, INSERTED.applicationId, INSERTED.recruiterId, INSERTED.comment, INSERTED.created_at
        VALUES (@applicationId, @recruiterId, @comment, GETDATE())
      `);

    res.status(201).json({ success: true, feedback: result.recordset[0] });
  } catch (err) {
    console.error('Erreur création feedback:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Route pour récupérer les feedbacks d'un candidat
app.get('/api/candidate/feedbacks', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'candidat') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux candidats' });
    }

    pool = await connectDB();

    const result = await pool.request()
      .input('candidateId', sql.Int, req.user.userId)
      .query(`
        SELECT 
          f.id, f.comment, f.created_at, 
          j.title AS jobTitle,
          u.name AS recruiterName, 
          u.company
        FROM feedbacks f
        JOIN applications a ON f.applicationId = a.id
        JOIN jobs j ON a.jobId = j.id
        JOIN users u ON f.recruiterId = u.id
        WHERE a.userId = @candidateId
        ORDER BY f.created_at DESC
      `);

    res.json({ success: true, feedbacks: result.recordset });
  } catch (err) {
    console.error('Erreur récupération feedbacks:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Nouvelle route pour récupérer les feedbacks d'un recruteur
app.get('/api/recruiter/feedbacks', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux recruteurs' });
    }

    pool = await connectDB();

    const result = await pool.request()
      .input('recruiterId', sql.Int, req.user.userId)
      .query(`
        SELECT 
          f.id, f.applicationId, f.recruiterId, f.comment, f.created_at,
          u.name AS candidateName,
          j.title AS jobTitle
        FROM feedbacks f
        JOIN applications a ON f.applicationId = a.id
        JOIN users u ON a.userId = u.id
        JOIN jobs j ON a.jobId = j.id
        WHERE f.recruiterId = @recruiterId
        ORDER BY f.created_at DESC
      `);

    res.json({ success: true, feedbacks: result.recordset });
  } catch (err) {
    console.error('Erreur récupération feedbacks:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});
app.get('/api/recruiter/profile', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux recruteurs' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('id', sql.Int, req.user.userId)
      .query(`
        SELECT 
          u.id,
          u.name, 
          u.email, 
          u.phone, 
          u.bio, 
          u.skills, 
          u.photo, 
          u.cv,
          u.location,
          u.recruiterRole,
          u.company
        FROM [JobMatch].[dbo].[users] AS u 
        WHERE u.id = @id
      `);

    if (result.recordset.length === 0) {
      console.error('Aucun résultat trouvé pour ID:', req.user.userId);
      return res.status(404).json({ 
        success: false, 
        error: 'Utilisateur non trouvé',
        debug: { 
          userId: req.user.userId,
          tokenData: req.user
        }
      });
    }

    const profile = result.recordset[0];
    if (profile.cv) {
      profile.cv = {
        name: 'cv.pdf',
        data: profile.cv
      };
    }

    res.json({ 
      success: true, 
      id: profile.id,
      name: profile.name,
      email: profile.email,
      phone: profile.phone,
      bio: profile.bio,
      skills: profile.skills,
      photo: profile.photo,
      cv: profile.cv,
      location: profile.location,
      recruiterRole: profile.recruiterRole,
      company: profile.company,
      debug: { userId: req.user.userId }
    });
  } catch (err) {
    console.error('Erreur détaillée lors de la récupération du profil:', {
      message: err.message,
      stack: err.stack,
      userId: req.user?.userId
    });
    res.status(500).json({ 
      success: false, 
      error: 'Erreur serveur lors de la récupération du profil',
      details: err.message 
    });
  } finally {
    if (pool) pool.close();
  }
});
// Update recruiter profile route
app.put('/api/recruiter/profile', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux recruteurs' });
    }

    const { name, email, phone, bio, skills, photo, cv, recruiterRole, company } = req.body;
    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    // Rendre email optionnel
    if (!name || !recruiterRole || !company) {
      return res.status(400).json({ success: false, error: 'Nom, rôle et entreprise sont requis' });
    }

    // Récupérer l'email actuel si non fourni
    let finalEmail = email;
    if (!email) {
      const currentUser = await pool.request()
        .input('id', sql.Int, req.user.userId)
        .query('SELECT email FROM users WHERE id = @id');
      finalEmail = currentUser.recordset[0]?.email || null;
    }

    const updateData = {
      name: name || null,
      email: finalEmail,
      phone: phone || null,
      bio: bio || null,
      skills: skills || null,
      photo: photo || null,
      cv: cv || null,
      recruiterRole: recruiterRole || null,
      company: company || null,
    };

    await pool.request()
      .input('id', sql.Int, req.user.userId)
      .input('name', sql.NVarChar(100), updateData.name)
      .input('email', sql.NVarChar(100), updateData.email)
      .input('phone', sql.NVarChar(50), updateData.phone)
      .input('bio', sql.NText, updateData.bio)
      .input('skills', sql.NVarChar(255), updateData.skills)
      .input('photo', sql.NText, updateData.photo)
      .input('cv', sql.NText, updateData.cv)
      .input('recruiterRole', sql.NVarChar(100), updateData.recruiterRole)
      .input('company', sql.NVarChar(100), updateData.company)
      .query(`
        UPDATE users 
        SET 
          name = @name, 
          email = @email, 
          phone = @phone, 
          bio = @bio, 
          skills = @skills, 
          photo = @photo, 
          cv = @cv,
          recruiterRole = @recruiterRole,
          company = @company
        WHERE id = @id
      `);

    const updatedUser = await pool.request()
      .input('id', sql.Int, req.user.userId)
      .query(`
        SELECT 
          id, 
          name, 
          email, 
          phone, 
          bio, 
          skills, 
          photo, 
          cv, 
          role,
          recruiterRole,
          company
        FROM users 
        WHERE id = @id
      `);

    const user = updatedUser.recordset[0];
    if (user.cv) {
      user.cv = {
        name: 'cv.pdf',
        data: user.cv
      };
    }

    // Renvoyer les champs directement à la racine
    res.json({ 
      success: true, 
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      bio: user.bio,
      skills: user.skills,
      photo: user.photo,
      cv: user.cv,
      role: user.role,
      recruiterRole: user.recruiterRole,
      company: user.company
    });
  } catch (err) {
    console.error('Erreur mise à jour profil:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur lors de la mise à jour du profil' });
  } finally {
    if (pool) pool.close();
  }
});
// Get candidate profile route
app.get('/api/profile', authenticateToken, async (req, res) => {
  let pool;
  try {
    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('id', sql.Int, req.user.userId)
      .query(`
        SELECT 
          u.id,
          u.name, 
          u.email, 
          u.phone, 
          u.bio, 
          u.skills, 
          u.photo, 
          u.cv,
          u.location,
          u.experience
        FROM users u 
        WHERE u.id = @id
      `);

    if (result.recordset.length === 0) {
      console.error('Aucun résultat trouvé pour ID:', req.user.userId);
      return res.status(404).json({ 
        success: false, 
        error: 'Utilisateur non trouvé',
        debug: { 
          userId: req.user.userId,
          tokenData: req.user
        }
      });
    }

    const profile = result.recordset[0];
    if (profile.cv) {
      profile.cv = {
        name: 'cv.pdf',
        data: profile.cv
      };
    }

    res.json({ 
      success: true, 
      profile,
      debug: { userId: req.user.userId }
    });
  } catch (err) {
    console.error('Erreur détaillée:', {
      message: err.message,
      stack: err.stack,
      userId: req.user?.userId
    });
    res.status(500).json({ 
      success: false, 
      error: 'Erreur serveur',
      details: err.message 
    });
  } finally {
    if (pool) pool.close();
  }
});
app.get('/api/candidates/:candidateId', authenticateToken, async (req, res) => {
  let pool;
  try {
    const candidateId = parseInt(req.params.candidateId, 10);
    if (isNaN(candidateId)) {
      return res.status(400).json({ success: false, error: 'ID candidat invalide' });
    }

    pool = await connectDB();
    const result = await pool.request()
      .input('candidateId', sql.Int, candidateId)
      .query(`
        SELECT 
          u.id, u.name AS candidateName, u.email, u.phone, u.bio, u.skills, u.photo, u.cv, u.location, u.experience
        FROM users u
        WHERE u.id = @candidateId AND u.role = 'candidat'
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ success: false, error: 'Candidat non trouvé' });
    }

    res.json({ success: true, candidate: result.recordset[0] });
  } catch (err) {
    console.error('Erreur récupération profil candidat:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur' });
  } finally {
    if (pool) pool.close();
  }
});
// Update candidate profile route
app.put('/api/profile', authenticateToken, async (req, res) => {
  let pool;
  try {
    const { name, email, phone, bio, skills, photo, cv, location, experience } = req.body;
    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    if (!name || !email) {
      return res.status(400).json({ success: false, error: 'Nom et email sont requis' });
    }

    const updateData = {
      name: name || null,
      email: email || null,
      phone: phone || null,
      bio: bio || null,
      skills: skills || null,
      photo: photo || null,
      cv: cv || null,
      location: location || null,
      experience: experience || null,
    };

    await pool.request()
      .input('id', sql.Int, req.user.userId)
      .input('name', sql.NVarChar(100), updateData.name)
      .input('email', sql.NVarChar(100), updateData.email)
      .input('phone', sql.NVarChar(50), updateData.phone)
      .input('bio', sql.NText, updateData.bio)
      .input('skills', sql.NVarChar(255), updateData.skills)
      .input('photo', sql.NText, updateData.photo)
      .input('cv', sql.NText, updateData.cv)
      .input('location', sql.NVarChar(100), updateData.location)
      .input('experience', sql.NVarChar(100), updateData.experience)
      .query(`
        UPDATE users 
        SET name = @name, email = @email, phone = @phone, bio = @bio, skills = @skills, 
            photo = @photo, cv = @cv, location = @location, experience = @experience
        WHERE id = @id
      `);

    const updatedUser = await pool.request()
      .input('id', sql.Int, req.user.userId)
      .query(`
        SELECT id, name, email, phone, bio, skills, photo, cv, role, location, experience 
        FROM users 
        WHERE id = @id
      `);

    const user = updatedUser.recordset[0];
    if (user.cv) {
      user.cv = {
        name: 'cv.pdf',
        data: user.cv
      };
    }

    res.json({ success: true, user });
  } catch (err) {
    console.error('Erreur mise à jour profil:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur lors de la mise à jour du profil' });
  } finally {
    if (pool) pool.close();
  }
});

// Posting jobs by a recruiter
app.post('/api/jobs', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès non autorisé' });
    }

    const { title, description, location, skills, type, salaryMin, salaryMax, experience, deadline } = req.body;

    if (!title || !description || !location) {
      return res.status(400).json({ success: false, error: 'Titre, description et localisation sont requis' });
    }
    if (deadline) {
      const selectedDate = new Date(deadline);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (selectedDate < today) {
        return res.status(400).json({ success: false, error: 'La date limite ne peut pas être dans le passé' });
      }
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('title', sql.NVarChar(255), title)
      .input('description', sql.NVarChar(sql.MAX), description)
      .input('location', sql.NVarChar(255), location)
      .input('skills', sql.NVarChar(255), skills || '')
      .input('type', sql.NVarChar(50), type || 'CDI')
      .input('salaryMin', sql.Int, salaryMin || null)
      .input('salaryMax', sql.Int, salaryMax || null)
      .input('experience', sql.NVarChar(100), experience || null)
      .input('deadline', sql.Date, deadline || null)
      .input('recruiterId', sql.Int, req.user.userId)
      .query(
        `INSERT INTO jobs (title, description, location, skills, type, salaryMin, salaryMax, experience, deadline, recruiterId, created_at) 
         OUTPUT INSERTED.id, INSERTED.title, INSERTED.description, INSERTED.location, INSERTED.skills, INSERTED.type, 
                INSERTED.salaryMin, INSERTED.salaryMax, INSERTED.experience, INSERTED.deadline, INSERTED.created_at
         VALUES (@title, @description, @location, @skills, @type, @salaryMin, @salaryMax, @experience, @deadline, @recruiterId, GETDATE())`
      );

    res.json({ success: true, job: result.recordset[0] });
  } catch (err) {
    console.error('Erreur création offre:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Update jobs by a recruiter
app.put('/api/jobs/:id', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès non autorisé' });
    }

    const { title, description, location, skills, type, salaryMin, salaryMax, experience, deadline } = req.body;

    if (!title || !description || !location) {
      return res.status(400).json({ success: false, error: 'Titre, description et localisation sont requis' });
    }

    const jobId = parseInt(req.params.id, 10);
    if (isNaN(jobId)) {
      return res.status(400).json({ success: false, error: 'ID de l\'offre invalide' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('id', sql.Int, jobId)
      .input('title', sql.NVarChar(255), title)
      .input('description', sql.NVarChar(sql.MAX), description)
      .input('location', sql.NVarChar(255), location)
      .input('skills', sql.NVarChar(255), skills || '')
      .input('type', sql.NVarChar(50), type || 'CDI')
      .input('salaryMin', sql.Int, salaryMin || null)
      .input('salaryMax', sql.Int, salaryMax || null)
      .input('experience', sql.NVarChar(100), experience || null)
      .input('deadline', sql.Date, deadline || null)
      .input('recruiterId', sql.Int, req.user.userId)
      .query(`
        UPDATE jobs 
        SET title = @title, description = @description, location = @location, skills = @skills, 
            type = @type, salaryMin = @salaryMin, salaryMax = @salaryMax, experience = @experience, deadline = @deadline
        OUTPUT INSERTED.id, INSERTED.title, INSERTED.description, INSERTED.location, INSERTED.skills, 
               INSERTED.type, INSERTED.salaryMin, INSERTED.salaryMax, INSERTED.experience, INSERTED.deadline, INSERTED.created_at
        WHERE id = @id AND recruiterId = @recruiterId
      `);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ success: false, error: 'Offre non trouvée ou non autorisée' });
    }

    res.json({ success: true, job: result.recordset[0] });
  } catch (err) {
    console.error('Erreur mise à jour offre:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Delete job route
app.delete('/api/jobs/:id', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès non autorisé' });
    }

    const jobId = parseInt(req.params.id, 10);
    if (isNaN(jobId)) {
      return res.status(400).json({ success: false, error: 'ID de l\'offre invalide' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const checkResult = await pool.request()
      .input('jobId', sql.Int, jobId)
      .input('recruiterId', sql.Int, req.user.userId)
      .query('SELECT id FROM jobs WHERE id = @jobId AND recruiterId = @recruiterId');

    if (checkResult.recordset.length === 0) {
      return res.status(404).json({ success: false, error: 'Offre non trouvée ou non autorisée' });
    }

    await pool.request()
      .input('jobId', sql.Int, jobId)
      .query('DELETE FROM jobs WHERE id = @jobId');

    res.status(204).send();
  } catch (err) {
    console.error('Erreur lors de la suppression de l’offre:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Get jobs for recruiter
app.get('/api/jobs', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      console.log('Unauthorized access attempt:', { user: req.user });
      return res.status(403).json({ success: false, error: 'Accès non autorisé' });
    }

    console.log('Fetching jobs for recruiter:', { userId: req.user.userId });

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const userCheck = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .query('SELECT id, email, role FROM users WHERE id = @userId');
    
    if (userCheck.recordset.length === 0) {
      console.error('Recruiter not found in database:', { userId: req.user.userId });
      return res.status(404).json({ success: false, error: 'Recruteur non trouvé dans la base de données' });
    }

    console.log('Recruiter verified:', userCheck.recordset[0]);

    const recruiterId = req.user.userId;

    const result = await pool.request()
      .input('recruiterId', sql.Int, recruiterId)
      .query(`
        SELECT id, title, description, location, skills, type, salaryMin, salaryMax, experience, deadline, created_at
        FROM jobs
        WHERE recruiterId = @recruiterId
        ORDER BY created_at DESC
      `);

    console.log('Jobs fetched:', { count: result.recordset.length, jobs: result.recordset });

    res.json({ success: true, jobs: result.recordset });
  } catch (err) {
    console.error('Erreur récupération des offres:', {
      message: err.message,
      stack: err.stack,
      userId: req.user?.userId,
    });
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) await pool.close();
  }
});

// Get job by ID route
app.get('/api/jobs/:id', authenticateToken, async (req, res) => {
  let pool;
  try {
    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('jobId', sql.Int, req.params.id)
      .query(`
        SELECT 
          j.id, 
          j.title, 
          j.description, 
          j.location, 
          j.skills, 
          j.type, 
          j.salaryMin, 
          j.salaryMax, 
          j.experience, 
          j.deadline, 
          j.created_at AS datePosted,
          u.name AS recruiterName,
          u.company
        FROM jobs j
        LEFT JOIN users u ON j.recruiterId = u.id
        WHERE j.id = @jobId
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ success: false, error: 'Offre non trouvée' });
    }

    const job = result.recordset[0];
    job.source = 'recruiter';
    job.industry = 'Non spécifié';
    job.summary = job.description || 'Aucune description disponible';

    res.json({ success: true, job });
  } catch (err) {
    console.error('Erreur récupération offre:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Update candidate profile route (specific)
app.put('/api/candidate/profile', authenticateToken, async (req, res) => {
  let pool;
  try {
    const { skills, location, experience } = req.body;
    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    await pool.request()
      .input('id', sql.Int, req.user.userId)
      .input('skills', sql.NVarChar(255), skills)
      .input('location', sql.NVarChar(100), location)
      .input('experience', sql.NVarChar(100), experience)
      .query('UPDATE users SET skills = @skills, location = @location, experience = @experience WHERE id = @id');

    const updatedUser = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .query('SELECT id, name, email, role, skills, location, experience FROM users WHERE id = @userId');

    res.json({ success: true, user: updatedUser.recordset[0] });
  } catch (err) {
    console.error('Erreur mise à jour profil :', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Apply for a job route
app.post('/api/apply-job/:jobId', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'candidat') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux candidats' });
    }

    const jobId = parseInt(req.params.jobId, 10);
    if (isNaN(jobId)) {
      return res.status(400).json({ success: false, error: 'ID de l\'offre invalide' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    // Vérifier si le candidat a déjà postulé
    const checkResult = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('jobId', sql.Int, jobId)
      .query('SELECT id FROM applications WHERE userId = @userId AND jobId = @jobId');

    if (checkResult.recordset.length > 0) {
      return res.status(400).json({ success: false, error: 'Vous avez déjà postulé à cette offre' });
    }

    const result = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('jobId', sql.Int, jobId)
      .query(`
        INSERT INTO applications (userId, jobId, status, created_at) 
        OUTPUT INSERTED.id, INSERTED.userId, INSERTED.jobId, INSERTED.status, INSERTED.created_at
        VALUES (@userId, @jobId, 'pending', GETDATE())
      `);

    res.json({ success: true, application: result.recordset[0] });
  } catch (err) {
    console.error('Erreur candidature :', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Cancel application route
app.delete('/api/cancel-application/:jobId', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'candidat') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux candidats' });
    }

    const jobId = parseInt(req.params.jobId, 10);
    if (isNaN(jobId)) {
      return res.status(400).json({ success: false, error: 'ID de l\'offre invalide' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('jobId', sql.Int, jobId)
      .query('DELETE FROM applications WHERE userId = @userId AND jobId = @jobId');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ success: false, error: 'Candidature non trouvée' });
    }

    res.json({ success: true, message: 'Candidature annulée avec succès' });
  } catch (err) {
    console.error('Erreur annulation candidature:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});
app.get('/api/recruiter/candidates', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux recruteurs' });
    }

    const { search, jobId } = req.query;
    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    let query = `
      SELECT DISTINCT 
        a.id AS applicationId,
        a.userId AS candidateId,
        a.jobId,
        u.name AS candidateName,
        u.email,
        a.created_at AS appliedAt,
        j.title AS jobTitle
      FROM applications a
      JOIN users u ON a.userId = u.id
      JOIN jobs j ON a.jobId = j.id
      WHERE j.recruiterId = @recruiterId
    `;
    const params = [
      { name: 'recruiterId', type: sql.Int, value: req.user.userId }
    ];

    if (jobId) {
      query += ' AND a.jobId = @jobId';
      params.push({ name: 'jobId', type: sql.Int, value: parseInt(jobId) });
    }

    if (search) {
      query += ' AND (u.name LIKE @search OR u.email LIKE @search)';
      params.push({ name: 'search', type: sql.NVarChar, value: `%${search}%` });
    }

    query += ' ORDER BY a.created_at DESC';

    const request = pool.request();
    params.forEach(param => {
      request.input(param.name, param.type, param.value);
    });

    const result = await request.query(query);
    res.json({ success: true, candidates: result.recordset });
  } catch (err) {
    console.error('Erreur récupération candidats:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) await pool.close();
  }
});
app.get('/api/candidate/dashboard', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (!['candidat', 'candidate'].includes(req.user.role)) {
      return res.status(403).json({ success: false, error: 'Accès réservé aux candidats' });
    }

    pool = await connectDB();
    if (!pool) {
      return res.status(500).json({ success: false, error: 'Impossible de se connecter à la base de données' });
    }

    const result = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .query('SELECT name, email, created_at, skills, location, experience FROM users WHERE id = @userId');
    if (result.recordset.length === 0) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }
    const user = result.recordset[0];

    const appliedJobs = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .query(`
        SELECT 
  j.id, 
  j.title, 
  j.location, 
  a.created_at AS applicationDate,
  a.status,
  CASE 
    WHEN f.id IS NOT NULL THEN 1 
    ELSE 0 
  END AS hasFeedback
FROM applications a 
JOIN jobs j ON a.jobId = j.id 
LEFT JOIN feedbacks f ON a.id = f.applicationId
WHERE a.userId = @userId
ORDER BY a.created_at DESC
      `);

    const savedJobs = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .query('SELECT j.id, j.title, j.location FROM saved_jobs s JOIN jobs j ON s.jobId = j.id WHERE s.userId = @userId');

    const suggestedJobs = await pool.request()
      .query(`
        SELECT TOP 5 
          j.id, 
          j.title, 
          j.location, 
          j.created_at AS datePosted,
          u.company
        FROM jobs j
        LEFT JOIN users u ON j.recruiterId = u.id
        ORDER BY j.created_at DESC
      `);

    res.json({
      success: true,
      user,
      appliedJobs: appliedJobs.recordset,
      savedJobs: savedJobs.recordset,
      suggestedJobs: suggestedJobs.recordset,
    });
  } catch (err) {
    console.error('Erreur dashboard candidat:', err);
    if (err.message.includes('login') || err.message.includes('token')) {
      return res.status(401).json({ success: false, error: 'Authentification échouée, veuillez vous reconnecter', route: req.path });
    }
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});
// Dashboard route
app.get('/api/dashboard', authenticateToken, async (req, res) => {
  let pool;
  try {
    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .query('SELECT name, email, created_at, role FROM users WHERE id = @userId');

    if (result.recordset.length === 0) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    const userData = result.recordset[0];
    res.json({
      success: true,
      user: {
        name: userData.name,
        email: userData.email,
        joined: userData.created_at,
        role: userData.role,
      },
    });
  } catch (err) {
    console.error('Erreur dashboard:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur' });
  } finally {
    if (pool) pool.close();
  }
});

// Get company reviews route
app.get('/api/company-reviews', authenticateToken, async (req, res) => {
  res.status(501).json({ success: false, error: 'Endpoint non implémenté après suppression du scraping' });
});

// Get recruiter application stats
app.get('/api/recruiter/application-stats', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (req.user.role !== 'recruteur') {
      return res.status(403).json({ success: false, error: 'Accès réservé aux recruteurs' });
    }

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .input('recruiterId', sql.Int, req.user.userId)
      .query(`
        SELECT 
          SUM(CASE WHEN a.status = 'accepted' THEN 1 ELSE 0 END) AS accepted,
          SUM(CASE WHEN a.status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END) AS rejected
        FROM applications a
        JOIN jobs j ON a.jobId = j.id
        WHERE j.recruiterId = @recruiterId
      `);

    const stats = result.recordset[0];
    res.json({
      success: true,
      stats: {
        accepted: stats.accepted || 0,
        pending: stats.pending || 0,
        rejected: stats.rejected || 0,
      },
    });
  } catch (err) {
    console.error('Erreur récupération stats:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) pool.close();
  }
});

// Get jobs for candidates
app.get('/api/recruiter-jobs', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (!['candidat', 'candidate'].includes(req.user.role)) {
      return res.status(403).json({ success: false, error: 'Accès réservé aux candidats' });
    }

    const limit = parseInt(req.query.limit) || 10;
    const offset = parseInt(req.query.offset) || 0;
    const sort = req.query.sort === 'desc' ? 'DESC' : 'ASC';

    pool = await connectDB();
    if (!pool) {
      throw new Error('Impossible de se connecter à la base de données');
    }

    const result = await pool.request()
      .query(`
        SELECT 
          j.id, 
          j.title, 
          j.description, 
          j.location, 
          j.skills, 
          j.type, 
          j.salaryMin, 
          j.salaryMax, 
          j.experience, 
          j.deadline, 
          j.created_at AS datePosted,
          u.name AS recruiterName,
          u.company
        FROM jobs j
        LEFT JOIN users u ON j.recruiterId = u.id
        ORDER BY j.created_at ${sort}
        OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY
      `);

    const totalResult = await pool.request()
      .query('SELECT COUNT(*) AS total FROM jobs');

    const total = totalResult.recordset[0].total;
    const hasMore = offset + limit < total;

    const jobs = result.recordset.map(job => ({
      ...job,
      source: 'recruiter',
      industry: 'Non spécifié',
      summary: job.description || 'Aucune description disponible',
    }));

    res.json({
      success: true,
      jobs,
      total,
      hasMore
    });
  } catch (err) {
    console.error('Erreur récupération des offres des recruteurs:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) await pool.close();
  }
});

// Delete candidate application
app.delete('/api/candidate/application/:id', authenticateToken, async (req, res) => {
  let pool;
  try {
    if (!['candidat', 'candidate'].includes(req.user.role)) {
      return res.status(403).json({ success: false, error: 'Accès réservé aux candidats' });
    }

    const jobId = parseInt(req.params.id);
    const candidateId = req.user.userId;

    pool = await connectDB();
    if (!pool) throw new Error('Impossible de se connecter à la base de données');

    const result = await pool.request()
      .input('jobId', sql.Int, jobId)
      .input('userId', sql.Int, candidateId)
      .query('DELETE FROM applications WHERE jobId = @jobId AND userId = @userId');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ success: false, error: 'Candidature non trouvée' });
    }

    res.json({ success: true, message: 'Candidature supprimée avec succès' });
  } catch (err) {
    console.error('Erreur lors de la suppression de la candidature:', err);
    res.status(500).json({ success: false, error: 'Erreur serveur', details: err.message });
  } finally {
    if (pool) await pool.close();
  }
});

const port = 5000;
app.listen(port, () => {
  console.log(`Serveur démarré sur le port ${port}`);
  connectDB().catch(err => console.error('Échec initial de la connexion à la base de données:', err));
});