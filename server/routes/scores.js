const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Score entry is for teachers only
router.use(requireAuth);
router.use(requireRole('teacher'));


// The school's class score and exam score maximums
async function getMaximums(schoolId) {
    const [rows] = await db.query(
        'SELECT max_class_score, max_exam_score FROM grading_settings WHERE school_id = ?',
        [schoolId]
    );

    if (rows.length === 0) {
        return { maxClass: 30, maxExam: 70 };
    }

    return {
        maxClass: Number(rows[0].max_class_score),
        maxExam: Number(rows[0].max_exam_score)
    };
}


// Is this teacher assigned to this class and subject?
async function isAssigned(schoolId, teacherId, classId, subjectId) {
    const [rows] = await db.query(
        `SELECT assignment_id FROM teacher_assignments
         WHERE school_id = ? AND teacher_id = ? AND class_id = ? AND subject_id = ?`,
        [schoolId, teacherId, classId, subjectId]
    );

    return rows.length > 0;
}


function readIds(source) {
    return {
        classId: Number(source.classId),
        subjectId: Number(source.subjectId),
        termId: Number(source.termId)
    };
}

function idsAreValid(ids) {
    return [ids.classId, ids.subjectId, ids.termId].every((n) => Number.isInteger(n) && n > 0);
}


