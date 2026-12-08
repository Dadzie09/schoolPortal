const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit'); 
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const loginLimiter = rateLimit({ 
    windowMs: 15 * 60 * 1000, 
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many sign-in attempts. Please wait a few minutes and try again.' }
});

router.use(['/staff-login', '/parent-login'], loginLimiter);

const MAX_ATTEMPTS = 5;
const HOLD_STEPS_MINUTES = {
    3: { minutes: 2, label: '2 minutes' },
    4: { minutes: 15, label: '15 minutes' },
    5: { minutes: 480, label: '8 hours' }
};

// Checks whether a school still needs to accept the latest terms of use.
// Returns { version, text } when acceptance is needed, or null when up to date.
async function pendingTerms(schoolId) {
    const [latest] = await db.query(
        `SELECT terms_version, terms_text
         FROM platform_settings
         ORDER BY setting_id DESC LIMIT 1`
    );

    if (latest.length === 0) {
        return null;
    }

    const [accepted] = await db.query(
        `SELECT acceptance_id
         FROM terms_acceptances
         WHERE school_id = ? AND terms_version = ?
         LIMIT 1`,
        [schoolId, latest[0].terms_version]
    );

    if (accepted.length > 0) {
        return null;
    }

    return {
        version: latest[0].terms_version,
        text: latest[0].terms_text
    };
}

// Checks a password or PIN and handles the lockout.
// Returns true when the sign in is allowed.
async function checkAccount(res, account, secret, table, idColumn, wrongMessage) {

    // No such account, or a parent who has no PIN yet
    if (!account || !account.hash) {
        res.status(401).json({ message: wrongMessage });
        return false;
    }

    if (account.school_status !== 'active' || account.status !== 'active') {
        res.status(403).json({ message: 'This account is not active. Contact your school.' });
        return false;
    }

    if (account.is_locked) {
        res.status(429).json({ message: 'This account is temporarily locked due to too many wrong tries. Please wait before trying again.' });
        return false;
    }

    const ok = await bcrypt.compare(secret, account.hash);

    if (!ok) {

        await db.query(
            `UPDATE ${table} SET failed_attempts = failed_attempts + 1 WHERE ${idColumn} = ?`,
            [account.id]
        );
        const [[row]] = await db.query(
            `SELECT failed_attempts FROM ${table} WHERE ${idColumn} = ?`,
            [account.id]
        );
        const attempts = row.failed_attempts;
        const hold = HOLD_STEPS_MINUTES[attempts];

        if (attempts >= MAX_ATTEMPTS) {
            const finalHold = HOLD_STEPS_MINUTES[MAX_ATTEMPTS];
            await db.query(
                `UPDATE ${table} SET failed_attempts = 0,
                locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE)
                WHERE ${idColumn} = ?`,
                [finalHold.minutes, account.id]
            );
            res.status(429).json({
                message: 'Too many wrong tries. Account locked for ' + finalHold.label + '.'
            });
            return false;
        }

        if (hold) {
            await db.query(
                `UPDATE ${table} SET failed_attempts = ?,
                 locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE)
                 WHERE ${idColumn} = ?`,
                [attempts, hold.minutes, account.id]
            );
            res.status(429).json({
                message: 'Too many wrong tries. Wait ' + hold.label + ' before trying again.'
            });
            return false;
        }
        

        res.status(401).json({ message: wrongMessage });
        return false;
    }

    await db.query(
        `UPDATE ${table} SET failed_attempts = 0, locked_until = NULL WHERE ${idColumn} = ?`,
        [account.id]
    );

    return true;
}


