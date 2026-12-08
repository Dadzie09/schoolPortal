const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../config/db');
const defaultTerms = require('../termsDefault');
const { requireAuth, requireRole } = require('../middleware/auth');
const r2 = require('../classroom/r2');

const router = express.Router();

//the platform owner only
router.use(requireAuth);
router.use(requireRole('platform_admin'));

// Letters, numbers and hyphens, 3 to 50 characters, not starting or ending with a hyphen
const SLUG = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;


// LIST ALL SCHOOLS
router.get('/schools', async (req, res) => {
    try {
        const [schools] = await db.query(
            `SELECT s.school_id, s.school_name, s.school_slug, s.status, s.classroom_enabled, s.created_at,
                    (SELECT u.email FROM users u
                      WHERE u.school_id = s.school_id AND u.role = 'school_admin'
                      ORDER BY u.user_id ASC LIMIT 1) AS admin_email,
                    (SELECT u.full_name FROM users u
                      WHERE u.school_id = s.school_id AND u.role = 'school_admin'
                      ORDER BY u.user_id ASC LIMIT 1) AS admin_name,
                    (SELECT COUNT(*) FROM users u
                      WHERE u.school_id = s.school_id AND u.role = 'school_admin') AS admins,
                    (SELECT COUNT(*) FROM users u
                      WHERE u.school_id = s.school_id AND u.role = 'teacher') AS teachers,
                    (SELECT COUNT(*) FROM students st
                      WHERE st.school_id = s.school_id AND st.status = 'active') AS students,
                    (SELECT ta.terms_version FROM terms_acceptances ta
                      WHERE ta.school_id = s.school_id
                      ORDER BY ta.acceptance_id DESC LIMIT 1) AS accepted_version,
                    (SELECT ta.accepted_at FROM terms_acceptances ta
                      WHERE ta.school_id = s.school_id
                      ORDER BY ta.acceptance_id DESC LIMIT 1) AS accepted_at,
                    (SELECT u.full_name FROM terms_acceptances ta
                      JOIN users u ON u.user_id = ta.accepted_by AND u.school_id = ta.school_id
                      WHERE ta.school_id = s.school_id
                      ORDER BY ta.acceptance_id DESC LIMIT 1) AS accepted_by_name
             FROM schools s
             ORDER BY s.created_at DESC, s.school_id DESC`
        );

        const [latest] = await db.query(
            'SELECT terms_version FROM platform_settings ORDER BY setting_id DESC LIMIT 1'
        );

        res.json({
            latestVersion: latest.length > 0 ? latest[0].terms_version : null,
            schools: schools.map((s) => ({
                school_id: s.school_id,
                school_name: s.school_name,
                school_slug: s.school_slug,
                status: s.status,
                classroom_enabled: s.classroom_enabled === 1,
                created_at: s.created_at,
                admin_email: s.admin_email,
                admin_name: s.admin_name,
                admins: Number(s.admins),
                teachers: Number(s.teachers),
                students: Number(s.students),
                accepted_version: s.accepted_version,
                accepted_at: s.accepted_at,
                accepted_by_name: s.accepted_by_name
            }))
        });

    } catch (error) {
        console.error('List schools error:', error.message);
        res.status(500).json({ message: 'Could not load the schools.' });
    }
});


// ADD A SCHOOL WITH ITS FIRST ADMINISTRATOR
router.post('/schools', async (req, res) => {
    const schoolName = typeof req.body.schoolName === 'string' ? req.body.schoolName.trim() : '';
    const slug = typeof req.body.slug === 'string' ? req.body.slug.trim().toLowerCase() : '';
    const adminName = typeof req.body.adminName === 'string' ? req.body.adminName.trim() : '';
    const adminEmail = typeof req.body.adminEmail === 'string' ? req.body.adminEmail.trim().toLowerCase() : '';
    const adminPassword = typeof req.body.adminPassword === 'string' ? req.body.adminPassword : '';

    if (!schoolName || schoolName.length > 150) {
        return res.status(400).json({ message: 'Enter the school name.' });
    }

    if (!SLUG.test(slug)) {
        return res.status(400).json({
            message: 'The school code must be 3 to 50 characters: lowercase letters, numbers and hyphens, not starting or ending with a hyphen.'
        });
    }

    if (!adminName || adminName.length > 150) {
        return res.status(400).json({ message: 'Enter the administrator\'s name.' });
    }

    if (!EMAIL.test(adminEmail) || adminEmail.length > 255) {
        return res.status(400).json({ message: 'Enter a valid email address for the administrator.' });
    }

    if (adminPassword.length < 8 || adminPassword.length > 72) {
        return res.status(400).json({ message: 'The temporary password must be 8 to 72 characters.' });
    }

    const passwordHash = await bcrypt.hash(adminPassword, 10);

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [school] = await connection.query(
            'INSERT INTO schools (school_name, school_slug) VALUES (?, ?)',
            [schoolName, slug]
        );

        await connection.query(
            `INSERT INTO users (school_id, full_name, email, password_hash, role)
             VALUES (?, ?, ?, ?, 'school_admin')`,
            [school.insertId, adminName, adminEmail, passwordHash]
        );

        await connection.commit();

        res.status(201).json({
            school: { school_id: school.insertId, school_name: schoolName, school_slug: slug }
        });

    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'That school code is already used. Choose another one.' });
        }

        console.error('Add school error:', error.message);
        res.status(500).json({ message: 'Could not add the school.' });

    } finally {
        connection.release();
    }
});