// THE CLASSES AND SUBJECTS THIS TEACHER HANDLES
router.get('/assignments', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT ta.class_id, c.class_name, ta.subject_id, s.subject_name
             FROM teacher_assignments ta
             JOIN classes c ON c.class_id = ta.class_id AND c.school_id = ta.school_id
             JOIN subjects s ON s.subject_id = ta.subject_id AND s.school_id = ta.school_id
             WHERE ta.school_id = ? AND ta.teacher_id = ?
             ORDER BY c.sort_order, c.class_id, s.subject_name`,
            [req.user.schoolId, req.user.userId]
        );

        res.json({ assignments: rows });

    } catch (error) {
        console.error('List assignments error:', error.message);
        res.status(500).json({ message: 'Could not load your classes.' });
    }
});


// THE STUDENTS OF A CLASS WITH THEIR SCORES FOR A SUBJECT AND TERM
router.get('/', async (req, res) => {
    const ids = readIds(req.query);

    if (!idsAreValid(ids)) {
        return res.status(400).json({ message: 'Choose a class, subject and term.' });
    }

    try {
        if (!(await isAssigned(req.user.schoolId, req.user.userId, ids.classId, ids.subjectId))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const [termRows] = await db.query(
            'SELECT term_id FROM terms WHERE term_id = ? AND school_id = ?',
            [ids.termId, req.user.schoolId]
        );

        if (termRows.length === 0) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        const maximums = await getMaximums(req.user.schoolId);

        const [students] = await db.query(
            `SELECT student_id, student_name, section
             FROM students
             WHERE school_id = ? AND class_id = ? AND status = 'active'
             ORDER BY student_name`,
            [req.user.schoolId, ids.classId]
        );

        let scoreMap = {};

        if (students.length > 0) {
            const [scoreRows] = await db.query(
                `SELECT student_id, class_score, exam_score
                 FROM scores
                 WHERE school_id = ? AND subject_id = ? AND term_id = ? AND student_id IN (?)`,
                [req.user.schoolId, ids.subjectId, ids.termId, students.map((s) => s.student_id)]
            );

            scoreRows.forEach((r) => {
                scoreMap[r.student_id] = {
                    class_score: Number(r.class_score),
                    exam_score: Number(r.exam_score)
                };
            });
        }

        const [publication] = await db.query(
            `SELECT status FROM result_publications
             WHERE school_id = ? AND class_id = ? AND term_id = ?`,
            [req.user.schoolId, ids.classId, ids.termId]
        );

        res.json({
            maxClass: maximums.maxClass,
            maxExam: maximums.maxExam,
            published: publication.length > 0 && publication[0].status === 'published',
            students: students.map((s) => ({
                student_id: s.student_id,
                student_name: s.student_name,
                section: s.section,
                class_score: scoreMap[s.student_id] ? scoreMap[s.student_id].class_score : null,
                exam_score: scoreMap[s.student_id] ? scoreMap[s.student_id].exam_score : null
            }))
        });

    } catch (error) {
        console.error('Load scores error:', error.message);
        res.status(500).json({ message: 'Could not load the scores.' });
    }
});


// SAVE SCORES
router.post('/save', async (req, res) => {
    const ids = readIds(req.body);
    const entries = Array.isArray(req.body.scores) ? req.body.scores : [];

    if (!idsAreValid(ids)) {
        return res.status(400).json({ message: 'Choose a class, subject and term.' });
    }

    if (entries.length === 0 || entries.length > 500) {
        return res.status(400).json({ message: 'There are no scores to save.' });
    }

    try {
        if (!(await isAssigned(req.user.schoolId, req.user.userId, ids.classId, ids.subjectId))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const [termRows] = await db.query(
            'SELECT term_id FROM terms WHERE term_id = ? AND school_id = ?',
            [ids.termId, req.user.schoolId]
        );

        if (termRows.length === 0) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        const maximums = await getMaximums(req.user.schoolId);

        // The students that really are in this class
        const [students] = await db.query(
            `SELECT student_id, student_name FROM students
             WHERE school_id = ? AND class_id = ? AND status = 'active'`,
            [req.user.schoolId, ids.classId]
        );

        const names = {};
        students.forEach((s) => { names[s.student_id] = s.student_name; });

        const isScore = (value, max) =>
            typeof value === 'number' && Number.isFinite(value) &&
            value >= 0 && value <= max && Number(value.toFixed(2)) === value;

        const toSave = [];
        const toClear = [];
        const seen = new Set();

        for (const entry of entries) {
            const studentId = Number(entry.studentId);

            if (!Number.isInteger(studentId) || !names[studentId]) {
                return res.status(400).json({ message: 'One of the students is not in that class.' });
            }

            if (seen.has(studentId)) {
                return res.status(400).json({ message: 'A student appears twice.' });
            }

            seen.add(studentId);

            const name = names[studentId];
            const classScore = entry.classScore;
            const examScore = entry.examScore;

            // Both empty means no score
            if (classScore === null && examScore === null) {
                toClear.push(studentId);
                continue;
            }

            if (classScore === null || examScore === null) {
                return res.status(400).json({
                    message: 'Enter both the class score and the exam score for ' + name + ', or leave both empty.'
                });
            }

            if (!isScore(classScore, maximums.maxClass)) {
                return res.status(400).json({
                    message: name + ': the class score must be a number from 0 to ' + maximums.maxClass + '.'
                });
            }

            if (!isScore(examScore, maximums.maxExam)) {
                return res.status(400).json({
                    message: name + ': the exam score must be a number from 0 to ' + maximums.maxExam + '.'
                });
            }

            toSave.push({ studentId, classScore, examScore });
        }

        const connection = await db.getConnection();

        try {
            await connection.beginTransaction();

            for (const s of toSave) {
                await connection.query(
                    `INSERT INTO scores
                        (school_id, student_id, class_id, subject_id, term_id, teacher_id, class_score, exam_score)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        class_id = ?, teacher_id = ?, class_score = ?, exam_score = ?`,
                    [
                        req.user.schoolId, s.studentId, ids.classId, ids.subjectId, ids.termId,
                        req.user.userId, s.classScore, s.examScore,
                        ids.classId, req.user.userId, s.classScore, s.examScore
                    ]
                );
            }

            for (const studentId of toClear) {
                await connection.query(
                    `DELETE FROM scores
                     WHERE school_id = ? AND student_id = ? AND subject_id = ? AND term_id = ?`,
                    [req.user.schoolId, studentId, ids.subjectId, ids.termId]
                );
            }

            await connection.commit();

        } catch (error) {
            await connection.rollback();
            throw error;

        } finally {
            connection.release();
        }

        res.json({ message: 'Scores saved.', saved: toSave.length, cleared: toClear.length });

    } catch (error) {
        console.error('Save scores error:', error.message);
        res.status(500).json({ message: 'Could not save the scores.' });
    }
});

module.exports = router;