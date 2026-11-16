const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);


// LIST CLASSES (admins and teachers)
router.get('/', requireRole('school_admin', 'teacher'), async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT class_id, class_name
             FROM classes
             WHERE school_id = ?
             ORDER BY sort_order, class_id`,
            [req.user.schoolId]
        );

        res.json({ classes: rows });

    } catch (error) {
        console.error('List classes error:', error.message);
        res.status(500).json({ message: 'Could not load classes.' });
    }
});


// ADD A CLASS (admins only)
router.post('/', requireRole('school_admin'), async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';

    if (!name) {
        return res.status(400).json({ message: 'Enter a class name.' });
    }

    if (name.length > 100) {
        return res.status(400).json({ message: 'The class name is too long.' });
    }

    try {
        const [[last]] = await db.query(
            'SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM classes WHERE school_id = ?',
            [req.user.schoolId]
        );

        const [result] = await db.query(
            'INSERT INTO classes (school_id, class_name, sort_order) VALUES (?, ?, ?)',
            [req.user.schoolId, name, last.max_order + 1]
        );

        res.status(201).json({
            class: { class_id: result.insertId, class_name: name }
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'You already have a class with that name.' });
        }

        console.error('Add class error:', error.message);
        res.status(500).json({ message: 'Could not add the class.' });
    }
});


// DELETE A CLASS (admins only)
router.delete('/:id', requireRole('school_admin'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid class.' });
    }

    try {
        const [result] = await db.query(
            'DELETE FROM classes WHERE class_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Class not found.' });
        }

        res.json({ message: 'Class deleted.' });

    } catch (error) {
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                message: 'This class is still in use (students, fees or scores). It cannot be deleted.'
            });
        }

        console.error('Delete class error:', error.message);
        res.status(500).json({ message: 'Could not delete the class.' });
    }
});

module.exports = router;