// STAFF LOGIN (school admins, teachers, and platform owner)
router.post('/staff-login', async (req, res) => {
    const school = typeof req.body.school === 'string' ? req.body.school.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
        return res.status(400).json({ message: 'Enter your email and password.' });
    }

    try {
        // 1. If a school link is present, check school staff first
        if (school) {
            const [rows] = await db.query(
                `SELECT u.user_id AS id, u.school_id, u.full_name, u.password_hash AS hash,
                        u.role, u.status, u.failed_attempts,
                        (u.locked_until IS NOT NULL AND u.locked_until > NOW()) AS is_locked,
                        s.status AS school_status, s.school_name, s.school_slug, s.badge_url, s.classroom_enabled, s.classroom_enabled, s.school_name, s.school_slug, s.badge_url
                 FROM users u
                 JOIN schools s ON s.school_id = u.school_id
                 WHERE s.school_slug = ? AND u.email = ?`,
                [school, email]
            );

            const user = rows[0];

            if (user) {
                const allowed = await checkAccount(
                    res, user, password, 'users', 'user_id', 'Wrong email or password.'
                );

                if (!allowed) {
                    return;
                }

                const token = jwt.sign(
                    { userId: user.id, schoolId: user.school_id, role: user.role },
                    process.env.JWT_SECRET,
                    { expiresIn: '8h' }
                );

                const terms = user.role === 'school_admin'
                    ? await pendingTerms(user.school_id)
                    : null;

                return res.json({
                    token,
                    user: { name: user.full_name, role: user.role },
                    school: { school_name: user.school_name, school_slug: user.school_slug, badge_url: user.badge_url || null, classroom_enabled: user.classroom_enabled === 1 },
                    terms
                });
            }
        }

        // 2. Otherwise check if this email belongs to a platform owner
        const [admins] = await db.query(
            `SELECT platform_admin_id AS id, full_name, password_hash AS hash,
                    status, failed_attempts,
                    (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked,
                    'active' AS school_status
             FROM platform_admins
             WHERE email = ?`,
            [email]
        );

        const admin = admins[0];

        if (!admin && !school) {
            return res.status(400).json({
                message: 'Please open your school\'s link to sign in.'
            });
        }

        const allowed = await checkAccount(
            res, admin, password, 'platform_admins', 'platform_admin_id', 'Wrong email or password.'
        );

        if (!allowed) {
            return;
        }

        const token = jwt.sign(
            { adminId: admin.id, role: 'platform_admin' },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.json({
            token,
            user: { name: admin.full_name, role: 'platform_admin' },
            school: null,
            terms: null
        });

    } catch (error) {
        console.error('Staff login error:', error.message);
        res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
});


// PARENT LOGIN (phone number and PIN)
router.post('/parent-login', async (req, res) => {
    const { school, phone, pin } = req.body;

    if (typeof school !== 'string' || typeof phone !== 'string' || typeof pin !== 'string' || !school || !phone || !pin) {
        return res.status(400).json({ message: 'Enter your phone number and PIN.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT p.parent_id AS id, p.school_id, p.parent_name, p.pin_hash AS hash,
                    p.status, p.failed_attempts,
                    (p.locked_until IS NOT NULL AND p.locked_until > NOW()) AS is_locked,
                    s.status AS school_status, s.school_name, s.school_slug, s.badge_url, s.classroom_enabled
             FROM parent_accounts p
             JOIN schools s ON s.school_id = p.school_id
             WHERE s.school_slug = ? AND p.phone = ?`,
            [school, phone]
        );

        const parent = rows[0];

        const allowed = await checkAccount(
            res, parent, pin, 'parent_accounts', 'parent_id', 'Wrong phone number or PIN.'
        );

        if (!allowed) {
            return;
        }

        const token = jwt.sign(
            { parentId: parent.id, schoolId: parent.school_id, role: 'parent' },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.json({
            token,
            user: { name: parent.parent_name, role: 'parent' },
            school: { school_name: parent.school_name, school_slug: parent.school_slug, badge_url: parent.badge_url || null, classroom_enabled: parent.classroom_enabled === 1 }
        });

    } catch (error) {
        console.error('Parent login error:', error.message);
        res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
});


// WHO AM I? (used when the page is refreshed)
router.get('/me', requireAuth, async (req, res) => {
    try {
        if (req.user.role === 'platform_admin') {
            const [rows] = await db.query(
                `SELECT full_name AS name, status
                 FROM platform_admins
                 WHERE platform_admin_id = ?`,
                [req.user.adminId]
            );

            const admin = rows[0];

            if (!admin || admin.status !== 'active') {
                return res.status(401).json({ message: 'This account is no longer active.' });
            }

            return res.json({
                user: { name: admin.name, role: 'platform_admin' },
                school: null,
                terms: null
            });
        }

        let rows;

        if (req.user.role === 'parent') {
            [rows] = await db.query(
                `SELECT p.parent_name AS name, p.status,
                        s.school_name, s.school_slug, s.badge_url, s.classroom_enabled, s.status AS school_status
                 FROM parent_accounts p
                 JOIN schools s ON s.school_id = p.school_id
                 WHERE p.parent_id = ? AND p.school_id = ?`,
                [req.user.parentId, req.user.schoolId]
            );
        } else {
            [rows] = await db.query(
                `SELECT u.full_name AS name, u.status,
                        s.school_name, s.school_slug, s.badge_url, s.classroom_enabled, s.status AS school_status
                 FROM users u
                 JOIN schools s ON s.school_id = u.school_id
                 WHERE u.user_id = ? AND u.school_id = ?`,
                [req.user.userId, req.user.schoolId]
            );
        }

        const account = rows[0];

        if (!account || account.status !== 'active' || account.school_status !== 'active') {
            return res.status(401).json({ message: 'This account is no longer active.' });
        }

        const terms = req.user.role === 'school_admin'
            ? await pendingTerms(req.user.schoolId)
            : null;

        res.json({
            user: { name: account.name, role: req.user.role },
            school: { school_name: account.school_name, school_slug: account.school_slug, badge_url: account.badge_url || null, classroom_enabled: account.classroom_enabled === 1 },
            terms
        });

    } catch (error) {
        console.error('Me error:', error.message);
        res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
});


// ACCEPT THE LATEST TERMS OF USE ON BEHALF OF THE SCHOOL (school admins only)
router.post('/accept-terms', requireAuth, requireRole('school_admin'), async (req, res) => {
    try {
        const [latest] = await db.query(
            `SELECT terms_version
             FROM platform_settings
             ORDER BY setting_id DESC LIMIT 1`
        );

        if (latest.length === 0) {
            return res.json({ message: 'Accepted.' });
        }

        const version = latest[0].terms_version;

        await db.query(
            `INSERT INTO terms_acceptances (school_id, accepted_by, terms_version)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE
                accepted_by = VALUES(accepted_by),
                accepted_at = CURRENT_TIMESTAMP`,
            [req.user.schoolId, req.user.userId, version]
        );

        res.json({ message: 'Accepted.', version });

    } catch (error) {
        console.error('Accept terms error:', error.message);
        res.status(500).json({ message: 'Could not record acceptance. Please try again.' });
    }
});


// CHANGE MY OWN PASSWORD (staff / platform owner) OR PIN (parents)
router.post('/change-secret', requireAuth, async (req, res) => {
    const { current, next } = req.body;

    if (typeof current !== 'string' || typeof next !== 'string' || !current || !next) {
        return res.status(400).json({ message: 'Fill in all the boxes.' });
    }

    const isParent = req.user.role === 'parent';
    const isOwner = req.user.role === 'platform_admin';

    if (isParent) {
        if (!/^\d{6,8}$/.test(next)) {
            return res.status(400).json({ message: 'The new PIN must be 6 to 8 digits, with numbers only.' });
        }
    } else {
        if (next.length < 8) {
            return res.status(400).json({ message: 'The new password must be at least 8 characters.' });
        }

        if (next.length > 72) {
            return res.status(400).json({ message: 'The new password is too long (72 characters at most).' });
        }
    }

    if (next === current) {
        return res.status(400).json({ message: 'The new one must be different from the current one.' });
    }

    try {
        let rows;
        let table;
        let idColumn;

        if (isParent) {
            table = 'parent_accounts';
            idColumn = 'parent_id';
            [rows] = await db.query(
                `SELECT p.parent_id AS id, p.pin_hash AS hash, p.status, p.failed_attempts,
                        (p.locked_until IS NOT NULL AND p.locked_until > NOW()) AS is_locked,
                        s.status AS school_status, s.school_name, s.school_slug, s.badge_url, s.classroom_enabled, s.classroom_enabled
                 FROM parent_accounts p
                 JOIN schools s ON s.school_id = p.school_id
                 WHERE p.parent_id = ? AND p.school_id = ?`,
                [req.user.parentId, req.user.schoolId]
            );
        } else if (isOwner) {
            table = 'platform_admins';
            idColumn = 'platform_admin_id';
            [rows] = await db.query(
                `SELECT platform_admin_id AS id, password_hash AS hash, status, failed_attempts,
                        (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked,
                        'active' AS school_status
                 FROM platform_admins
                 WHERE platform_admin_id = ?`,
                [req.user.adminId]
            );
        } else {
            table = 'users';
            idColumn = 'user_id';
            [rows] = await db.query(
                `SELECT u.user_id AS id, u.password_hash AS hash, u.status, u.failed_attempts,
                        (u.locked_until IS NOT NULL AND u.locked_until > NOW()) AS is_locked,
                        s.status AS school_status, s.school_name, s.school_slug, s.badge_url, s.classroom_enabled, s.classroom_enabled
                 FROM users u
                 JOIN schools s ON s.school_id = u.school_id
                 WHERE u.user_id = ? AND u.school_id = ?`,
                [req.user.userId, req.user.schoolId]
            );
        }

        // Checks the current PIN or password. Wrong tries count towards the lockout.
        const allowed = await checkAccount(
            res,
            rows[0],
            current,
            table,
            idColumn,
            isParent ? 'Your current PIN is wrong.' : 'Your current password is wrong.'
        );

        if (!allowed) {
            return;
        }

        const newHash = await bcrypt.hash(next, 10);

        if (isParent) {
            await db.query(
                'UPDATE parent_accounts SET pin_hash = ? WHERE parent_id = ? AND school_id = ?',
                [newHash, req.user.parentId, req.user.schoolId]
            );
        } else if (isOwner) {
            await db.query(
                'UPDATE platform_admins SET password_hash = ? WHERE platform_admin_id = ?',
                [newHash, req.user.adminId]
            );
        } else {
            await db.query(
                'UPDATE users SET password_hash = ? WHERE user_id = ? AND school_id = ?',
                [newHash, req.user.userId, req.user.schoolId]
            );
        }

        res.json({ message: 'Changed.' });

    } catch (error) {
        console.error('Change secret error:', error.message);
        res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
});


// SETUP CHECKLIST STATUS FOR THE "START HERE" TAB
router.get('/setup-status', requireAuth, requireRole('school_admin'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;

        const [[counts]] = await db.query(
            `SELECT
                (SELECT COUNT(*) FROM classes WHERE school_id = ?) AS classes,
                (SELECT COUNT(*) FROM class_subjects WHERE school_id = ?) AS classSubjects,
                (SELECT COUNT(*) FROM terms WHERE school_id = ? AND is_current = 1) AS currentTerms,
                (SELECT COUNT(*) FROM grading_settings WHERE school_id = ?) AS grading,
                (SELECT COUNT(*) FROM teacher_assignments WHERE school_id = ?) AS teachers,
                (SELECT COUNT(*) FROM students WHERE school_id = ? AND status = 'active') AS students,
                (SELECT COUNT(*) FROM parent_accounts WHERE school_id = ? AND pin_hash IS NOT NULL) AS parentsWithPin,
                (SELECT COUNT(*) FROM parent_accounts p
                  WHERE p.school_id = ? AND p.pin_hash IS NULL
                    AND EXISTS (SELECT 1 FROM students st WHERE st.parent_id = p.parent_id AND st.school_id = p.school_id AND st.status = 'active')
                ) AS parentsMissingPin,
                (SELECT COUNT(*) FROM school_fees sf
                  JOIN terms t ON t.term_id = sf.term_id AND t.school_id = sf.school_id
                  WHERE sf.school_id = ? AND t.is_current = 1 AND sf.fee_amount > 0
                ) AS currentTermFees`,
            [
                schoolId, schoolId, schoolId, schoolId,
                schoolId, schoolId, schoolId, schoolId, schoolId
            ]
        );

        res.json({
            steps: {
                classes: Number(counts.classes) > 0,
                subjects: Number(counts.classSubjects) > 0,
                terms: Number(counts.currentTerms) > 0,
                grading: Number(counts.grading) > 0,
                teachers: Number(counts.teachers) > 0,
                students: Number(counts.students) > 0,
                parents: Number(counts.students) > 0 && Number(counts.parentsWithPin) > 0 && Number(counts.parentsMissingPin) === 0,
                fees: Number(counts.currentTermFees) > 0
            }
        });

    } catch (error) {
        console.error('Setup status error:', error.message);
        res.status(500).json({ message: 'Could not load setup progress.' });
    }
});


// LIST SCHOOL ADMINISTRATORS (Account tab)
router.get('/admins', requireAuth, requireRole('school_admin'), async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT user_id, full_name, email, status
             FROM users
             WHERE school_id = ? AND role = 'school_admin'
             ORDER BY user_id ASC`,
            [req.user.schoolId]
        );

        res.json({
            admins: rows.map((a) => ({
                user_id: a.user_id,
                full_name: a.full_name,
                email: a.email,
                status: a.status,
                isMe: a.user_id === req.user.userId
            }))
        });

    } catch (error) {
        console.error('List admins error:', error.message);
        res.status(500).json({ message: 'Could not load administrators.' });
    }
});


// ADD A SCHOOL ADMINISTRATOR
router.post('/admins', requireAuth, requireRole('school_admin'), async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!name || name.length > 150) {
        return res.status(400).json({ message: 'Enter the administrator\'s full name.' });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
        return res.status(400).json({ message: 'Enter a valid email address.' });
    }

    if (password.length < 8 || password.length > 72) {
        return res.status(400).json({ message: 'The temporary password must be 8 to 72 characters.' });
    }

    try {
        const hash = await bcrypt.hash(password, 10);

        const [result] = await db.query(
            `INSERT INTO users (school_id, full_name, email, password_hash, role)
             VALUES (?, ?, ?, ?, 'school_admin')`,
            [req.user.schoolId, name, email, hash]
        );

        res.status(201).json({
            admin: { user_id: result.insertId, full_name: name, email }
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Someone at this school already uses that email.' });
        }

        console.error('Create admin error:', error.message);
        res.status(500).json({ message: 'Could not add the administrator.' });
    }
});


// DEACTIVATE OR REACTIVATE A SCHOOL ADMINISTRATOR
router.patch('/admins/:id/status', requireAuth, requireRole('school_admin'), async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body.status;

    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid administrator.' });
    }

    if (id === req.user.userId) {
        return res.status(400).json({ message: 'You cannot deactivate your own account.' });
    }

    if (status !== 'active' && status !== 'disabled') {
        return res.status(400).json({ message: 'Invalid status.' });
    }

    try {
        const [found] = await db.query(
            `SELECT user_id FROM users
             WHERE user_id = ? AND school_id = ? AND role = 'school_admin'`,
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Administrator not found.' });
        }

        await db.query(
            'UPDATE users SET status = ? WHERE user_id = ? AND school_id = ?',
            [status, id, req.user.schoolId]
        );

        res.json({ message: 'Administrator updated.' });

    } catch (error) {
        console.error('Admin status error:', error.message);
        res.status(500).json({ message: 'Could not update the administrator.' });
    }
});


