const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);


// LIST SUBJECTS WITH THE CLASSES THAT TAKE THEM (admins and teachers)
router.get('/', requireRole('school_admin', 'teacher'), async (req, res) => {
    try {
        const [subjects] = await db.query(
            `SELECT subject_id, subject_name
             FROM subjects
             WHERE school_id = ?
             ORDER BY subject_name`,
            [req.user.schoolId]
        );

        const [links] = await db.query(
            'SELECT subject_id, class_id FROM class_subjects WHERE school_id = ?',
            [req.user.schoolId]
        );

        const result = subjects.map((s) => ({
            subject_id: s.subject_id,
            subject_name: s.subject_name,
            class_ids: links
                .filter((l) => l.subject_id === s.subject_id)
                .map((l) => l.class_id)
        }));

        res.json({ subjects: result });

    } catch (error) {
        console.error('List subjects error:', error.message);
        res.status(500).json({ message: 'Could not load subjects.' });
    }
});


// ADD A SUBJECT AND CHOOSE ITS CLASSES (admins only)
router.post('/', requireRole('school_admin'), async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';

    const classIds = Array.isArray(req.body.classIds)
        ? [...new Set(req.body.classIds.map(Number))]
        : [];

    if (!name) {
        return res.status(400).json({ message: 'Enter a subject name.' });
    }

    if (name.length > 100) {
        return res.status(400).json({ message: 'The subject name is too long.' });
    }

    if (classIds.length === 0 || !classIds.every((id) => Number.isInteger(id) && id > 0)) {
        return res.status(400).json({ message: 'Pick at least one class.' });
    }

    const connection = await db.getConnection();

    try {
        // Make sure every class belongs to this school
        const [owned] = await connection.query(
            'SELECT class_id FROM classes WHERE school_id = ? AND class_id IN (?)',
            [req.user.schoolId, classIds]
        );

        if (owned.length !== classIds.length) {
            return res.status(400).json({ message: 'One of the classes was not found.' });
        }

        await connection.beginTransaction();

        const [result] = await connection.query(
            'INSERT INTO subjects (school_id, subject_name) VALUES (?, ?)',
            [req.user.schoolId, name]
        );

        const rows = classIds.map((id) => [req.user.schoolId, id, result.insertId]);

        await connection.query(
            'INSERT INTO class_subjects (school_id, class_id, subject_id) VALUES ?',
            [rows]
        );

        await connection.commit();

        res.status(201).json({
            subject: {
                subject_id: result.insertId,
                subject_name: name,
                class_ids: classIds
            }
        });

    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'You already have a subject with that name.' });
        }

        console.error('Add subject error:', error.message);
        res.status(500).json({ message: 'Could not add the subject.' });

    } finally {
        connection.release();
    }
});


// DELETE A SUBJECT (admins only)
router.delete('/:id', requireRole('school_admin'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid subject.' });
    }

    try {
        const [result] = await db.query(
            'DELETE FROM subjects WHERE subject_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Subject not found.' });
        }

        res.json({ message: 'Subject deleted.' });

    } catch (error) {
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                message: 'This subject is still in use (teacher assignments or scores). It cannot be deleted.'
            });
        }

        console.error('Delete subject error:', error.message);
        res.status(500).json({ message: 'Could not delete the subject.' });
    }
});

module.exports = router;