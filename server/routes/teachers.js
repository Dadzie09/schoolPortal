const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Everything about teachers is for school admins only
router.use(requireAuth);
router.use(requireRole('school_admin'));


// Reads and checks what the form sent. Returns { error } or the cleaned values.
function readTeacherInput(body, passwordRequired) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const rawAssignments = Array.isArray(body.assignments) ? body.assignments : [];

    if (!name || name.length > 150) {
        return { error: 'Enter the teacher\'s full name.' };
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
        return { error: 'Enter a valid email address.' };
    }

    if (passwordRequired || password !== '') {
        if (password.length < 8) {
            return {
                error: passwordRequired
                    ? 'The temporary password must be at least 8 characters.'
                    : 'The new password must be at least 8 characters.'
            };
        }

        if (password.length > 72) {
            return { error: 'The password is too long (72 characters at most).' };
        }
    }

    if (rawAssignments.length > 100) {
        return { error: 'Too many classes and subjects.' };
    }

    // Clean the class and subject pairs and remove duplicates
    const pairs = [];
    const seen = new Set();

    for (const a of rawAssignments) {
        const classId = Number(a.classId);
        const subjectId = Number(a.subjectId);

        if (!Number.isInteger(classId) || classId < 1 || !Number.isInteger(subjectId) || subjectId < 1) {
            return { error: 'One of the class and subject choices is not valid.' };
        }

        const key = classId + '-' + subjectId;

        if (!seen.has(key)) {
            seen.add(key);
            pairs.push({ classId, subjectId });
        }
    }

    return { name, email, password, pairs };
}


// Each pair must be a subject that the class really takes
async function pairsAreValid(schoolId, pairs) {
    if (pairs.length === 0) {
        return true;
    }

    const [valid] = await db.query(
        `SELECT class_id, subject_id
         FROM class_subjects
         WHERE school_id = ? AND (class_id, subject_id) IN (?)`,
        [schoolId, pairs.map((p) => [p.classId, p.subjectId])]
    );

    return valid.length === pairs.length;
}


// LIST TEACHERS WITH THEIR CLASSES AND SUBJECTS
router.get('/', async (req, res) => {
    try {
        const [teachers] = await db.query(
            `SELECT user_id, full_name, email, status
             FROM users
             WHERE school_id = ? AND role = 'teacher'
             ORDER BY full_name`,
            [req.user.schoolId]
        );

        const [assignments] = await db.query(
            `SELECT ta.teacher_id, ta.class_id, c.class_name,
                    ta.subject_id, s.subject_name
             FROM teacher_assignments ta
             JOIN classes c ON c.class_id = ta.class_id AND c.school_id = ta.school_id
             JOIN subjects s ON s.subject_id = ta.subject_id AND s.school_id = ta.school_id
             WHERE ta.school_id = ?
             ORDER BY c.sort_order, c.class_id, s.subject_name`,
            [req.user.schoolId]
        );

        const result = teachers.map((t) => ({
            user_id: t.user_id,
            full_name: t.full_name,
            email: t.email,
            status: t.status,
            assignments: assignments
                .filter((a) => a.teacher_id === t.user_id)
                .map((a) => ({
                    class_id: a.class_id,
                    class_name: a.class_name,
                    subject_id: a.subject_id,
                    subject_name: a.subject_name
                }))
        }));

        res.json({ teachers: result });

    } catch (error) {
        console.error('List teachers error:', error.message);
        res.status(500).json({ message: 'Could not load teachers.' });
    }
});


// CREATE A TEACHER
router.post('/', async (req, res) => {
    const input = readTeacherInput(req.body, true);

    if (input.error) {
        return res.status(400).json({ message: input.error });
    }

    try {
        if (!(await pairsAreValid(req.user.schoolId, input.pairs))) {
            return res.status(400).json({
                message: 'One of the subjects is not taken by that class. Check the Subjects tab.'
            });
        }
    } catch (error) {
        console.error('Check assignments error:', error.message);
        return res.status(500).json({ message: 'Could not create the teacher.' });
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [result] = await connection.query(
            `INSERT INTO users (school_id, full_name, email, password_hash, role)
             VALUES (?, ?, ?, ?, 'teacher')`,
            [req.user.schoolId, input.name, input.email, passwordHash]
        );

        if (input.pairs.length > 0) {
            await connection.query(
                `INSERT INTO teacher_assignments (school_id, teacher_id, class_id, subject_id)
                 VALUES ?`,
                [input.pairs.map((p) => [req.user.schoolId, result.insertId, p.classId, p.subjectId])]
            );
        }

        await connection.commit();

        res.status(201).json({
            teacher: { user_id: result.insertId, full_name: input.name, email: input.email }
        });

    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Someone at this school already uses that email.' });
        }

        console.error('Create teacher error:', error.message);
        res.status(500).json({ message: 'Could not create the teacher.' });

    } finally {
        connection.release();
    }
});


