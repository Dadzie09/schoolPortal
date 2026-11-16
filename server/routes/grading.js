const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);


// GET THE GRADING SETTINGS (admins and teachers)
router.get('/', requireRole('school_admin', 'teacher'), async (req, res) => {
    try {
        const [settingsRows] = await db.query(
            `SELECT grading_id, max_class_score, max_exam_score
             FROM grading_settings
             WHERE school_id = ?`,
            [req.user.schoolId]
        );

        // Nothing saved yet: send the defaults
        if (settingsRows.length === 0) {
            return res.json({ maxClass: 30, maxExam: 70, bands: [] });
        }

        const settings = settingsRows[0];

        const [bandRows] = await db.query(
            `SELECT min_score, grade, remark
             FROM grade_bands
             WHERE grading_id = ?
             ORDER BY sort_order`,
            [settings.grading_id]
        );

        // MySQL sends decimals as text, so turn them into numbers
        res.json({
            maxClass: Number(settings.max_class_score),
            maxExam: Number(settings.max_exam_score),
            bands: bandRows.map((b) => ({
                from: Number(b.min_score),
                grade: b.grade,
                remark: b.remark
            }))
        });

    } catch (error) {
        console.error('Get grading error:', error.message);
        res.status(500).json({ message: 'Could not load the grading settings.' });
    }
});


// SAVE THE GRADING SETTINGS (admins only)
router.put('/', requireRole('school_admin'), async (req, res) => {
    const { maxClass, maxExam } = req.body;
    const rawBands = Array.isArray(req.body.bands) ? req.body.bands : [];

    const validMax = (n) => Number.isInteger(n) && n >= 1 && n <= 99;

    if (!validMax(maxClass) || !validMax(maxExam)) {
        return res.status(400).json({ message: 'Class score and exam score must be whole numbers from 1 to 99.' });
    }

    if (maxClass + maxExam !== 100) {
        return res.status(400).json({
            message: 'Class score and exam score must add up to 100. Right now they add up to ' + (maxClass + maxExam) + '.'
        });
    }

    if (rawBands.length < 1 || rawBands.length > 20) {
        return res.status(400).json({ message: 'Add between 1 and 20 grade bands.' });
    }

    // Check and clean every band
    const bands = [];

    for (const b of rawBands) {
        const from = b.from;
        const grade = typeof b.grade === 'string' ? b.grade.trim() : '';
        const remark = typeof b.remark === 'string' ? b.remark.trim() : '';

        if (typeof from !== 'number' || !Number.isFinite(from) || from < 0 || from > 100 || Number(from.toFixed(2)) !== from) {
            return res.status(400).json({ message: 'Every From score must be a number from 0 to 100, with at most 2 decimals.' });
        }

        if (!grade || grade.length > 20) {
            return res.status(400).json({ message: 'Every band needs a grade (up to 20 characters).' });
        }

        if (remark.length > 150) {
            return res.status(400).json({ message: 'A remark is too long (150 characters at most).' });
        }

        bands.push({ from, grade, remark });
    }

    // Highest band first
    bands.sort((a, b) => b.from - a.from);

    for (let i = 1; i < bands.length; i++) {
        if (bands[i].from === bands[i - 1].from) {
            return res.status(400).json({ message: 'Two bands start from the same score (' + bands[i].from + ').' });
        }
    }

    const seen = new Set();

    for (const b of bands) {
        const key = b.grade.toLowerCase();

        if (seen.has(key)) {
            return res.status(400).json({ message: 'The grade "' + b.grade + '" is used twice.' });
        }

        seen.add(key);
    }

    if (bands[bands.length - 1].from !== 0) {
        return res.status(400).json({ message: 'The lowest band must start from 0, so every score gets a grade.' });
    }

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        await connection.query(
            `INSERT INTO grading_settings (school_id, max_class_score, max_exam_score)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE max_class_score = ?, max_exam_score = ?`,
            [req.user.schoolId, maxClass, maxExam, maxClass, maxExam]
        );

        const [[settings]] = await connection.query(
            'SELECT grading_id FROM grading_settings WHERE school_id = ?',
            [req.user.schoolId]
        );

        await connection.query(
            'DELETE FROM grade_bands WHERE grading_id = ?',
            [settings.grading_id]
        );

        // Each band runs up to just below the band above it
        const rows = bands.map((b, i) => {
            const max = i === 0 ? 100 : Number((bands[i - 1].from - 0.01).toFixed(2));
            return [settings.grading_id, b.from, max, b.grade, b.remark, i + 1];
        });

        await connection.query(
            `INSERT INTO grade_bands (grading_id, min_score, max_score, grade, remark, sort_order)
             VALUES ?`,
            [rows]
        );

        await connection.commit();

        res.json({ message: 'Grading saved.' });

    } catch (error) {
        await connection.rollback();

        console.error('Save grading error:', error.message);
        res.status(500).json({ message: 'Could not save the grading settings.' });

    } finally {
        connection.release();
    }
});

module.exports = router;