// DELETE A SCHOOL ADMINISTRATOR
router.delete('/admins/:id', requireAuth, requireRole('school_admin'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid administrator.' });
    }

    if (id === req.user.userId) {
        return res.status(400).json({ message: 'You cannot delete your own account.' });
    }

    try {
        const [result] = await db.query(
            `DELETE FROM users
             WHERE user_id = ? AND school_id = ? AND role = 'school_admin'`,
            [id, req.user.schoolId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Administrator not found.' });
        }

        res.json({ message: 'Administrator deleted.' });

    } catch (error) {
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                message: 'This administrator has recorded payments, results or other records, so they cannot be deleted. Deactivate them instead.'
            });
        }

        console.error('Delete admin error:', error.message);
        res.status(500).json({ message: 'Could not delete the administrator.' });
    }
});


// UPDATE OR RESET THE SCHOOL BADGE (school admins only)
router.put('/school-badge', requireAuth, requireRole('school_admin'), async (req, res) => {
    const badgeUrl = typeof req.body.badgeUrl === 'string' ? req.body.badgeUrl.trim() : '';

    if (!badgeUrl) {
        try {
            await db.query('UPDATE schools SET badge_url = NULL WHERE school_id = ?', [req.user.schoolId]);
            return res.json({ message: 'School badge reset to default.', badge_url: null });
        } catch (error) {
            console.error('Reset badge error:', error.message);
            return res.status(500).json({ message: 'Could not reset the school badge.' });
        }
    }

    const isDataImage = /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(badgeUrl);
    const isHttpsUrl = /^https:\/\/.+/i.test(badgeUrl);

    if (!isDataImage && !isHttpsUrl) {
        return res.status(400).json({ message: 'Choose a valid image file (PNG, JPG, or WebP).' });
    }

    if (badgeUrl.length > 350000) {
        return res.status(400).json({ message: 'The badge image is too large. Please choose a smaller image.' });
    }

    try {
        await db.query(
            'UPDATE schools SET badge_url = ? WHERE school_id = ?',
            [badgeUrl, req.user.schoolId]
        );
        res.json({ message: 'School badge updated.', badge_url: badgeUrl });
    } catch (error) {
        console.error('Update badge error:', error.message);
        res.status(500).json({ message: 'Could not save the school badge.' });
    }
});

module.exports = router;