// SUSPEND OR REACTIVATE A SCHOOL
router.patch('/schools/:id/status', async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body.status;

    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid school.' });
    }

    if (status !== 'active' && status !== 'suspended') {
        return res.status(400).json({ message: 'Invalid status.' });
    }

    try {
        const [found] = await db.query('SELECT school_id FROM schools WHERE school_id = ?', [id]);

        if (found.length === 0) {
            return res.status(404).json({ message: 'School not found.' });
        }

        await db.query('UPDATE schools SET status = ? WHERE school_id = ?', [status, id]);

        res.json({ message: 'School updated.' });

    } catch (error) {
        console.error('School status error:', error.message);
        res.status(500).json({ message: 'Could not update the school.' });
    }
});


// ENABLE OR DISABLE CLASSROOM FOR A SCHOOL
router.patch('/schools/:id/classroom', async (req, res) => {
    const id = Number(req.params.id);
    const enabled = req.body.enabled;

    if (!Number.isInteger(id) || id < 1 || typeof enabled !== 'boolean') {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const [found] = await db.query('SELECT school_id FROM schools WHERE school_id = ?', [id]);
        if (found.length === 0) {
            return res.status(404).json({ message: 'School not found.' });
        }

        await db.query(
            'UPDATE schools SET classroom_enabled = ? WHERE school_id = ?',
            [enabled ? 1 : 0, id]
        );

        res.json({ message: 'Classroom updated.', classroom_enabled: enabled });
    } catch (error) {
        console.error('Toggle classroom error:', error.message);
        res.status(500).json({ message: 'Could not update Classroom.' });
    }
});


// RESET A SCHOOL ADMINISTRATOR'S PASSWORD
router.patch('/schools/:id/admin-password', async (req, res) => {
    const id = Number(req.params.id);
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid school.' });
    }

    if (password.length < 8 || password.length > 72) {
        return res.status(400).json({ message: 'The new password must be 8 to 72 characters.' });
    }

    try {
        const [admins] = await db.query(
            `SELECT user_id, email FROM users
             WHERE school_id = ? AND role = 'school_admin'
             ORDER BY user_id ASC LIMIT 1`,
            [id]
        );

        if (admins.length === 0) {
            return res.status(404).json({ message: 'Administrator not found for this school.' });
        }

        const hash = await bcrypt.hash(password, 10);

        await db.query(
            `UPDATE users
             SET password_hash = ?, failed_attempts = 0, locked_until = NULL
             WHERE user_id = ? AND school_id = ?`,
            [hash, admins[0].user_id, id]
        );

        res.json({ message: 'Password updated.', email: admins[0].email });

    } catch (error) {
        console.error('Reset admin password error:', error.message);
        res.status(500).json({ message: 'Could not reset the password.' });
    }
});


// CHANGE A SCHOOL ADMINISTRATOR'S EMAIL
router.patch('/schools/:id/admin-email', async (req, res) => {
    const id = Number(req.params.id);
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid school.' });
    }

    if (!EMAIL.test(email) || email.length > 255) {
        return res.status(400).json({ message: 'Enter a valid email address.' });
    }

    try {
        const [admins] = await db.query(
            `SELECT user_id FROM users
             WHERE school_id = ? AND role = 'school_admin'
             ORDER BY user_id ASC LIMIT 1`,
            [id]
        );

        if (admins.length === 0) {
            return res.status(404).json({ message: 'Administrator not found for this school.' });
        }

        await db.query(
            'UPDATE users SET email = ? WHERE user_id = ? AND school_id = ?',
            [email, admins[0].user_id, id]
        );

        res.json({ message: 'Email updated.', email });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Someone at that school already uses that email.' });
        }

        console.error('Change admin email error:', error.message);
        res.status(500).json({ message: 'Could not update the email.' });
    }
});


