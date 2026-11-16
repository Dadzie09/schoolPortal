const jwt = require('jsonwebtoken');
const db = require('../config/db');

// Checks that the request has a valid login token, and that the
// account (and its school) is still active. A disabled or deleted
// account loses access straight away.
async function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (!token) {
        return res.status(401).json({ message: 'Please sign in.' });
    }

    let payload;

    try {
        payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
    }

    try {
        let rows;

        if (payload.role === 'parent') {
            [rows] = await db.query(
                `SELECT p.status, s.status AS school_status
                 FROM parent_accounts p
                 JOIN schools s ON s.school_id = p.school_id
                 WHERE p.parent_id = ? AND p.school_id = ?`,
                [payload.parentId, payload.schoolId]
            );
        } else if (payload.role === 'platform_admin') {
            [rows] = await db.query(
                `SELECT status, 'active' AS school_status
                 FROM platform_admins
                 WHERE platform_admin_id = ?`,
                [payload.adminId]
            );
        } else {
            [rows] = await db.query(
                `SELECT u.status, u.role, s.status AS school_status
                 FROM users u
                 JOIN schools s ON s.school_id = u.school_id
                 WHERE u.user_id = ? AND u.school_id = ?`,
                [payload.userId, payload.schoolId]
            );
        }

        const account = rows[0];

        if (!account || account.status !== 'active' || account.school_status !== 'active') {
            return res.status(401).json({ message: 'This account is no longer active.' });
        }

        // Use the role stored in the database, not the one in the token
        if (payload.role !== 'parent' && payload.role !== 'platform_admin') {
            payload.role = account.role;
        }

        req.user = payload;
        next();

    } catch (error) {
        console.error('Auth check error:', error.message);
        res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
}

// Checks that the signed in person has one of the allowed roles
function requireRole(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ message: 'You are not allowed to do this.' });
        }
        next();
    };
}

module.exports = { requireAuth, requireRole };