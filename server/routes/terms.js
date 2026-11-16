const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);


// LIST TERMS (admins and teachers)
router.get('/', requireRole('school_admin', 'teacher'), async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT term_id, academic_year, term_number, is_current
             FROM terms
             WHERE school_id = ?
             ORDER BY academic_year DESC, term_number DESC`,
            [req.user.schoolId]
        );

        const terms = rows.map((t) => ({
            term_id: t.term_id,
            academic_year: t.academic_year,
            term_number: t.term_number,
            is_current: t.is_current === 1
        }));

        res.json({ terms });

    } catch (error) {
        console.error('List terms error:', error.message);
        res.status(500).json({ message: 'Could not load terms.' });
    }
});


// ADD A TERM (admins only). The first term added becomes the current one.
router.post('/', requireRole('school_admin'), async (req, res) => {
    const year = typeof req.body.year === 'string' ? req.body.year.trim() : '';
    const number = Number(req.body.number);

    const match = /^(\d{4})\/(\d{4})$/.exec(year);

    if (!match || Number(match[2]) !== Number(match[1]) + 1) {
        return res.status(400).json({ message: 'Enter the academic year like 2026/2027.' });
    }

    if (![1, 2, 3].includes(number)) {
        return res.status(400).json({ message: 'Choose Term 1, 2 or 3.' });
    }

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [result] = await connection.query(
            'INSERT INTO terms (school_id, academic_year, term_number) VALUES (?, ?, ?)',
            [req.user.schoolId, year, number]
        );

        const [[current]] = await connection.query(
            'SELECT COUNT(*) AS total FROM terms WHERE school_id = ? AND is_current = 1',
            [req.user.schoolId]
        );

        let isCurrent = false;

        if (Number(current.total) === 0) {
            await connection.query(
                'UPDATE terms SET is_current = 1 WHERE term_id = ?',
                [result.insertId]
            );
            isCurrent = true;
        }

        await connection.commit();

        res.status(201).json({
            term: {
                term_id: result.insertId,
                academic_year: year,
                term_number: number,
                is_current: isCurrent
            }
        });

    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'That term already exists.' });
        }

        console.error('Add term error:', error.message);
        res.status(500).json({ message: 'Could not add the term.' });

    } finally {
        connection.release();
    }
});


// MAKE A TERM THE CURRENT ONE (admins only)
router.post('/:id/current', requireRole('school_admin'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid term.' });
    }

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [found] = await connection.query(
            'SELECT term_id FROM terms WHERE term_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: 'Term not found.' });
        }

        await connection.query(
            'UPDATE terms SET is_current = 0 WHERE school_id = ? AND is_current = 1',
            [req.user.schoolId]
        );

        await connection.query(
            'UPDATE terms SET is_current = 1 WHERE term_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        await connection.commit();

        res.json({ message: 'Current term updated.' });

    } catch (error) {
        await connection.rollback();

        console.error('Make current error:', error.message);
        res.status(500).json({ message: 'Could not change the current term.' });

    } finally {
        connection.release();
    }
});


// DELETE A TERM (admins only)
router.delete('/:id', requireRole('school_admin'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid term.' });
    }

    try {
        const [found] = await db.query(
            'SELECT is_current FROM terms WHERE term_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        if (found[0].is_current === 1) {
            return res.status(409).json({
                message: 'This is the current term. Make another term current first.'
            });
        }

        await db.query(
            'DELETE FROM terms WHERE term_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        res.json({ message: 'Term deleted.' });

    } catch (error) {
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                message: 'This term is still in use (scores, fees or results). It cannot be deleted.'
            });
        }

        console.error('Delete term error:', error.message);
        res.status(500).json({ message: 'Could not delete the term.' });
    }
});

module.exports = router;