// DELETE A SCHOOL AND ALL OF ITS DATA PERMANENTLY
router.delete('/schools/:id', async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid school.' });
    }

    const connection = await db.getConnection();

    try {
        const [found] = await connection.query('SELECT school_id FROM schools WHERE school_id = ?', [id]);

        if (found.length === 0) {
            return res.status(404).json({ message: 'School not found.' });
        }

        // Get all PDF keys in Cloudflare R2 before removing the database rows
        const [noteFiles] = await connection.query(
            'SELECT file_key FROM classroom_notes WHERE school_id = ?',
            [id]
        );

        await connection.beginTransaction();

        await connection.query('DELETE FROM classroom_reopens WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM classroom_answers WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM classroom_attempts WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM classroom_questions WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM classroom_assignments WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM classroom_notes WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM attendance WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM payments WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM student_charges WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM school_fees WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM result_releases WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM result_publications WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM scores WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM promotion_history WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM teacher_assignments WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM class_subjects WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM terms_acceptances WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM school_policies WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM announcements WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM students WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM parent_accounts WHERE school_id = ?', [id]);
        await connection.query(
            `DELETE gb FROM grade_bands gb
             JOIN grading_settings gs ON gs.grading_id = gb.grading_id
             WHERE gs.school_id = ?`,
            [id]
        );
        await connection.query('DELETE FROM grading_settings WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM terms WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM subjects WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM classes WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM users WHERE school_id = ?', [id]);
        await connection.query('DELETE FROM schools WHERE school_id = ?', [id]);

        await connection.commit();

        // Delete the school's PDFs from Cloudflare R2 (10 at a time)
        if (noteFiles.length > 0 && r2.isConfigured()) {
            for (let i = 0; i < noteFiles.length; i += 10) {
                const batch = noteFiles.slice(i, i + 10);
                const results = await Promise.allSettled(
                    batch.map((n) => r2.deletePdf(n.file_key))
                );

                results.forEach((r) => {
                    if (r.status === 'rejected') {
                        console.error('R2 PDF cleanup warning:', r.reason?.message || r.reason);
                    }
            });
        }
    }

        res.json({ message: 'School and all its data deleted.' });

    } catch (error) {
        await connection.rollback();

        console.error('Delete school error:', error.message);
        res.status(500).json({ message: 'Could not delete the school.' });

    } finally {
        connection.release();
    }
});


// THE CURRENT TERMS OF USE (or the starter wording if none is saved yet)
router.get('/terms', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT terms_version, terms_text, updated_at
             FROM platform_settings
             ORDER BY setting_id DESC LIMIT 1`
        );

        if (rows.length === 0) {
            return res.json({ version: null, text: defaultTerms, updatedAt: null, isDefault: true });
        }

        res.json({
            version: rows[0].terms_version,
            text: rows[0].terms_text,
            updatedAt: rows[0].updated_at,
            isDefault: false
        });

    } catch (error) {
        console.error('Load terms error:', error.message);
        res.status(500).json({ message: 'Could not load the terms of use.' });
    }
});


// SAVE A NEW VERSION OF THE TERMS OF USE
router.post('/terms', async (req, res) => {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';

    if (text.length < 100) {
        return res.status(400).json({ message: 'The terms of use are too short.' });
    }

    if (text.length > 12000) {
        return res.status(400).json({ message: 'The terms of use are too long (12000 characters at most).' });
    }

    try {
        const [latest] = await db.query(
            `SELECT terms_version, terms_text FROM platform_settings
             ORDER BY setting_id DESC LIMIT 1`
        );

        if (latest.length > 0 && latest[0].terms_text.trim() === text) {
            return res.status(400).json({ message: 'Nothing has changed since the last version.' });
        }

        const nextVersion = latest.length > 0 ? Number(latest[0].terms_version) + 1 : 1;

        await db.query(
            'INSERT INTO platform_settings (terms_version, terms_text, updated_by) VALUES (?, ?, ?)',
            [String(nextVersion), text, req.user.adminId]
        );

        res.status(201).json({ version: String(nextVersion) });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Someone saved a version at the same time. Refresh and try again.' });
        }

        console.error('Save terms error:', error.message);
        res.status(500).json({ message: 'Could not save the terms of use.' });
    }
});

module.exports = router;