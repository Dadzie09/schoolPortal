require('dotenv').config();
const path = require('path');
const classRoutes = require('./routes/classes');
const subjectRoutes = require('./routes/subjects');
const termRoutes = require('./routes/terms');
const gradingRoutes = require('./routes/grading');
const teacherRoutes = require('./routes/teachers');
const studentRoutes = require('./routes/students');
const parentRoutes = require('./routes/parents');
const scoreRoutes = require('./routes/scores');
const noticeRoutes = require('./routes/notices');
const resultRoutes = require('./routes/results');
const feeRoutes = require('./routes/fees');
const policyRoutes = require('./routes/policies');
const parentPortalRoutes = require('./routes/parentPortal');
const ownerRoutes = require('./routes/owner');
const attendanceRoutes = require('./routes/attendance');
const classroomRoutes = require('./classroom/routes');
const express = require('express');
const cors = require('cors');
const db = require('./config/db');
const initDb = require('./config/initDb');
const authRoutes = require('./routes/auth');

const app = express();
const PORT = process.env.PORT || 3000;
const rootDir = path.join(__dirname, '..');

app.use(express.json({ limit: '512kb' }));
app.use(cors());

// Never cache API responses in the browser
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    next();
});

// STATIC FRONTEND ASSETS
app.use('/js', express.static(path.join(rootDir, 'js')));
app.use('/icons', express.static(path.join(rootDir, 'icons')));
app.get('/output.css', (req, res) => {
    res.sendFile(path.join(rootDir, 'output.css'));
});

// HOME
app.get('/', (req, res) => {
    res.sendFile(path.join(rootDir, 'index.html'));
});
app.get('/index.html', (req, res) => {
    res.sendFile(path.join(rootDir, 'index.html'));
});


// TEST MYSQL CONNECTION
app.get('/db-test', async (req, res) => {
    try {
        await db.query('SELECT 1');

        res.send('MySQL database connected successfully!');
    } catch (error) {
        console.error('Database connection error:', error.message);

        res.status(500).send('Database connection failed.');
    }
});


// SCHOOL LOOKUP
app.get('/api/schools/lookup', async (req, res) => {

    console.log('SCHOOL LOOKUP REQUEST RECEIVED');

    const school = req.query.school;

    if (!school) {
        return res.status(400).json({
            message: 'Enter a school code or school link.'
        });
    }

    try {

        const [schools] = await db.query(
            `SELECT school_id, school_name, school_slug, badge_url
             FROM schools
             WHERE school_slug = ?
             LIMIT 1`,
            [school]
        );

        if (schools.length === 0) {
            return res.status(404).json({
                message: 'School not found. Check your school code.'
            });
        }

        res.json({
            school: schools[0]
        });

    } catch (error) {

        console.error('School lookup error:', error.message);

        res.status(500).json({
            message: 'Unable to find the school. Please try again.'
        });

    }

});


// LOGIN ROUTES
app.use('/api/auth', authRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/terms', termRoutes);
app.use('/api/grading', gradingRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/parents', parentRoutes);
app.use('/api/scores', scoreRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/results', resultRoutes);
app.use('/api/fees', feeRoutes);
app.use('/api/policies', policyRoutes);
app.use('/api/parent', parentPortalRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/classroom', classroomRoutes);

console.log('RUNNING FILE:', __filename);
console.log('SCHOOL LOOKUP ROUTE REGISTERED');

// INITIALIZE DB SCHEMA & START SERVER
initDb()
    .then(() => {
        console.log('Database tables verified.');
    })
    .catch((err) => {
        console.error('Database initialization warning:', err.message);
    })
    .finally(() => {
        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
        });
    });