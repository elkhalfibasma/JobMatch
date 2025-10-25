# 🔍 JobMatch - Modern Recruitment Platform

> Connecting top talent with great opportunities through an intuitive and efficient job matching system.

## 📑 Table of Contents
- [Overview](#-overview)
- [Key Features](#-key-features)
- [Project Structure](#-project-structure)
- [Installation](#-installation)
- [Usage Guide](#-usage-guide)
- [Technologies Used](#-technologies-used)
- [Security](#-security)
- [API Endpoints](#-api-endpoints)
- [License](#-license)
- [Contributing](#-contributing)

## 🌟 Overview

JobMatch is a comprehensive recruitment platform designed to streamline the hiring process by connecting job seekers with potential employers. The platform offers a seamless experience for both candidates looking for their next opportunity and recruiters searching for top talent.

## ✨ Key Features

### For Job Seekers
- **User Profiles** - Create and manage professional profiles
- **Job Search** - Advanced search with filters
- **Application Tracking** - Monitor application status
- **Resume Builder** - Create and update professional resumes
- **Job Alerts** - Get notified about new opportunities

### For Recruiters
- **Job Postings** - Create and manage job listings
- **Candidate Search** - Find and filter potential candidates
- **Application Management** - Review and process applications
- **Dashboard** - Track recruitment metrics
- **Communication** - Direct messaging with candidates

## 📁 Project Structure

```
jobmatch/
├── public/                 # Static files
│   ├── index.html          # Main HTML template
│   └── assets/             # Images, fonts, etc.
│
├── src/                    # Frontend source code
│   ├── assets/             # Static assets
│   ├── components/         # Reusable UI components
│   │   ├── common/         # Common components
│   │   ├── candidate/      # Candidate-specific components
│   │   └── recruiter/      # Recruiter-specific components
│   │
│   ├── context/            # React context providers
│   ├── pages/              # Page components
│   │   ├── auth/           # Authentication pages
│   │   ├── candidate/      # Candidate dashboard
│   │   ├── recruiter/      # Recruiter dashboard
│   │   └── public/         # Public pages
│   │
│   ├── services/           # API services
│   ├── utils/              # Utility functions
│   ├── App.js              # Main App component
│   └── index.js            # Entry point
│
├── server/                 # Backend server
│   ├── config/             # Configuration files
│   ├── controllers/        # Route controllers
│   ├── middleware/         # Express middleware
│   ├── models/             # Database models
│   ├── routes/             # API routes
│   ├── utils/              # Utility functions
│   ├── .env                # Environment variables
│   └── index.js            # Server entry point
│
├── .gitignore
├── package.json
└── README.md
```

## 🛠️ Installation

### Prerequisites
- Node.js (v14+)
- SQL Server (2019+)
- npm (v6+) or yarn

### Backend Setup

1. Navigate to the server directory:
   ```bash
   cd server
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables:
   Create a `.env` file in the `server` directory with:
   ```env
   DB_SERVER=localhost\SQLEXPRESS
   DB_NAME=JobMatch
   DB_USER=sa
   DB_PASSWORD=your_secure_password
   JWT_SECRET=your_jwt_secret_key
   PORT=5000
   NODE_ENV=development
   ```

4. Start the server:
   ```bash
   npm start
   ```
   Server will run on `http://localhost:5000`

### Frontend Setup

1. Return to the project root:
   ```bash
   cd ..
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm start
   ```
   Application will be available at `http://localhost:3000`

## 🚀 Usage Guide

### User Roles

1. **Job Seeker**
   - Register/Login
   - Complete profile
   - Browse and apply for jobs
   - Track applications

2. **Recruiter**
   - Register/Login (requires approval)
   - Post job listings
   - Review applications
   - Search candidates
   - Manage interviews

### Default Test Accounts

**Job Seeker:**
- Email: candidate@example.com
- Password: Test@123

**Recruiter:**
- Email: recruiter@example.com
- Password: Test@123

## 💻 Technologies Used

### Frontend
- React.js 18+
- React Router v6
- Axios for API calls
- Context API for state management
- TailwindCSS for styling
- React Hook Form for forms
- React Icons

### Backend
- Node.js & Express
- SQL Server with Tedious
- JSON Web Tokens (JWT)
- Bcrypt for password hashing
- CORS for cross-origin requests
- Dotenv for environment variables

## 🔒 Security

- **Authentication**: JWT-based authentication
- **Password Security**: Bcrypt hashing with salt
- **Input Validation**: Server-side validation
- **CORS**: Configured for secure cross-origin requests
- **Helmet**: Security headers
- **Rate Limiting**: Protection against brute force attacks

## 🌐 API Endpoints

### Authentication
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get current user

### Job Seeker
- `GET /api/jobs` - List all jobs
- `GET /api/jobs/:id` - Get job details
- `POST /api/applications` - Apply for a job
- `GET /api/applications` - View my applications

### Recruiter
- `POST /api/jobs` - Create job listing
- `GET /api/recruiter/jobs` - View my job listings
- `GET /api/applications/job/:jobId` - View applications for a job
- `PUT /api/applications/:id/status` - Update application status

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🤝 Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📞 Contact

For any questions or feedback, please open an issue on GitHub.

---

Built with ❤️ by [Your Name]