// EDIT A TEACHER: name, email, classes and subjects, and (optionally) a new password
router.put('/:id', async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid teacher.' });
    }

    const input = readTeacherInput(req.body, false);

    if (input.error) {
        return res.status(400).json({ message: input.error });
    }

    try {
        const [found] = await db.query(
            `SELECT user_id FROM users
             WHERE user_id = ? AND school_id = ? AND role = 'teacher'`,
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Teacher not found.' });
        }

        if (!(await pairsAreValid(req.user.schoolId, input.pairs))) {
            return res.status(400).json({
                message: 'One of the subjects is not taken by that class. Check the Subjects tab.'
            });
        }
    } catch (error) {
        console.error('Check teacher error:', error.message);
        return res.status(500).json({ message: 'Could not update the teacher.' });
    }

    const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : null;

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        if (passwordHash) {
            // A new password also clears any lockout
            await connection.query(
                `UPDATE users
                 SET full_name = ?, email = ?, password_hash = ?,
                     failed_attempts = 0, locked_until = NULL
                 WHERE user_id = ? AND school_id = ?`,
                [input.name, input.email, passwordHash, id, req.user.schoolId]
            );
        } else {
            await connection.query(
                `UPDATE users SET full_name = ?, email = ?
                 WHERE user_id = ? AND school_id = ?`,
                [input.name, input.email, id, req.user.schoolId]
            );
        }

        // Replace the teacher's classes and subjects with the new list
        await connection.query(
            'DELETE FROM teacher_assignments WHERE teacher_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (input.pairs.length > 0) {
            await connection.query(
                `INSERT INTO teacher_assignments (school_id, teacher_id, class_id, subject_id)
                 VALUES ?`,
                [input.pairs.map((p) => [req.user.schoolId, id, p.classId, p.subjectId])]
            );
        }

        await connection.commit();

        res.json({ message: 'Teacher updated.' });

    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Someone at this school already uses that email.' });
        }

        console.error('Update teacher error:', error.message);
        res.status(500).json({ message: 'Could not update the teacher.' });

    } finally {
        connection.release();
    }
});


// DEACTIVATE OR REACTIVATE A TEACHER
router.patch('/:id/status', async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body.status;

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid teacher.' });
    }

    if (status !== 'active' && status !== 'disabled') {
        return res.status(400).json({ message: 'Invalid status.' });
    }

    try {
        const [found] = await db.query(
            `SELECT user_id FROM users
             WHERE user_id = ? AND school_id = ? AND role = 'teacher'`,
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Teacher not found.' });
        }

        await db.query(
            'UPDATE users SET status = ? WHERE user_id = ? AND school_id = ?',
            [status, id, req.user.schoolId]
        );

        res.json({ message: 'Teacher updated.' });

    } catch (error) {
        console.error('Teacher status error:', error.message);
        res.status(500).json({ message: 'Could not update the teacher.' });
    }
});


// DELETE A TEACHER (only possible if they have not entered any scores)
router.delete('/:id', async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid teacher.' });
    }

    const connection = await db.getConnection();

    try {
        const [found] = await connection.query(
            `SELECT user_id FROM users
             WHERE user_id = ? AND school_id = ? AND role = 'teacher'`,
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Teacher not found.' });
        }

        await connection.beginTransaction();

        await connection.query(
            'DELETE FROM teacher_assignments WHERE teacher_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        await connection.query(
            'DELETE FROM users WHERE user_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        await connection.commit();

        res.json({ message: 'Teacher deleted.' });

    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                message: 'This teacher has entered scores or other records, so they cannot be deleted. Deactivate them instead.'
            });
        }

        console.error('Delete teacher error:', error.message);
        res.status(500).json({ message: 'Could not delete the teacher.' });

    } finally {
        connection.release();
    }
});

module.exports = router;